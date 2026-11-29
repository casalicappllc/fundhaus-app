'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ROLES, personName, roleName, type Role, type TeamMember } from '@/lib/types';

type Login = { email: string; has_login: boolean; invited_at: string | null; last_sign_in_at: string | null };
const day = (s: string) => new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** Who's on the team, what role each person has, and whether they've set up their login. Admins manage it. */
export default function Team() {
  const [team, setTeam] = useState<TeamMember[] | null>(null);
  const [logins, setLogins] = useState<Record<string, Login>>({});
  const [me, setMe] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const [{ data: u }, t, l] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from('team').select('email, name, role, added_at').order('added_at'),
      supabase.rpc('team_logins'),
    ]);
    if (t.error) { setErr(t.error.message); return; }
    setMe((u.user?.email ?? '').toLowerCase());
    setTeam(t.data as TeamMember[]);
    if (!l.error) setLogins(Object.fromEntries((l.data as Login[]).map(x => [x.email.toLowerCase(), x])));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (err && !team) return <div className="err">Couldn&apos;t load the team: {err}</div>;
  if (!team) return <span className="note">Loading…</span>;
  const isAdmin = team.some(m => m.email.toLowerCase() === me && m.role === 'admin');

  const invite = async (email: string) => {
    setErr(''); setMsg(''); setBusy(email);
    const { data: s } = await supabase.auth.getSession();
    const r = await fetch('/api/team/invite', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${s.session?.access_token ?? ''}` },
      body: JSON.stringify({ email }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy('');
    if (!r.ok) { setErr(j.error ?? 'The invite didn’t go out. Try again.'); return; }
    setMsg(j.sent === 'reset'
      ? `${email} already has a login, so they were emailed a link to set a new password.`
      : `Invite sent to ${email}. They open the email, choose a password, and they're in.`);
    load();
  };

  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setErr(''); setMsg('');
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email') ?? '').trim().toLowerCase();
    const name = String(f.get('name') ?? '').trim() || null;
    const role = String(f.get('role') ?? 'rep') as Role;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setErr('That email doesn’t look right.'); return; }
    if (team.some(m => m.email.toLowerCase() === email)) { setErr(`${email} is already on the team.`); return; }
    const { error } = await supabase.from('team').insert({ email, name, role });
    if (error) { setErr(error.message); return; }
    setAdding(false); await load();
    await invite(email);
  };

  const setRole = async (m: TeamMember, role: Role) => {
    setErr(''); setMsg('');
    const { error } = await supabase.from('team').update({ role }).eq('email', m.email);
    if (error) setErr(error.message); else load();
  };

  const remove = async (m: TeamMember) => {
    if (!window.confirm(`Remove ${personName(m)} from the team? They won't be able to see anything in the app. Their deals stay, and you can assign them to someone else.`)) return;
    setErr(''); setMsg('');
    const { error } = await supabase.from('team').delete().eq('email', m.email);
    if (error) setErr(error.message); else load();
  };

  const status = (m: TeamMember) => {
    const l = logins[m.email.toLowerCase()];
    if (!l) return <span className="note">—</span>;
    if (l.has_login) return <>Active<small>{l.last_sign_in_at ? 'last signed in ' + day(l.last_sign_in_at) : 'hasn’t signed in yet'}</small></>;
    if (l.invited_at) return <><span className="warn-txt">Invited</span><small>sent {day(l.invited_at)} · no password yet</small></>;
    return <span className="warn-txt">Not invited yet</span>;
  };

  return (
    <>
      <div className="head">
        <div><h1>Team</h1><p>{team.length} {team.length === 1 ? 'person' : 'people'} · only people on this list can sign in and see anything</p></div>
        {isAdmin && !adding && <button className="btn solid" onClick={() => { setAdding(true); setErr(''); setMsg(''); }}>Invite teammate</button>}
      </div>

      {adding && (
        <form className="card" onSubmit={add} style={{ marginBottom: 14 }}>
          <h3>Invite teammate</h3>
          <div className="form">
            <div><label>Name</label><input name="name" placeholder="e.g. Frank Savage" autoComplete="off" /></div>
            <div><label>Email</label><input name="email" type="email" required placeholder="name@company.com" autoComplete="off" /></div>
            <div className="full"><label>Role</label><select name="role" defaultValue="rep">
              {ROLES.map(([k, t, d]) => <option key={k} value={k}>{t} — {d}</option>)}
            </select></div>
          </div>
          <p className="note" style={{ marginTop: 10 }}>They get an email with a link to choose their password, then sign in here with their email.</p>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button className="btn solid" disabled={!!busy}>{busy ? 'Sending…' : 'Add & send invite'}</button>
            <button type="button" className="btn flat" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      )}

      {msg && <div className="card note" style={{ marginBottom: 14 }}>{msg}</div>}
      {err && <div className="err" style={{ marginBottom: 14 }}>{err}</div>}

      <div className="tablewrap"><table>
        <thead><tr><th>Name</th><th>Role</th><th>Login</th><th>Added</th>{isAdmin && <th />}</tr></thead>
        <tbody>{team.map(m => {
          const self = m.email.toLowerCase() === me;
          const l = logins[m.email.toLowerCase()];
          return (
            <tr key={m.email}>
              <td><b>{personName(m)}{self && ' (you)'}</b><small>{m.email}</small></td>
              <td>{isAdmin && !self
                ? <select value={m.role} onChange={e => setRole(m, e.target.value as Role)} aria-label={`Role for ${personName(m)}`} style={{ width: 'auto' }}>
                    {ROLES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                  </select>
                : <span className="tag">{roleName(m.role)}</span>}</td>
              <td>{status(m)}</td>
              <td>{day(m.added_at)}</td>
              {isAdmin && <td style={{ whiteSpace: 'nowrap' }}>
                {!self && <button className="btn sm flat" disabled={busy === m.email} onClick={() => invite(m.email)}>
                  {busy === m.email ? 'Sending…' : l?.has_login ? 'Send password reset' : l?.invited_at ? 'Resend invite' : 'Send invite'}</button>}{' '}
                {!self && <button className="btn sm flat" onClick={() => remove(m)} aria-label={`Remove ${personName(m)}`}>Remove</button>}
              </td>}
            </tr>
          );
        })}</tbody>
      </table></div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Roles</h3>
        {ROLES.map(([k, t, d]) => <p key={k} className="note" style={{ marginBottom: 6 }}><b>{t}</b> — {d}.</p>)}
        <p className="note" style={{ marginTop: 10 }}>&ldquo;Their own deals&rdquo; are the deals they created, plus any an Admin gives them with <b>Assigned to</b> on the deal page.</p>
      </div>
    </>
  );
}
