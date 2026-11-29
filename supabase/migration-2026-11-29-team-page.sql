-- Team page + roles. Safe to run more than once.
--   admin        sees every deal, assigns deals, and adds, changes and removes team members
--   team_leader  sees only their own deals; can open and download documents
--   rep          sees only their own deals; can upload documents but not open or download them
--   "Own deals" = deals.assigned_to: whoever creates a deal, unless an Admin assigns it to someone else.
--   (sees_all_deals / can_open_files are finalized in migration-2026-11-29-own-deals.sql)
alter table team add column if not exists name text;
alter table team add column if not exists role text not null default 'rep' check (role in ('admin','team_leader','rep'));
do $$ begin
  -- The old yes/no admin flag becomes the role, then follows it.
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='team' and column_name='is_admin' and is_generated='NEVER') then
    update team set role = 'admin' where is_admin;
    alter table team drop column is_admin;
  end if;
end $$;
alter table team add column if not exists is_admin boolean generated always as (role = 'admin') stored;

-- Deals people can see: assigned_to keeps the creator's email unless someone reassigns it.
alter table deals add column if not exists assigned_to text default lower(auth.jwt() ->> 'email');

create or replace function my_email() returns text
language sql stable set search_path = public as $$ select lower(coalesce(auth.jwt() ->> 'email', '')); $$;
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team where lower(email) = my_email() and role = 'admin');
$$;
create or replace function sees_all_deals() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team where lower(email) = my_email() and role in ('admin','team_leader'));
$$;
create or replace function can_see_deal(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_team() and (sees_all_deals() or exists (select 1 from deals where id = d and lower(assigned_to) = my_email()));
$$;

drop policy if exists deals_all on deals;
drop policy if exists deals_select on deals;
create policy deals_select on deals for select to authenticated using (is_team() and (sees_all_deals() or lower(assigned_to) = my_email()));
drop policy if exists deals_insert on deals;
create policy deals_insert on deals for insert to authenticated with check (is_team() and (sees_all_deals() or lower(assigned_to) = my_email()));
drop policy if exists deals_update on deals;
create policy deals_update on deals for update to authenticated
  using (is_team() and (sees_all_deals() or lower(assigned_to) = my_email()))
  with check (is_team() and (sees_all_deals() or lower(assigned_to) = my_email()));
drop policy if exists deals_delete on deals;
create policy deals_delete on deals for delete to authenticated using (is_team() and (sees_all_deals() or lower(assigned_to) = my_email()));

-- Only admins change the team list, and nobody removes or demotes themselves.
drop policy if exists team_insert on team;
create policy team_insert on team for insert to authenticated with check (is_admin());
drop policy if exists team_update on team;
create policy team_update on team for update to authenticated
  using (is_admin()) with check (is_admin() and (lower(email) <> my_email() or role = 'admin'));
drop policy if exists team_delete on team;
create policy team_delete on team for delete to authenticated using (is_admin() and lower(email) <> my_email());

-- Whether each team member has set a password yet, and when they last signed in. Team members only.
create or replace function team_logins()
returns table (email text, has_login boolean, invited_at timestamptz, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select t.email, coalesce(u.encrypted_password, '') <> '', u.invited_at, u.last_sign_in_at
  from public.team t left join auth.users u on lower(u.email) = lower(t.email)
  where public.is_team();
$$;
revoke all on function team_logins() from public, anon;
grant execute on function team_logins() to authenticated;

-- Reps can upload documents to their deals but can't open, download or delete any stored file.
-- (Send to lenders and auto-fill read files on the server with the app's own key.)
create or replace function can_open_deal_file(path text) returns boolean
language sql stable security definer set search_path = public as $$
  select sees_all_deals() and can_see_deal_file(path);
$$;
drop policy if exists deal_docs_team_read on storage.objects;
create policy deal_docs_team_read on storage.objects for select to authenticated
  using (bucket_id = 'deal-docs' and public.can_open_deal_file(name));
drop policy if exists deal_docs_team_delete on storage.objects;
create policy deal_docs_team_delete on storage.objects for delete to authenticated
  using (bucket_id = 'deal-docs' and public.can_open_deal_file(name));
