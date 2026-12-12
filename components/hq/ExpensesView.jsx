'use client';
import { useCallback, useEffect, useState } from 'react';
import { hqFetch } from './useHQ';
import { fmtDay } from '@/lib/dates';
import { nameOf } from '@/lib/people';

const STATUS = [
  ['not_sent', 'Not sent in'],
  ['sent', 'Sent in, waiting'],
  ['reimbursed', 'Reimbursed'],
];
const label = (s) => STATUS.find(([id]) => id === s)?.[1] || s;
const money = (cents) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const who = (p, me) => (p === me ? 'you' : nameOf(p));

function Row({ x, me, act }) {
  return (
    <li className={`expense expense-${x.status}`}>
      <div className="expense-main">
        <span className="expense-vendor">{x.vendor}</span>
        {x.what && <span className="expense-what">{x.what}</span>}
        <span className="tags hq-tags">
          {x.paid_on && <span className="tag">Paid {fmtDay(x.paid_on, { month: 'short', day: 'numeric', year: 'numeric' })}</span>}
          {x.status_by && <span className="tag">{label(x.status)} · set by {who(x.status_by, me)}</span>}
          {x.note && <span className="tag">{x.note}</span>}
        </span>
      </div>
      <span className="expense-amount">{money(x.amount_cents)}</span>
      <select className={`expense-status status-${x.status}`} value={x.status} aria-label={`Status of ${x.vendor} ${money(x.amount_cents)}`}
        onChange={(e) => act({ type: 'status', id: x.id, status: e.target.value })}>
        {STATUS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
      <button type="button" className="item-x" onClick={() => act({ type: 'remove', id: x.id })}
        aria-label={`Remove ${x.vendor} ${money(x.amount_cents)}`}>×</button>
    </li>
  );
}

// What we've paid for PermitPath and whether each one has been sent in for reimbursement.
export default function ExpensesView({ me, say }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({ vendor: '', what: '', paidOn: '', amount: '', status: 'not_sent' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setRows((await hqFetch('/api/hq/expenses')).expenses); setErr(''); }
    catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (body) => {
    try {
      const r = await hqFetch('/api/hq/expenses', { method: 'POST', body: JSON.stringify({ actor: me, ...body }) });
      setRows(r.expenses);
      return true;
    } catch (e) { say(e.message); return false; }
  };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const add = async (e) => {
    e.preventDefault();
    if (!form.vendor.trim() || !form.amount.trim()) return;
    setBusy(true);
    if (await act({ type: 'add', ...form })) setForm({ vendor: '', what: '', paidOn: '', amount: '', status: form.status });
    setBusy(false);
  };

  const total = (s) => (rows || []).filter((x) => x.status === s).reduce((n, x) => n + x.amount_cents, 0);
  const count = (s) => (rows || []).filter((x) => x.status === s).length;

  return (
    <section className="expenses-view">
      <h2 className="hq-h2">Expenses</h2>
      <p className="hq-muted hq-lede">What we’ve paid for PermitPath and where each one is in reimbursement. Change the status when you send one in and again when the money arrives. Only you two can see this.</p>
      {rows && rows.length > 0 && (
        <div className="expense-totals">
          {STATUS.map(([id, text]) => (
            <div key={id} className={`expense-total status-${id}`}>
              <span className="expense-total-label">{text}</span>
              <span className="expense-total-amount">{money(total(id))}</span>
              <span className="hq-muted">{count(id)} {count(id) === 1 ? 'receipt' : 'receipts'}</span>
            </div>
          ))}
        </div>
      )}
      <div className="card-lite">
        <form className="expense-add" onSubmit={add}>
          <input value={form.vendor} onChange={set('vendor')} placeholder="Paid to (e.g. Vercel)" maxLength={80} aria-label="Paid to" />
          <input value={form.what} onChange={set('what')} placeholder="What for" maxLength={200} aria-label="What it was for (optional)" />
          <input type="date" value={form.paidOn} onChange={set('paidOn')} aria-label="Date paid" title="Date paid" />
          <input value={form.amount} onChange={set('amount')} placeholder="$0.00" inputMode="decimal" aria-label="Amount" className="expense-amount-in" />
          <select value={form.status} onChange={set('status')} aria-label="Status">
            {STATUS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
          </select>
          <button type="submit" className="btn btn-quiet" disabled={busy || !form.vendor.trim() || !form.amount.trim()}>Add</button>
        </form>
        {err ? <p className="hq-empty">{err}</p> : !rows ? <p className="hq-empty">Loading…</p> : rows.length ? (
          STATUS.filter(([id]) => count(id)).map(([id, text]) => (
            <div key={id} className="expense-group">
              <h3>{text}</h3>
              <ul className="expenses">
                {rows.filter((x) => x.status === id).map((x) => <Row key={x.id} x={x} me={me} act={act} />)}
              </ul>
            </div>
          ))
        ) : <p className="hq-empty">No expenses yet. Add the first one above.</p>}
      </div>
    </section>
  );
}
