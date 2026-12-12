'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { hqFetch, headers } from './useHQ';
import { fmtDay } from '@/lib/dates';
import { nameOf } from '@/lib/people';
import { CATEGORIES, money, parseBankCsv } from '@/lib/expenses';

const PAYER_LABEL = { collin: 'Collin', makenzie: 'Mak', company: 'Company card' };
const monthName = (ym) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const sum = (rows) => rows.reduce((s, x) => s + x.amount_cents, 0);

// A phone photo can be 5 MB or more; send a JPEG no wider than 2000px instead. PDFs go as they are.
async function shrink(file) {
  if (!file || !file.type.startsWith('image/') || file.type === 'image/gif' || file.size < 1_500_000) return file;
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

function csvOf(rows) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Date', 'Paid to', 'Amount', 'Category', 'Paid by', 'Note', 'Receipt', 'Source'];
  const body = rows.map((x) => [x.spent_on, x.vendor, (x.amount_cents / 100).toFixed(2), x.category,
    PAYER_LABEL[x.paid_by] || '', x.note, x.has_receipt ? x.receipt_name || 'yes' : x.source === 'gmail' ? 'Gmail' : '', x.source]);
  return [head, ...body].map((r) => r.map(q).join(',')).join('\n');
}

// Mercury's CSV export, read in the browser and shown before anything is saved: tick what's a business
// cost, fix a category, then import. Payments already in HQ (same date, payee, amount and timestamp)
// are shown greyed out and never added twice. Transfers start unticked; money in is left out.
function ImportPanel({ me, rows, onDone, onClose, say }) {
  const [pre, setPre] = useState(null);
  const [busy, setBusy] = useState(false);
  const have = useMemo(() => new Set(rows.map((x) => x.source_ref).filter(Boolean)), [rows]);

  const read = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const r = parseBankCsv(await file.text(), 'mercury');
    setPre(r.error ? r : { ...r, rows: r.rows.map((x) => ({ ...x, already: have.has(x.source_ref), on: !have.has(x.source_ref) && !x.transfer })) });
  };
  const change = (i, patch) => setPre((p) => ({ ...p, rows: p.rows.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const picked = pre?.rows?.filter((x) => x.on && !x.already) || [];
  const go = async () => {
    setBusy(true);
    try {
      const r = await hqFetch('/api/hq/expenses', { method: 'POST', body: JSON.stringify({ type: 'import', bank: 'mercury', actor: me, items: picked }) });
      say(`Added ${r.added} expense${r.added === 1 ? '' : 's'} from Mercury${r.already ? ` (${r.already} were already here)` : ''}.`);
      onDone(r.expenses);
    } catch (e) { say(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="card-lite exp-import">
      <h3>Import from Mercury</h3>
      <p>In Mercury, open Transactions, pick the dates, then Export and choose CSV. Choose that file here. Nothing is saved until you press Import.</p>
      <input type="file" accept=".csv,text/csv" onChange={read} aria-label="Mercury CSV file" />
      {pre?.error && <p className="exp-import-err">{pre.error}</p>}
      {pre && !pre.error && (
        <>
          <p className="hq-muted exp-import-sum">
            {pre.rows.length} payment{pre.rows.length === 1 ? '' : 's'} out
            {pre.rows.some((x) => x.transfer) && `, transfers left unticked`}
            {pre.rows.some((x) => x.already) && `, ${pre.rows.filter((x) => x.already).length} already here`}.
            {pre.moneyIn > 0 && ` ${pre.moneyIn} money-in row${pre.moneyIn === 1 ? '' : 's'} left out.`}
            {pre.failed > 0 && ` ${pre.failed} failed or cancelled left out.`}
            {pre.unreadable > 0 && ` ${pre.unreadable} row${pre.unreadable === 1 ? '' : 's'} couldn’t be read.`}
          </p>
          {pre.rows.length > 0 && (
            <ul className="exp-import-rows">
              {pre.rows.map((x, i) => (
                <li key={x.source_ref} className={x.already ? 'exp-import-had' : ''}>
                  <input type="checkbox" checked={x.on && !x.already} disabled={x.already} onChange={(e) => change(i, { on: e.target.checked })}
                    aria-label={`Import ${x.vendor}, $${x.amount}`} />
                  <span className="exp-date">{fmtDay(x.spent_on, { month: 'short', day: 'numeric' })}</span>
                  <span className="exp-import-vendor">{x.vendor}{x.already ? ' · already here' : x.transfer ? ' · transfer?' : ''}</span>
                  <select value={x.category} disabled={x.already} onChange={(e) => change(i, { category: e.target.value })} aria-label={`Category for ${x.vendor}`}>
                    {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <span className="exp-amt">{money(x.amount_cents)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="exp-actions">
        <button type="button" className="btn" disabled={busy || !picked.length} onClick={go}>
          {busy ? 'Importing…' : `Import ${picked.length} expense${picked.length === 1 ? '' : 's'}${picked.length ? ` (${money(picked.reduce((s, x) => s + x.amount_cents, 0))})` : ''}`}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

const blank = (me, today) => ({ spent_on: today, vendor: '', amount: '', category: 'Software & hosting', paid_by: me || 'company', note: '' });

// The company's spending: what it all adds up to, where it went, who paid, and every receipt.
export default function ExpensesView({ me, today, say }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState(() => blank(me, today));
  const [file, setFile] = useState(null);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fileKey, setFileKey] = useState(0);
  const [importing, setImporting] = useState(false);
  const attachTo = useRef(null);
  const attachInput = useRef(null);

  const load = useCallback(async () => {
    try { setRows((await hqFetch('/api/hq/expenses')).expenses); setErr(''); }
    catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const reset = () => { setForm(blank(me, today)); setFile(null); setFileKey((k) => k + 1); setEditing(null); };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      let r;
      if (editing) {
        r = await hqFetch('/api/hq/expenses', { method: 'POST', body: JSON.stringify({ type: 'update', id: editing, actor: me, ...form }) });
      } else {
        const fd = new FormData();
        Object.entries({ ...form, actor: me }).forEach(([k, v]) => fd.append(k, v));
        if (file) fd.append('receipt', await shrink(file));
        const res = await fetch('/api/hq/expenses', { method: 'POST', body: fd, headers: headers(), cache: 'no-store' });
        r = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(r.error || `Couldn’t save (${res.status})`);
      }
      setRows(r.expenses);
      say(editing ? 'Expense updated.' : 'Expense added.');
      reset();
    } catch (e2) { say(e2.message); }
    finally { setBusy(false); }
  };

  const edit = (x) => {
    setEditing(x.id);
    setForm({ spent_on: x.spent_on, vendor: x.vendor, amount: (x.amount_cents / 100).toFixed(2), category: x.category, paid_by: x.paid_by || 'company', note: x.note || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const remove = async (x) => {
    if (!window.confirm(`Remove ${x.vendor}, ${money(x.amount_cents)} on ${fmtDay(x.spent_on, { month: 'short', day: 'numeric' })}?`)) return;
    try { setRows((await hqFetch('/api/hq/expenses', { method: 'POST', body: JSON.stringify({ type: 'remove', id: x.id, actor: me }) })).expenses); }
    catch (e) { say(e.message); }
  };
  // Receipts need the team code, so fetch the file and open it from memory. The tab opens first so a
  // phone's popup blocker lets it through; if it's blocked anyway, the file downloads instead.
  const openReceipt = async (x) => {
    const w = window.open('', '_blank');
    try {
      const res = await fetch(`/api/hq/expenses?receipt=${x.id}`, { headers: headers(), cache: 'no-store' });
      if (!res.ok) throw new Error('Couldn’t open that receipt.');
      const url = URL.createObjectURL(await res.blob());
      if (w) w.location.href = url;
      else Object.assign(document.createElement('a'), { href: url, download: x.receipt_name || 'receipt' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { w?.close(); say(e.message); }
  };
  // A receipt for an expense that came without one (an import, or one added before the receipt arrived).
  const attach = (x) => { attachTo.current = x; attachInput.current?.click(); };
  const attachChosen = async (e) => {
    const f = e.target.files?.[0];
    const x = attachTo.current;
    e.target.value = '';
    if (!f || !x) return;
    try {
      const fd = new FormData();
      fd.append('actor', me); fd.append('id', x.id); fd.append('receipt', await shrink(f));
      const res = await fetch('/api/hq/expenses', { method: 'POST', body: fd, headers: headers(), cache: 'no-store' });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(r.error || `Couldn’t save (${res.status})`);
      setRows(r.expenses);
      say(`Receipt added to ${x.vendor}.`);
    } catch (e2) { say(e2.message); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([csvOf(rows)], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `permitpath-expenses-${today}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const stats = useMemo(() => {
    if (!rows) return null;
    const month = today.slice(0, 7), year = today.slice(0, 4);
    const byCat = CATEGORIES.map((c) => ({ c, cents: sum(rows.filter((x) => x.category === c)) })).filter((x) => x.cents > 0).sort((a, b) => b.cents - a.cents);
    const byPayer = ['collin', 'makenzie', 'company'].map((p) => ({ p, cents: sum(rows.filter((x) => (x.paid_by || 'company') === p)) }));
    const months = [];
    for (const x of rows) {
      const ym = x.spent_on.slice(0, 7);
      if (months.at(-1)?.ym !== ym) months.push({ ym, rows: [] });
      months.at(-1).rows.push(x);
    }
    return {
      total: sum(rows), month: sum(rows.filter((x) => x.spent_on.startsWith(month))), year: sum(rows.filter((x) => x.spent_on.startsWith(year))),
      byCat, top: byCat[0]?.cents || 1, byPayer, months, receipts: rows.filter((x) => x.has_receipt).length,
    };
  }, [rows, today]);

  if (err && !rows) return <p className="hq-empty">Couldn’t load the expenses. {err}</p>;
  if (!rows) return <p className="hq-empty">Loading…</p>;

  return (
    <section className="expenses-view">
      <div className="hq-section-head">
        <h2 className="hq-h2">Expenses</h2>
        <div className="exp-head-actions">
          <button type="button" className="btn btn-quiet btn-small" onClick={() => setImporting(!importing)}>Import from Mercury</button>
          {rows.length > 0 && <button type="button" className="btn btn-quiet btn-small" onClick={download}>Download CSV</button>}
        </div>
      </div>
      <p className="hq-muted hq-lede">Everything PermitPath has paid for, with its receipt. Add one with a photo or PDF of the receipt, or import Mercury’s CSV and attach receipts after; the CSV download is for the accountant.</p>
      {importing && <ImportPanel me={me} rows={rows} say={say} onClose={() => setImporting(false)} onDone={(r) => { setRows(r); setImporting(false); }} />}
      <input ref={attachInput} type="file" accept="image/*,application/pdf" hidden onChange={attachChosen} />

      <div className="exp-stats">
        <div className="exp-stat"><span>Spent in total</span><b>{money(stats.total)}</b><small>{rows.length} expense{rows.length === 1 ? '' : 's'}, {stats.receipts} with a receipt</small></div>
        <div className="exp-stat"><span>This month</span><b>{money(stats.month)}</b><small>{monthName(today.slice(0, 7))}</small></div>
        <div className="exp-stat"><span>This year</span><b>{money(stats.year)}</b><small>{today.slice(0, 4)}</small></div>
        <div className="exp-stat"><span>Paid by</span>
          <ul className="exp-payers">{stats.byPayer.map(({ p, cents }) => (
            <li key={p}><span className={`tag ${p === 'company' ? '' : `owner-${p}`}`}>{PAYER_LABEL[p]}</span> <b>{money(cents)}</b></li>
          ))}</ul>
        </div>
      </div>

      {stats.byCat.length > 0 && (
        <div className="card-lite">
          <h3>Where it went</h3>
          <ul className="exp-cats">
            {stats.byCat.map(({ c, cents }) => (
              <li key={c} title={`${c}: ${money(cents)}, ${Math.round((cents / stats.total) * 100)}% of the total`}>
                <span className="exp-cat-name">{c}</span>
                <span className="exp-bar"><span style={{ width: `${Math.max(2, (cents / stats.top) * 100)}%` }} /></span>
                <span className="exp-cat-amt">{money(cents)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <form className="card-lite exp-form" onSubmit={submit}>
        <h3>{editing ? 'Edit expense' : 'Add an expense'}</h3>
        <div className="exp-fields">
          <label>Date<input type="date" value={form.spent_on} onChange={set('spent_on')} required /></label>
          <label>Paid to<input value={form.vendor} onChange={set('vendor')} placeholder="Vercel, Neon, county clerk…" maxLength={120} required /></label>
          <label>Amount ($)<input value={form.amount} onChange={set('amount')} inputMode="decimal" placeholder="24.99" required /></label>
          <label>Category<select value={form.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Paid by<select value={form.paid_by} onChange={set('paid_by')}>
            {Object.entries(PAYER_LABEL).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select></label>
          <label className="exp-note">Note<input value={form.note} onChange={set('note')} placeholder="What it was for (optional)" maxLength={500} /></label>
          {!editing && (
            <label className="exp-file">Receipt (photo or PDF)
              <input key={fileKey} type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
          )}
        </div>
        <div className="exp-actions">
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add expense'}</button>
          {editing && <button type="button" className="btn btn-quiet" onClick={reset}>Cancel</button>}
        </div>
      </form>

      {stats.months.length ? stats.months.map(({ ym, rows: mrows }) => (
        <div key={ym} className="card-lite exp-month">
          <h3><span>{monthName(ym)}</span><span>{money(sum(mrows))}</span></h3>
          <ul className="exp-list">
            {mrows.map((x) => (
              <li key={x.id} className="exp-row">
                <span className="exp-date">{fmtDay(x.spent_on, { month: 'short', day: 'numeric' })}</span>
                <span className="exp-what">
                  <b>{x.vendor}</b>
                  <span className="tags">
                    <span className="tag">{x.category}</span>
                    {x.paid_by && <span className={`tag ${x.paid_by === 'company' ? '' : `owner-${x.paid_by}`}`}>{PAYER_LABEL[x.paid_by]}</span>}
                    {x.has_receipt
                      ? <button type="button" className="tag tag-link" onClick={() => openReceipt(x)}>Receipt</button>
                      : x.source === 'gmail' && x.source_ref
                        ? <a className="tag tag-link" href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(x.source_ref)}`} target="_blank" rel="noreferrer">Receipt in Collin’s Gmail</a>
                        : null}
                    {!x.has_receipt && <button type="button" className="tag tag-link exp-add-receipt" onClick={() => attach(x)}>Add receipt</button>}
                    {(x.source === 'mercury' || x.source === 'bank') && <span className="tag">From {x.source === 'mercury' ? 'Mercury' : 'the bank'}</span>}
                  </span>
                  {x.note && <span className="exp-note-text">{x.note}</span>}
                </span>
                <span className={`exp-amt${x.amount_cents < 0 ? ' exp-refund' : ''}`}>{money(x.amount_cents)}</span>
                <span className="exp-row-actions">
                  <button type="button" className="linkish" onClick={() => edit(x)} aria-label={`Edit ${x.vendor}`}>Edit</button>
                  <button type="button" className="item-x" onClick={() => remove(x)} aria-label={`Remove ${x.vendor}, ${money(x.amount_cents)}`}>×</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )) : <p className="hq-empty">No expenses yet. Add the first one above.</p>}
      {rows.some((x) => x.created_by && x.created_by !== me) && <p className="hq-muted exp-foot">Added by {[...new Set(rows.map((x) => x.created_by).filter(Boolean))].map((p) => (p === 'claude' ? 'Claude (from Gmail)' : nameOf(p))).join(', ')}.</p>}
    </section>
  );
}
