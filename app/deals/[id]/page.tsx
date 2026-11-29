'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { STAGES, money, personName, type Deal, type DealDocument, type Lender, type Submission, type TeamMember } from '@/lib/types';
import { matchAll, paperGrade } from '@/lib/matching';
import DealForm from '@/components/DealForm';
import Documents, { removeDealFiles } from '@/components/Documents';
import Positions, { LEV_CLASS, type Position } from '@/components/Positions';
import AutoFill from '@/components/AutoFill';
import DataMerch from '@/components/DataMerch';
import SendToLenders from '@/components/SendToLenders';
import Offers from '@/components/Offers';
import { recipients } from '@/lib/submit';
import { burden, leverageBand } from '@/lib/positions';

export default function DealPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [deal, setDeal] = useState<Deal | null>(null);
  const [lenders, setLenders] = useState<Lender[]>([]);
  const [subs, setSubs] = useState<Submission[]>([]);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState(false);
  const [positions, setPositions] = useState<Position[] | null>(null);
  const [docs, setDocs] = useState<DealDocument[] | null>(null);
  const [posKey, setPosKey] = useState(0);
  // null = closed, 'all' = every lender that fits, otherwise the one lender id picked from its row.
  const [sending, setSending] = useState<string | null>(null);
  // Lender name to start a new offer for ('' = blank form); null = nothing asked.
  const [offerFor, setOfferFor] = useState<string | null>(null);
  const offerHandled = useCallback(() => setOfferFor(null), []);
  // Admins see an "Assigned to" picker with everyone on the team.
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    supabase.rpc('is_admin').then(({ data }) => setIsAdmin(data === true));
    supabase.from('team').select('email, name, role, added_at').order('name').then(({ data }) => setTeam((data ?? []) as TeamMember[]));
  }, []);

  const load = useCallback(async () => {
    const [d, l, s] = await Promise.all([
      supabase.from('deals').select('*').eq('id', id).maybeSingle(),
      supabase.from('lenders').select('*'),
      supabase.from('submissions').select('*').eq('deal_id', id),
    ]);
    const e = d.error ?? l.error ?? s.error;
    if (e) { setErr(e.message); return; }
    if (!d.data) { setErr('This deal no longer exists.'); return; }
    setDeal(d.data as Deal); setLenders(l.data as Lender[]); setSubs(s.data as Submission[]);
  }, [id]);
  useEffect(() => { load(); }, [load]);
  // After the documents are read: reload the deal and the positions list.
  const afterRead = useCallback(() => { load(); setPosKey(k => k + 1); }, [load]);

  const run = async (q: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await q; if (error) setErr(error.message); else { setErr(''); await load(); }
  };
  if (!deal) return err ? <div className="err">{err} <Link href="/">Back to pipeline</Link></div> : <span className="note">Loading…</span>;

  const matches = matchAll(deal, lenders);
  const subFor = (lid: string) => subs.find(s => s.lender_id === lid);
  const setStage = (stage: string) => run(supabase.from('deals').update({ stage }).eq('id', deal.id));
  const assign = (email: string) => run(supabase.from('deals').update({ assigned_to: email }).eq('id', deal.id));
  const assignee = (deal.assigned_to ?? '').toLowerCase();
  const submit = async (lid: string) => {
    if (deal.datamerch_status === 'hit' && !window.confirm(`${deal.business} has records on DataMerch. Submit to this lender anyway?`)) return;
    await run(supabase.from('submissions').insert({ deal_id: deal.id, lender_id: lid }));
    if (['new', 'prequal'].includes(deal.stage)) await setStage('submitted');
  };
  const setStatus = (s: Submission, status: string) => run(supabase.from('submissions').update({ status }).eq('id', s.id));
  const saveFunding = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    const n = (k: string) => Math.max(0, Math.round(Number(String(f.get(k)).replace(/[$,\s]/g, '')) || 0));
    await run(supabase.from('deals').update({ funded_amount: n('funded_amount'), commission: n('commission'), stage: 'funded' }).eq('id', deal.id));
  };
  const remove = async () => {
    if (!window.confirm(`Delete ${deal.business} and all of its documents? This can't be undone.`)) return;
    const fileErr = await removeDealFiles(deal.id);
    if (fileErr) { setErr(`Couldn't delete the deal's documents, so the deal was kept: ${fileErr}`); return; }
    const { error } = await supabase.from('deals').delete().eq('id', deal.id);
    if (error) setErr(error.message); else router.push('/');
  };
  const g = paperGrade(deal);
  const lev = positions ? burden(positions, deal.monthly_revenue) : null;
  const band = lev ? leverageBand(lev.pct) : null;
  const pending = positions ? positions.filter(p => p.status === 'active' && !(p.payment > 0)).length : 0;

  return (
    <>
      <Link className="back" href="/">‹ Pipeline</Link>
      <div className="head">
        <div><h1>{deal.business}{deal.datamerch_status === 'hit' && <span className="tag c dm-flag">On DataMerch</span>}</h1><p>{[deal.city, deal.industry, 'requesting ' + money(deal.amount_requested)].filter(Boolean).join(' · ')}</p></div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select style={{ width: 'auto' }} value={deal.stage} onChange={e => setStage(e.target.value)}>
            {STAGES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
          {isAdmin && team.length > 0 && (
            <select style={{ width: 'auto' }} value={assignee} onChange={e => assign(e.target.value)} aria-label="Assigned to">
              {!team.some(m => m.email.toLowerCase() === assignee) && <option value={assignee}>Assigned to: {assignee || 'nobody'}</option>}
              {team.map(m => <option key={m.email} value={m.email.toLowerCase()}>Assigned to: {personName(m)}</option>)}
            </select>
          )}
          <button className="btn solid" onClick={() => setOfferFor('')}>+ Add offer</button>
          {deal.stage !== 'declined' && deal.stage !== 'funded' && <button className="btn flat" onClick={() => setStage('declined')}>Declined / Dead</button>}
          <button className="btn flat" onClick={() => setEditing(true)}>Edit</button>
          <button className="btn danger" onClick={remove}>Delete</button>
        </div>
      </div>
      {err && <div className="err" style={{ marginBottom: 12 }}>{err}</div>}
      <div className="grid2">
        <div>
          <DataMerch deal={deal} onDone={load} />
          <AutoFill deal={deal} docs={docs} onDone={afterRead} />
          <div className="card">
            <h3>Underwriting snapshot</h3>
            <div className="kv">
              <div><span>Monthly revenue{deal.auto_summary?.avg_revenue != null && deal.auto_summary.avg_revenue === deal.monthly_revenue && ' · statement average'}</span><b>{money(deal.monthly_revenue)}</b></div>
              <div><span>Time in business</span><b>{(deal.tib_months / 12).toFixed(1)} yrs</b></div>
              <div><span>Owner FICO</span><b>{deal.fico}</b></div>
              <div><span>Open positions</span><b>{deal.positions}</b></div>
              <div><span>NSFs, last 90 days</span><b>{deal.nsf_90d}</b></div>
              <div><span>Paper grade</span><b>{g} paper</b></div>
              <div className="lev">
                <span>Leverage — payments on current positions ÷ monthly revenue</span>
                {!lev ? <b>…</b>
                  : lev.count === 0 ? <b>0% · no positions listed</b>
                  : lev.pct == null ? <b>Add monthly revenue to see leverage</b>
                  : <>
                    <b className={LEV_CLASS[band ?? ''] ?? ''}>{lev.pct}% · {band}</b>
                    <small>${Math.round(lev.perMonth).toLocaleString('en-US')}/mo in payments on {money(deal.monthly_revenue)}/mo revenue{pending > 0 && ` · ${pending} position${pending > 1 ? 's' : ''} not debiting yet, so real leverage is higher`}</small>
                  </>}
              </div>
            </div>
          </div>
          <Positions key={posKey} deal={deal} onCountChange={load} onLoaded={setPositions} />
          <Offers deal={deal} lenders={lenders} subs={subs} onChange={load} addFor={offerFor} onAddHandled={offerHandled} />
          <div className="card">
            <div className="match-top">
              <h3>Lender match — {matches.filter(m => m.pass).length} of {matches.length} fit</h3>
              {matches.length > 0 && <button className="btn send" onClick={() => setSending('all')}>✉ Send to lenders</button>}
            </div>
            {matches.length === 0 && <p className="note">No lenders yet. <Link href="/lenders" style={{ textDecoration: 'underline' }}>Add your lender list</Link> and every deal is scored against it.</p>}
            {matches.map(m => {
              const s = subFor(m.lender.id); const fails = m.checks.filter(c => !c.ok); const canEmail = !!recipients(m.lender).to;
              return (
                <div className="match" key={m.lender.id}>
                  <div className="match-h"><b>{m.lender.name}</b>
                    <span className={`tag ${m.score >= 90 ? 'a' : m.score >= 65 ? 'b' : 'c'}`}>{m.score}% fit</span></div>
                  <p>{[m.lender.paper && m.lender.paper + ' paper', m.lender.factor_low && (m.lender.factor_high && m.lender.factor_high !== m.lender.factor_low ? `${m.lender.factor_low}–${m.lender.factor_high}` : `${m.lender.factor_low}`), m.lender.speed,
                    m.lender.commission_pct != null && `${m.lender.commission_pct}% commission`].filter(Boolean).join(' · ')}</p>
                  <div className="tags">{m.checks.map(c => <span key={c.label} className={`tag ${c.ok ? 'a' : 'c'}`}>{c.ok ? '✓' : '✕'} {c.label}</span>)}</div>
                  {fails.length > 0 && <p className="fail" style={{ marginTop: 9, marginBottom: 0 }}>{fails.map(c => `${c.label}: ${c.got} (needs ${c.need})`).join(' · ')}</p>}
                  <div className="acts">
                    <button className="btn sm solid" onClick={() => setOfferFor(m.lender.name)}>+ Add offer</button>
                    {!s && canEmail && <button className="btn sm send" onClick={() => setSending(m.lender.id)}>✉ Send{m.pass ? '' : ' anyway'}</button>}
                    {!s && <button className="btn sm flat" onClick={() => submit(m.lender.id)}>{m.pass ? 'Mark submitted' : 'Mark submitted anyway'} (no email)</button>}
                    {s && !s.sent_at && s.status === 'sent' && canEmail && <button className="btn sm send" onClick={() => setSending(m.lender.id)}>✉ Send email</button>}
                    {s && <>
                      <span className={`tag ${s.status === 'offer' ? 'a' : s.status === 'declined' ? 'c' : 'b'}`} style={{ padding: '7px 10px' }}>
                        {s.status === 'sent' ? (s.sent_at ? `Emailed ${new Date(s.sent_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} — waiting` : 'Submitted — waiting') : s.status === 'offer' ? 'Offer received' : 'Declined'}</span>
                      {s.status !== 'offer' && <button className="btn sm flat" onClick={() => setStatus(s, 'offer')}>Offer in</button>}
                      {s.status !== 'declined' && <button className="btn sm flat" onClick={() => setStatus(s, 'declined')}>Declined</button>}
                      <button className="btn sm flat" onClick={() => run(supabase.from('submissions').delete().eq('id', s.id))}>Undo</button>
                    </>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div>
          <div className="card">
            <h3>Contact</h3>
            <div className="kv" style={{ gridTemplateColumns: '1fr' }}>
              <div><span>Owner</span><b>{deal.owner_name || '—'}</b></div>
              <div><span>Phone</span><b>{deal.phone ? <a href={`tel:${deal.phone}`}>{deal.phone}</a> : '—'}</b></div>
              <div><span>Email</span><b>{deal.email ? <a href={`mailto:${deal.email}`}>{deal.email}</a> : '—'}</b></div>
              <div><span>Use of funds</span><b>{deal.use_of_funds || '—'}</b></div>
              {deal.notes && <div><span>Notes</span><b style={{ fontWeight: 500 }}>{deal.notes}</b></div>}
            </div>
          </div>
          <Documents key={'docs' + posKey} dealId={deal.id} onChange={setDocs} />
          <form className="card" onSubmit={saveFunding}>
            <h3>Funding</h3>
            <div className="form">
              <div><label>Funded amount ($)</label><input name="funded_amount" inputMode="numeric" required defaultValue={deal.funded_amount ?? ''} /></div>
              <div><label>Commission ($)</label><input name="commission" inputMode="numeric" required defaultValue={deal.commission ?? ''} /></div>
            </div>
            <button className="btn flat" style={{ marginTop: 13 }}>Save and mark funded</button>
          </form>
        </div>
      </div>
      {sending && <SendToLenders deal={deal} matches={matches} subs={subs} docs={docs ?? []} only={sending === 'all' ? undefined : sending}
        activePositions={positions ? positions.filter(p => p.status === 'active').length : deal.positions}
        funders={positions ? positions.filter(p => p.status === 'active') : []}
        onClose={() => setSending(null)} onSent={load} />}
      {editing && <DealForm deal={deal} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />}
    </>
  );
}
