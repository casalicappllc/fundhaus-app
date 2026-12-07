'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { Iso } from '@/lib/types';

const dec = (v: FormDataEntryValue | null) => { const s = String(v ?? '').replace(/[%\s]/g, ''); return s === '' || isNaN(Number(s)) ? null : Number(s); };
const txt = (v: FormDataEntryValue | null) => String(v ?? '').trim() || null;

/** ISO partners: outside brokers and sales offices that send deals in. */
export default function Isos() {
  const [isos, setIsos] = useState<Iso[] | null>(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState<Iso | 'new' | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('isos').select('*').order('name');
    if (error) setErr(error.message); else setIsos(data as Iso[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (err && !isos) return <div className="err">Couldn&apos;t load ISO&apos;s: {err}</div>;
  if (!isos) return <span className="note">Loading…</span>;
  const active = isos.filter(i => i.active).length;

  return (
    <>
      <div className="head">
        <div><h1>ISO&apos;s</h1><p>{isos.length} ISO partners · {active} active</p></div>
        <button className="btn solid" onClick={() => setEdit('new')}>Add ISO</button>
      </div>
      {isos.length === 0 ? <div className="card note">No ISO&apos;s yet. Add the brokers and sales offices that send you deals.</div> :
      <div className="tablewrap"><table>
        <thead><tr><th>ISO</th><th>Contact</th><th>Email</th><th>Phone</th><th>Split</th><th>Agreement</th></tr></thead>
        <tbody>{isos.map(i => (
          <tr key={i.id} onClick={() => setEdit(i)} style={{ opacity: i.active ? 1 : .45 }}>
            <td><b>{i.name}</b>{!i.active && ' (paused)'}<small>{i.notes}</small></td>
            <td>{i.contact_name ?? '—'}</td>
            <td>{i.email ? <a href={`mailto:${i.email}`} onClick={e => e.stopPropagation()}>{i.email}</a> : '—'}</td>
            <td>{i.phone ? <a href={`tel:${i.phone}`} onClick={e => e.stopPropagation()}>{i.phone}</a> : '—'}</td>
            <td>{i.split_pct != null ? i.split_pct + '%' : '—'}</td>
            <td>{i.agreement_signed ? <span className="tag a">Signed</span> : <span className="warn-txt">Not signed</span>}</td>
          </tr>))}</tbody>
      </table></div>}
      {edit && <IsoForm iso={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </>
  );
}

function IsoForm({ iso: i, onClose, onSaved }: { iso?: Iso; onClose: () => void; onSaved: () => void }) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setErr('');
    const f = new FormData(e.currentTarget);
    const row = {
      name: String(f.get('name')).trim(), contact_name: txt(f.get('contact_name')),
      email: txt(f.get('email'))?.toLowerCase() ?? null, phone: txt(f.get('phone')),
      split_pct: dec(f.get('split_pct')), agreement_signed: f.get('agreement_signed') === 'on',
      active: f.get('active') === 'on', notes: txt(f.get('notes')),
    };
    const { error } = i ? await supabase.from('isos').update(row).eq('id', i.id) : await supabase.from('isos').insert(row);
    setBusy(false);
    if (error) setErr(error.message); else onSaved();
  };
  const remove = async () => {
    if (!i || !window.confirm(`Delete ${i.name}?`)) return;
    const { error } = await supabase.from('isos').delete().eq('id', i.id);
    if (error) setErr(error.message); else onSaved();
  };
  return (
    <div className="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="modal" onSubmit={save}>
        <h2>{i ? 'Edit ISO' : 'Add ISO'}</h2>
        <div className="form">
          <div className="full"><label>ISO / company name</label><input name="name" required defaultValue={i?.name} /></div>
          <div><label>Contact name</label><input name="contact_name" defaultValue={i?.contact_name ?? ''} /></div>
          <div><label>Phone</label><input name="phone" type="tel" defaultValue={i?.phone ?? ''} /></div>
          <div><label>Email</label><input name="email" type="email" defaultValue={i?.email ?? ''} /></div>
          <div><label>Commission split %</label><input name="split_pct" inputMode="decimal" placeholder="50" defaultValue={i?.split_pct ?? ''} /></div>
          <div className="full"><label>Notes</label><textarea name="notes" rows={2} defaultValue={i?.notes ?? ''} /></div>
          <label className="full" style={{ display: 'flex', gap: 9, alignItems: 'center', margin: 0 }}>
            <input type="checkbox" name="agreement_signed" defaultChecked={i?.agreement_signed ?? false} style={{ width: 'auto' }} /> ISO agreement signed</label>
          <label className="full" style={{ display: 'flex', gap: 9, alignItems: 'center', margin: 0 }}>
            <input type="checkbox" name="active" defaultChecked={i?.active ?? true} style={{ width: 'auto' }} /> Active</label>
        </div>
        {err && <div className="err">{err}</div>}
        <div className="acts">
          {i && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={remove}>Delete</button>}
          <button type="button" className="btn flat" onClick={onClose}>Cancel</button>
          <button className="btn solid" disabled={busy}>{busy ? 'Saving…' : 'Save ISO'}</button>
        </div>
      </form>
    </div>
  );
}
