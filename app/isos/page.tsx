'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ISO_DOC_COVERS, ISO_DOC_KINDS, ISO_DOCS_BUCKET, ISO_OPTIONAL_DOC_KINDS, type Iso, type IsoDoc } from '@/lib/types';

const dec = (v: FormDataEntryValue | null) => { const s = String(v ?? '').replace(/[%\s]/g, ''); return s === '' || isNaN(Number(s)) ? null : Number(s); };
const txt = (v: FormDataEntryValue | null) => String(v ?? '').trim() || null;
const MAX_BYTES = 25 * 1024 * 1024;
const TYPES: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', heif: 'image/heif', webp: 'image/webp' };
const ACCEPT = Object.keys(TYPES).map(e => '.' + e).join(',');
const when = (s: string) => new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
/** The ISO company leads; the contact person sits underneath. Older rows may only have a name filled in. */
const title = (i: Iso) => i.company?.trim() || i.name;
/** True when this kind is on file, directly or through an optional combined upload. */
const hasKind = (docs: IsoDoc[], kind: string) => docs.some(d => d.kind === kind || (ISO_DOC_COVERS[d.kind] ?? []).includes(kind));
const contact = (i: Iso) => i.contact_name?.trim() || (i.company?.trim() && i.name !== i.company ? i.name : null);

