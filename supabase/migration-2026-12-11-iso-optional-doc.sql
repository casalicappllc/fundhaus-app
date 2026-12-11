-- Optional ISO upload spot for anything extra (never counts as missing). Safe to run more than once.
alter table iso_docs drop constraint if exists iso_docs_kind_check;
alter table iso_docs add constraint iso_docs_kind_check check (kind in ('w9','drivers_license','voided_check','iso_agreement','optional'));
