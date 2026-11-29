-- The bank fee a lender takes out of the funding on an offer. Safe to run more than once.
alter table offers add column if not exists bank_fee numeric(12,2) check (bank_fee >= 0);
