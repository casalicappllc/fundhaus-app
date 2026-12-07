-- ISO partners (outside brokers / sales offices that send FundHaus deals). Safe to run more than once.
create table if not exists isos (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_name text,
  email text,
  phone text,
  split_pct numeric,
  agreement_signed boolean not null default false,
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);
alter table isos enable row level security;
-- Everyone on the team can see and edit the ISO list (same as lenders).
drop policy if exists isos_all on isos;
create policy isos_all on isos for all to authenticated using (is_team()) with check (is_team());
