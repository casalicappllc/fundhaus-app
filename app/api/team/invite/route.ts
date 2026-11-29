// Emails a team member a link to set their password and get into the app. Admins only.
// Someone with no login yet gets an invite; someone who already has one gets a "set a new password" link.
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
const fail = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return fail(401, 'Sign in again and retry.');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const db = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = await db.rpc('is_admin');
  if (admin.error || admin.data !== true) return fail(403, 'Only admins can send invites.');

  const body = await req.json().catch(() => ({}));
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, 'That email doesn’t look right.');
  const member = await db.from('team').select('email, name').ilike('email', email).maybeSingle();
  if (member.error) return fail(500, member.error.message);
  if (!member.data) return fail(400, 'Add them to the team first.');

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!key) return fail(500, 'Invites need one setting in Vercel: SUPABASE_SERVICE_ROLE_KEY (Supabase → Project Settings → API keys → service_role / secret key). Add it, redeploy, then press Send invite again.');

  // Where the link in the email lands: this app, which then asks them to choose a password.
  const redirectTo = req.headers.get('origin') || new URL(req.url).origin;
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const inv = await sb.auth.admin.inviteUserByEmail(email, { redirectTo, data: { name: member.data.name ?? undefined } });
  if (!inv.error) return Response.json({ ok: true, sent: 'invite' });
  if (!/already|registered|exists/i.test(inv.error.message)) return fail(500, inv.error.message);

  // Already has a login (or an earlier invite): send a set-a-new-password link instead.
  const reset = await createClient(url, anon, { auth: { persistSession: false } }).auth.resetPasswordForEmail(email, { redirectTo });
  if (reset.error) return fail(500, reset.error.message);
  return Response.json({ ok: true, sent: 'reset' });
}
