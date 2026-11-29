import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
// Invite and password-reset emails land here with "#...type=invite" (or recovery) in the address.
// Read it before the client signs the user in and clears the address.
const hash = typeof window !== 'undefined' ? new URLSearchParams(window.location.hash.slice(1)) : null;
/** 'invite' or 'recovery' when the page was opened from one of those emails: the user then sets a password. */
export const authLinkType = hash?.get('type') === 'invite' || hash?.get('type') === 'recovery' ? hash.get('type') : null;
/** The reason an emailed link didn't work (usually that it expired), if it didn't. */
export const authLinkError = hash?.get('error_description')?.replace(/\+/g, ' ') ?? null;
export const configured = Boolean(url && key);
export const supabase: SupabaseClient = configured ? createClient(url!, key!) : (null as unknown as SupabaseClient);