/** Independent sales people (ISOs) who send deals in, with their W-9, driver's license and voided check. */
export default function Isos() {
  const [isos, setIsos] = useState<Iso[] | null>(null);
  const [docs, setDocs] = useState<IsoDoc[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState<Iso | 'new' | null>(null);

  const load = useCallback(async () => {
    const [i, d] = await Promise.all([
      supabase.from('isos').select('*').order('name'),
      supabase.from('iso_docs').select('*').order('created_at'),
    ]);
    if (i.error) { setErr(i.error.message); return; }
    setIsos((i.data as Iso[]).sort((a, b) => title(a).localeCompare(title(b)))); setDocs((d.data ?? []) as IsoDoc[]);
  }, []);
  useEffect(() => { load(); supabase.rpc('is_admin').then(({ data }) => setIsAdmin(data === true)); }, [load]);

  if (err && !isos) return <div className="err">Couldn&apos;t load ISO&apos;s: {err}</div>;
  if (!isos) return <span className="note">Loading…</span>;
  const active = isos.filter(i => i.active).length;
  const missing = isos.filter(i => ISO_DOC_KINDS.some(([k]) => !hasKind(docs.filter(d => d.iso_id === i.id), k))).length;

  return (
    <>
      <div className="head">
        <div><h1>ISO&apos;s</h1><p>{isos.length} independent sales people · {active} active{missing > 0 && ` · ${missing} missing paperwork`}</p></div>
        <button className="btn solid" onClick={() => setEdit('new')}>Add ISO</button>
      </div>
      {isos.length > 0 && <p className="note" style={{ margin: '0 0 12px' }}>Press <b>Upload paperwork</b> on a row to add the W-9, signed ISO agreement, driver&apos;s license and voided check. If the agreement and license come as one file, use the optional combined slot.</p>}
      {isos.length === 0 ? <div className="card note">No ISO&apos;s yet. Add your independent sales people, then upload each one&apos;s W-9, driver&apos;s license and voided check.</div> :
      <div className="tablewrap"><table>
        <thead><tr><th>ISO company</th><th>Email</th><th>Phone</th><th>Split</th><th>Agreement</th><th>Paperwork</th><th></th></tr></thead>
        <tbody>{isos.map(i => (
          <tr key={i.id} onClick={() => setEdit(i)} style={{ opacity: i.active ? 1 : .45 }}>
            <td><b>{title(i)}</b>{!i.active && ' (paused)'}
              {contact(i) && <small>{contact(i)}</small>}
              {i.notes && <small>{i.notes}</small>}</td>
            <td>{i.email ? <a href={`mailto:${i.email}`} onClick={e => e.stopPropagation()}>{i.email}</a> : '—'}</td>
            <td>{i.phone ? <a href={`tel:${i.phone}`} onClick={e => e.stopPropagation()}>{i.phone}</a> : '—'}</td>
            <td>{i.split_pct != null ? i.split_pct + '%' : '—'}</td>
            <td>{i.agreement_signed || hasKind(docs.filter(d => d.iso_id === i.id), 'iso_agreement') ? <span className="tag a">Signed</span> : <span className="warn-txt">Not signed</span>}</td>
            <td><div className="tags" style={{ marginTop: 0 }}>{ISO_DOC_KINDS.map(([k, label]) => {
              const has = hasKind(docs.filter(d => d.iso_id === i.id), k);
              return <span key={k} className={`tag ${has ? 'a' : 'c'}`}>{has ? '✓' : '✕'} {label}</span>;
            })}</div></td>
            <td><button className="btn solid" style={{ whiteSpace: 'nowrap' }} onClick={e => { e.stopPropagation(); setEdit(i); }}>Upload paperwork</button></td>
          </tr>))}</tbody>
      </table></div>}
      {edit && <IsoForm iso={edit === 'new' ? undefined : edit} isAdmin={isAdmin}
        docs={edit === 'new' ? [] : docs.filter(d => d.iso_id === edit.id)}
        onClose={() => { setEdit(null); load(); }}
        onSaved={(saved, keepOpen) => { load(); setEdit(keepOpen ? saved : null); }}
        onDocs={load} />}
    </>
  );
}

function IsoForm({ iso: i, isAdmin, docs, onClose, onSaved, onDocs }: {
  iso?: Iso; isAdmin: boolean; docs: IsoDoc[]; onClose: () => void; onSaved: (iso: Iso, keepOpen: boolean) => void; onDocs: () => void;
}) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setErr('');
    const f = new FormData(e.currentTarget);
    const row = {
      // `name` mirrors the company so anything else that lists ISO's by name shows the company too.
      name: String(f.get('company')).trim(), company: txt(f.get('company')), contact_name: txt(f.get('contact_name')),
      email: txt(f.get('email'))?.toLowerCase() ?? null, phone: txt(f.get('phone')),
      split_pct: dec(f.get('split_pct')), agreement_signed: f.get('agreement_signed') === 'on' || hasKind(docs, 'iso_agreement'),
      active: f.get('active') === 'on', notes: txt(f.get('notes')),
    };
    const r = i ? await supabase.from('isos').update(row).eq('id', i.id).select().single()
                : await supabase.from('isos').insert(row).select().single();
    setBusy(false);
    // A brand-new ISO stays open so the paperwork can go straight in.
    if (r.error) setErr(r.error.message); else onSaved(r.data as Iso, !i);
  };
  const remove = async () => {
    if (!i || !window.confirm(`Delete ${title(i)} and their uploaded paperwork? This can't be undone.`)) return;
    if (docs.length) {
      const s = await supabase.storage.from(ISO_DOCS_BUCKET).remove(docs.map(d => d.storage_path));
      if (s.error) { setErr(s.error.message); return; }
    }
    const { error } = await supabase.from('isos').delete().eq('id', i.id);
    if (error) setErr(error.message); else onClose();
  };
  return (
    <div className="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal wide">
        {i && <><h2 style={contact(i) ? { marginBottom: 2 } : undefined}>{title(i)}</h2>
          {contact(i) && <p className="note" style={{ margin: '0 0 14px' }}>{contact(i)}</p>}
          <Paperwork iso={i} docs={docs} isAdmin={isAdmin} onChange={onDocs} /></>}
        <form onSubmit={save} style={i ? { marginTop: 22, borderTop: '1px solid var(--line)', paddingTop: 16 } : undefined}>
          {i ? <h3 style={{ margin: '0 0 12px' }}>Details</h3> : <h2>Add ISO</h2>}
          <div className="form">
            <div><label>ISO company name</label><input name="company" required defaultValue={i ? title(i) : ''} /></div>
            <div><label>Contact name</label><input name="contact_name" placeholder="Person you deal with" defaultValue={i ? contact(i) ?? '' : ''} /></div>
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
            {i && isAdmin && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={remove}>Delete</button>}
            <button type="button" className="btn flat" onClick={onClose}>{i ? 'Close' : 'Cancel'}</button>
            <button className="btn solid" disabled={busy}>{busy ? 'Saving…' : i ? 'Save changes' : 'Save and add paperwork'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** One upload slot per document. Everyone can upload; only Admins can open or delete (they hold SSNs and bank numbers). */
function Paperwork({ iso, docs, isAdmin, onChange }: { iso: Iso; docs: IsoDoc[]; isAdmin: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});

  const upload = async (kind: string, files: File[]) => {
    if (!files.length) return;
    setErr(''); setBusy(kind);
    const { data: u } = await supabase.auth.getUser();
    const problems: string[] = [];
    for (const file of files) {
      const ext = (file.name.split('.').pop() ?? '').toLowerCase();
      const type = TYPES[ext];
      if (!type) { problems.push(`${file.name}: only PDF or photo files`); continue; }
      if (file.size > MAX_BYTES) { problems.push(`${file.name}: over 25 MB`); continue; }
      const path = `${iso.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]+/g, '_').slice(-80)}`;
      const up = await supabase.storage.from(ISO_DOCS_BUCKET).upload(path, file, { contentType: type, upsert: false });
      if (up.error) { problems.push(`${file.name}: ${up.error.message}`); continue; }
      const row = await supabase.from('iso_docs').insert({ iso_id: iso.id, kind, file_name: file.name, storage_path: path, size_bytes: file.size, uploaded_by: u.user?.email ?? null });
      if (row.error) problems.push(`${file.name}: ${row.error.message}`);
      else if (kind === 'iso_agreement' || (ISO_DOC_COVERS[kind] ?? []).includes('iso_agreement')) await supabase.from('isos').update({ agreement_signed: true }).eq('id', iso.id);
    }
    setBusy(''); const el = inputs.current[kind]; if (el) el.value = '';
    if (problems.length) setErr(problems.join(' · '));
    onChange();
  };

  // Links expire after 60 seconds.
  const open = async (d: IsoDoc) => {
    const tab = window.open('', '_blank');
    const { data, error } = await supabase.storage.from(ISO_DOCS_BUCKET).createSignedUrl(d.storage_path, 60);
    if (error || !data) { tab?.close(); setErr(error?.message ?? 'Could not open the file.'); return; }
    if (tab) tab.location.href = data.signedUrl;
  };
  const remove = async (d: IsoDoc) => {
    if (!window.confirm(`Delete ${d.file_name}? This can't be undone.`)) return;
    const s = await supabase.storage.from(ISO_DOCS_BUCKET).remove([d.storage_path]);
    if (s.error) { setErr(s.error.message); return; }
    const { error } = await supabase.from('iso_docs').delete().eq('id', d.id);
    if (error) setErr(error.message); else onChange();
  };

  return (
    <div>
      <h3 style={{ margin: '0 0 4px' }}>Paperwork</h3>
      <p className="note" style={{ margin: 0 }}>PDF or photo, up to 25 MB.{isAdmin ? ' Only Admins can open these files.' : ' You can upload; only Admins can open these files.'}</p>
      {[...ISO_DOC_KINDS.map(([k, l]) => [k, l, false] as const), ...ISO_OPTIONAL_DOC_KINDS.map(([k, l]) => [k, l, true] as const)].map(([kind, label, optional]) => {
        const mine = docs.filter(d => d.kind === kind);
        // A required slot left empty is fine when the combined file already covers it.
        const coveredBy = !optional && !mine.length && hasKind(docs, kind) ? ISO_OPTIONAL_DOC_KINDS.find(([k]) => (ISO_DOC_COVERS[k] ?? []).includes(kind))?.[1] : undefined;
        return (
          <div className="doc" key={kind}>
            <div className="doc-main">
              <b className="doc-name" style={{ whiteSpace: 'normal' }}>{mine.length || coveredBy ? '✓ ' : ''}{label}{optional && <span className="note" style={{ fontWeight: 400 }}> · optional</span>}</b>
              {mine.length === 0 ? (coveredBy ? <span className="note">Covered by the combined file below</span>
                : optional ? <span className="note">Use this if the agreement and license are in one file</span>
                : <span className="warn-txt">Not uploaded</span>) : mine.map(d => (
                <span key={d.id} style={{ display: 'flex', gap: 8, alignItems: 'center', whiteSpace: 'normal' }}>
                  {isAdmin ? <button type="button" className="doc-name" style={{ display: 'inline', fontWeight: 600, fontSize: 12.5 }} onClick={() => open(d)}>{d.file_name}</button> : d.file_name}
                  <span style={{ display: 'inline' }}>· {when(d.created_at)}</span>
                  {isAdmin && <button type="button" className="btn flat" style={{ padding: '2px 8px', fontSize: 11.5 }} onClick={() => remove(d)}>Delete</button>}
                </span>))}
            </div>
            <button type="button" className="btn solid" disabled={!!busy} onClick={() => inputs.current[kind]?.click()}>
              {busy === kind ? 'Uploading…' : mine.length ? 'Add another' : 'Upload'}</button>
            <input ref={el => { inputs.current[kind] = el; }} type="file" multiple accept={ACCEPT} hidden onChange={e => upload(kind, Array.from(e.target.files ?? []))} />
          </div>);
      })}
      {err && <div className="err">{err}</div>}
    </div>
  );
}
