export type Lender = {
  id: string; name: string; paper: string | null;
  min_revenue: number; min_tib_months: number; min_fico: number; min_positions: number; max_positions: number | null;
  min_amount: number; max_amount: number;
  factor_low: number | null; factor_high: number | null; commission_pct: number | null;
  speed: string | null; excluded_industries: string[]; notes: string | null; active: boolean;
  submit_emails?: string[];
};
export type Iso = {
  id: string; name: string; company: string | null; contact_name: string | null; email: string | null; phone: string | null;
  split_pct: number | null; agreement_signed: boolean; active: boolean; notes: string | null; created_at: string;
};
export type IsoDoc = { id: string; iso_id: string; kind: string; file_name: string; storage_path: string; size_bytes: number; uploaded_by: string | null; created_at: string };
export const ISO_DOC_KINDS: [string, string][] = [['w9', 'W-9'], ['iso_agreement', 'Signed ISO agreement'], ['drivers_license', "Driver's license"], ['voided_check', 'Voided check']];
/** Optional extra slot: one file that holds both the signed ISO agreement and the driver's license. It counts for both. */
export const ISO_OPTIONAL_DOC_KINDS: [string, string][] = [['agreement_and_license', "Signed agreement + driver's license (one file)"]];
/** Which required paperwork an optional upload also covers. */
export const ISO_DOC_COVERS: Record<string, string[]> = { agreement_and_license: ['iso_agreement', 'drivers_license'] };
export const ISO_DOCS_BUCKET = 'iso-docs';
export type Deal = {
  id: string; business: string; owner_name: string | null; phone: string | null; email: string | null;
  city: string | null; industry: string;
  monthly_revenue: number; tib_months: number; fico: number; positions: number; nsf_90d: number;
  amount_requested: number; use_of_funds: string | null; stage: string;
  funded_amount: number | null; commission: number | null; notes: string | null; created_at: string;
  auto_status?: 'running' | 'done' | 'failed' | null; auto_started_at?: string | null; auto_generated_at?: string | null;
  auto_error?: string | null; auto_summary?: import('./autofill.ts').AutoSummary | null;
  ein?: string | null; datamerch_status?: 'clear' | 'hit' | 'error' | 'no_ein' | null;
  datamerch_checked_at?: string | null; datamerch_result?: import('./datamerch.ts').DmResult | null;
  assigned_to?: string | null; // team member email; Reps only see deals assigned to them
};

/** Roles on the Team page. Admin: every deal + manages the team. Team Leader and Rep: only their own deals (Reps can't open documents). */
export const ROLES: [Role, string, string][] = [
  ['admin', 'Admin', 'Sees every deal, assigns deals to people, and manages the team'],
  ['team_leader', 'Team Leader', 'Sees only their own deals; can open and download documents'],
  ['rep', 'Rep', 'Sees only their own deals; can upload documents but not open or download them'],
];
export type Role = 'admin' | 'team_leader' | 'rep';
export type TeamMember = { email: string; name: string | null; role: Role; added_at: string };
export const roleName = (r: string | null | undefined) => ROLES.find(([k]) => k === r)?.[1] ?? 'Rep';
/** "Frank Savage", or the part of the email before the @. */
export const personName = (m: Pick<TeamMember, 'email' | 'name'> | undefined, email?: string | null) =>
  m?.name || (m?.email ?? email ?? '').split('@')[0] || '—';
export type Submission = { id: string; deal_id: string; lender_id: string; status: string; created_at: string;
  sent_at?: string | null; sent_to?: string[] | null; sent_by?: string | null; files_sent?: number | null };
export type DealDocument = {
  id: string; deal_id: string; kind: string; file_name: string; storage_path: string;
  size_bytes: number; uploaded_by: string | null; created_at: string;
  original_name?: string | null; // the name it was uploaded with, once a statement has been renamed
};
export const DOC_KINDS: [string, string][] = [
  ['bank_statement', 'Bank Statement'], ['tax_return', 'Tax Return'], ['ar', 'A/R'], ['profit_loss', 'Profit & Loss'],
  ['balance_sheet', 'Balance Sheet'], ['ein_letter', 'EIN Letter'], ['zero_balance', 'Zero Balance Letter'],
  ['application', 'Application'], ['id', "Driver's License / ID"], ['voided_check', 'Voided Check'],
  ['contract', 'Contract'], ['other', 'Other'],
];
export const DOCS_BUCKET = 'deal-docs';

export const STAGES: [string, string][] = [
  ['new', 'New lead'], ['prequal', 'Pre-qualified'], ['submitted', 'Submitted'],
  ['offers', 'Offers in'], ['contracts', 'Contracts out'], ['signed', 'Contract signed'], ['funded', 'Funded'], ['declined', 'Declined / Dead deal'],
];
export const INDUSTRIES = ['Adult','Auto Repair','Auto Sales','Bail Bonds','Cannabis / CBD','Cash Business','Collections','Construction','Consulting',
  'Crypto','Debt Relief / Credit Repair','Dental','E-Commerce','Firearms','Fitness','Gambling','Gas Station','Healthcare','Hospitality',
  'Investment / Brokerage','Law Firm','Logistics','Manufacturing','Money Services / Check Cashing','Non-Profit','Professional Services',
  'Real Estate','Restaurant','Retail','Services','Solar','Staffing','Travel Agency','Trucking','Vape Shop','Wholesale','Other'];
export const money = (n: number | null | undefined) => '$' + (n ?? 0).toLocaleString('en-US');
