// Storage access for server routes that read a deal's files on someone's behalf (Send to lenders, auto-fill).
// Reps can't open or download documents themselves, so these routes read the files with the app's own key —
// only files whose rows the signed-in person could already see (their session checked the deal first), and the
// file contents go to lenders or the reader, never back to the person.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function fileStore(userDb: SupabaseClient): SupabaseClient {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!key) return userDb; // works for Admins and Team Leaders; Reps need the key set in Vercel
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
