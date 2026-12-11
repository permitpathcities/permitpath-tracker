'use client';
import { useCallback, useEffect, useState } from 'react';
import { hqFetch } from './useHQ';
import { dueLabel } from './TaskList';
import { nameOf } from '@/lib/people';

const who = (p, me) => (p === me ? 'you' : p === 'claude' ? 'Claude' : nameOf(p));

function Row({ task, me, today, act }) {
  const d = dueLabel(task.due, today);
  const taken = task.taken_by;
  return (
    <li className={`item hq-task shared-task${task.done ? ' item-done' : ''}`}>
      <button type="button" role="checkbox" aria-checked={task.done} className="check"
        onClick={() => act({ type: 'toggle', id: task.id, done: !task.done })}>
        <span className="box" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg></span>
        <span className="item-text">{task.what}</span>
      </button>
      <span className="tags hq-tags">
        {task.done
          ? <span className="tag">Done by {who(task.done_by, me)}</span>
          : taken
            ? <span className={`tag owner-${taken}`}>{taken === me ? 'You’re on it' : `${nameOf(taken)}’s on it`}</span>
            : <span className="tag owner-both">Either of you</span>}
        {d && !task.done && <span className={`tag ${d.cls}`}>{d.text}</span>}
        {task.created_by && <span className="tag">Added by {who(task.created_by, me)}</span>}
      </span>
      {!task.done && (
        <button type="button" className="btn btn-small hq-focus" onClick={() => act({ type: 'take', id: task.id })}>
          {taken === me ? 'Let it go' : taken ? 'Take it over' : 'I’ll take it'}
        </button>
      )}
      <button type="button" className="item-x" onClick={() => act({ type: 'remove', id: task.id })} aria-label={`Remove “${task.what}”`}>×</button>
    </li>
  );
}

// Things either of you can do: social posts, paperwork, signing, errands. Not tied to a city.
export default function SharedView({ me, today, say }) {
  const [tasks, setTasks] = useState(null);
  const [err, setErr] = useState('');
  const [what, setWhat] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setTasks((await hqFetch('/api/hq/shared')).tasks); setErr(''); }
    catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (body) => {
    try {
      const r = await hqFetch('/api/hq/shared', { method: 'POST', body: JSON.stringify({ actor: me, ...body }) });
      setTasks(r.tasks);
      return true;
    } catch (e) { say(e.message); return false; }
  };
  const add = async (e) => {
    e.preventDefault();
    const w = what.trim();
    if (!w) return;
    setBusy(true);
    if (await act({ type: 'add', what: w, due })) { setWhat(''); setDue(''); }
    setBusy(false);
  };

  const open = (tasks || []).filter((t) => !t.done);
  const done = (tasks || []).filter((t) => t.done);
  const mineFirst = [...open].sort((a, b) => Number(b.taken_by === me) - Number(a.taken_by === me));

  return (
    <section className="shared-view">
      <h2 className="hq-h2">Shared tasks</h2>
      <p className="hq-muted hq-lede">Things either of you can do, like posting on social, signing paperwork or errands. Tap “I’ll take it” so you don’t both do it, and tick it off when it’s done.</p>
      <div className="card-lite">
        <form className="add shared-add" onSubmit={add}>
          <input value={what} onChange={(e) => setWhat(e.target.value)} placeholder="Add a shared task" maxLength={280} aria-label="New shared task" enterKeyHint="done" />
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date (optional)" title="Due date (optional)" />
          <button type="submit" className="btn btn-quiet" disabled={busy || !what.trim()}>Add</button>
        </form>
        {err ? <p className="hq-empty">{err}</p> : !tasks ? <p className="hq-empty">Loading…</p> : open.length ? (
          <ul className="items hq-tasks">
            {mineFirst.map((t) => <Row key={t.id} task={t} me={me} today={today} act={act} />)}
          </ul>
        ) : <p className="hq-empty">Nothing shared to do. Add the first one above.</p>}
        {done.length > 0 && (
          <details className="done-today">
            <summary>{done.length} done in the last two weeks</summary>
            <ul className="items hq-tasks">
              {done.map((t) => <Row key={t.id} task={t} me={me} today={today} act={act} />)}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
