'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase, configured, authLinkType, authLinkError } from '@/lib/supabase';

type Gate = 'loading' | 'out' | 'notteam' | 'in' | 'setpw';

export default function Shell({ children }: { children: React.ReactNode }) {
  const [gate, setGate] = useState<Gate>('loading');
  const [email, setEmail] = useState('');
  const path = usePathname();
  const [needsPassword, setNeedsPassword] = useState(Boolean(authLinkType));

  useEffect(() => {
    if (!configured) return;
    const check = async (userEmail?: string) => {
      if (!userEmail) { setGate('out'); return; }
      setEmail(userEmail);
      // Row-level security only returns team rows to team members.
      const { data } = await supabase.from('team').select('email').limit(1);
      setGate(data && data.length ? 'in' : 'notteam');
    };
    supabase.auth.getSession().then(({ data }) => check(data.session?.user.email));
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => {
      if (e === 'PASSWORD_RECOVERY') setNeedsPassword(true);
      check(s?.user.email);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  if (!configured) return (
    <div className="center"><div className="login">
      <span className="wordmark">FUNDHAUS</span>
      <p>The app isn&apos;t connected to its database yet. Add the two Supabase values in Vercel (Settings → Environment Variables) and redeploy.</p>
    </div></div>
  );
  if (gate === 'loading') return <div className="center"><span className="note">Loading…</span></div>;
  if (gate === 'out') return <Login />;
  if (needsPassword) return <SetPassword email={email} first={authLinkType === 'invite'} onDone={() => setNeedsPassword(false)} />;
  if (gate === 'notteam') return (
    <div className="center"><div className="login">
      <span className="wordmark">FUNDHAUS</span>
      <p>{email} is signed in but isn&apos;t on the FundHaus team list, so there is nothing to show.</p>
      <button className="btn flat" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </div></div>
  );

  const nav: [string, string][] = [['/', 'Pipeline'], ['/lenders', 'Lenders'], ['/team', 'Team'], ['/isos', "ISO's"]];
  return (
    <>
      <header className="top">
        <span className="wordmark">FUNDHAUS</span>
        <nav>{nav.map(([href, label]) => {
          const on = href === '/' ? path === '/' || path.startsWith('/deals') : path.startsWith(href);
          return <Link key={href} href={href} className={on ? 'on' : ''}>{label}</Link>;
        })}</nav>
        <div className="who"><span>{email}</span><button onClick={() => supabase.auth.signOut()}>Sign out</button></div>
      </header>
      <main>{children}</main>
    </>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(authLinkError ? `That link didn't work (${authLinkError}). Press "Forgot password?" for a new one.` : '');
  const forgot = async () => {
    setErr(''); setSent('');
    if (!email) { setErr('Type your email first, then press "Forgot password?".'); return; }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    setBusy(false);
    if (error) setErr(error.message); else setSent(`If ${email} has a login, a link to set a new password is on its way. Check your inbox.`);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setErr(error.message);
    setBusy(false);
  };
  return (
    <div className="center"><form className="login" onSubmit={submit}>
      <span className="wordmark">FUNDHAUS</span>
      <p>Broker console — team sign-in</p>
      <div className="f"><label>Email</label><input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></div>
      <div className="f"><label>Password</label><input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></div>
      <button className="btn solid" style={{ width: '100%' }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <button type="button" className="btn flat" style={{ width: '100%', marginTop: 8 }} disabled={busy} onClick={forgot}>Forgot password?</button>
      {sent && <p className="note" style={{ marginTop: 12 }}>{sent}</p>}
      {err && <div className="err">{err}</div>}
    </form></div>
  );
}

/** Shown after opening an invite or password-reset email: pick a password, then go straight in. */
function SetPassword({ email, first, onDone }: { email: string; first: boolean; onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (pw.length < 8) { setErr('Use at least 8 characters.'); return; }
    if (pw !== pw2) { setErr("The two passwords don't match."); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) setErr(error.message); else onDone();
  };
  return (
    <div className="center"><form className="login" onSubmit={submit}>
      <span className="wordmark">FUNDHAUS</span>
      <p>{first ? 'Welcome to FundHaus. Choose a password' : 'Choose a new password'}{email ? ` for ${email}` : ''}. You'll use it with your email to sign in.</p>
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <div className="f"><label>New password</label><input type="password" autoComplete="new-password" required value={pw} onChange={e => setPw(e.target.value)} /></div>
      <div className="f"><label>Type it again</label><input type="password" autoComplete="new-password" required value={pw2} onChange={e => setPw2(e.target.value)} /></div>
      <button className="btn solid" style={{ width: '100%' }} disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      {err && <div className="err">{err}</div>}
    </form></div>
  );
}
