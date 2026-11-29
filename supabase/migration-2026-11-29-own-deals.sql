-- Everyone but Admins sees only their own deals (the ones they created, or an Admin assigned to them).
-- Admins and Team Leaders can open and download documents; Reps can only upload. Safe to run more than once.
create or replace function sees_all_deals() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team where lower(email) = my_email() and role = 'admin');
$$;
create or replace function can_open_files() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team where lower(email) = my_email() and role in ('admin','team_leader'));
$$;
create or replace function can_open_deal_file(path text) returns boolean
language sql stable security definer set search_path = public as $$
  select can_open_files() and can_see_deal_file(path);
$$;
-- Offers follow the deal: only people who can see the deal see its offers.
drop policy if exists offers_all on offers;
create policy offers_all on offers for all to authenticated using (can_see_deal(deal_id)) with check (can_see_deal(deal_id));
