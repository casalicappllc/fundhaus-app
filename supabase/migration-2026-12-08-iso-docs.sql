-- ISO paperwork: W-9, driver's license and voided check for each independent sales person. Safe to run more than once.
-- These hold SSNs, license numbers and bank account numbers, so:
--   anyone on the team can upload them and see which ones are on file,
--   only Admins can open, download or delete them (and delete an ISO).
alter table isos add column if not exists company text;

create table if not exists iso_docs (
  id uuid primary key default gen_random_uuid(),
  iso_id uuid not null references isos(id) on delete cascade,
  kind text not null check (kind in ('w9','drivers_license','voided_check')),
  file_name text not null,
  storage_path text not null unique,             -- <iso id>/<random>-<file name> inside the iso-docs bucket
  size_bytes bigint not null default 0,
  uploaded_by text,
  created_at timestamptz not null default now()
);
create index if not exists iso_docs_iso on iso_docs(iso_id);
alter table iso_docs enable row level security;
drop policy if exists iso_docs_select on iso_docs;
create policy iso_docs_select on iso_docs for select to authenticated using (is_team());
drop policy if exists iso_docs_insert on iso_docs;
create policy iso_docs_insert on iso_docs for insert to authenticated with check (is_team());
drop policy if exists iso_docs_delete on iso_docs;
create policy iso_docs_delete on iso_docs for delete to authenticated using (is_admin());

-- Only Admins delete an ISO (its stored files have to go first, and only Admins can remove those).
drop policy if exists isos_all on isos;
drop policy if exists isos_select on isos;
create policy isos_select on isos for select to authenticated using (is_team());
drop policy if exists isos_insert on isos;
create policy isos_insert on isos for insert to authenticated with check (is_team());
drop policy if exists isos_update on isos;
create policy isos_update on isos for update to authenticated using (is_team()) with check (is_team());
drop policy if exists isos_delete on isos;
create policy isos_delete on isos for delete to authenticated using (is_admin());

-- Private bucket: 25 MB per file, PDFs and photos only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('iso-docs', 'iso-docs', false, 26214400, array[
  'application/pdf','image/jpeg','image/png','image/heic','image/heif','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists iso_docs_upload on storage.objects;
create policy iso_docs_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'iso-docs' and public.is_team());
drop policy if exists iso_docs_open on storage.objects;
create policy iso_docs_open on storage.objects for select to authenticated
  using (bucket_id = 'iso-docs' and public.is_admin());
drop policy if exists iso_docs_remove on storage.objects;
create policy iso_docs_remove on storage.objects for delete to authenticated
  using (bucket_id = 'iso-docs' and public.is_admin());

-- Signed ISO agreement gets its own upload slot too.
alter table iso_docs drop constraint if exists iso_docs_kind_check;
alter table iso_docs add constraint iso_docs_kind_check check (kind in ('w9','drivers_license','voided_check','iso_agreement'));
