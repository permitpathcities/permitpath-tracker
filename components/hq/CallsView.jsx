'use client';
import { useEffect, useMemo, useState } from 'react';
import Sheet from '../Sheet';
import Markdown from './Markdown';
import TaskList, { TaskRow, mins } from './TaskList';
import { hqFetch } from './useHQ';
import { fmtDay } from '@/lib/dates';
import { PERSON_IDS, nameOf } from '@/lib/people';

const clock = (ms) => new Date(ms).toLocaleTimeString('en-US', { timeZone: 'America/Denver', hour: 'numeric', minute: '2-digit' });

function DayPlan({ person, data, me, today, actions, version }) {
  const [plan, setPlan] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    hqFetch(`/api/hq/day?person=${person}`).then((p) => { if (live) { setPlan(p); setErr(''); } }).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [person, version]);
  if (err) return <div className="day card-lite"><h3>{nameOf(person)}</h3><p className="hq-muted">{err}</p></div>;
  if (!plan) return <div className="day card-lite"><h3>{nameOf(person)}</h3><p className="hq-muted">Planning…</p></div>;
  const tasksById = Object.fromEntries(data.tasks.map((t) => [t.id, t]));
  const rows = [
    ...plan.events.map((e) => ({ kind: 'event', start: e.start, e })),
    ...plan.plan.map((p) => ({ kind: 'task', start: p.start ?? Infinity, p })),
  ].sort((a, b) => a.start - b.start);
  const total = plan.callMinutes + plan.taskMinutes;
  const pct = Math.min(100, Math.round((total / plan.budget) * 100));
  return (
    <div className="day card-lite">
      <div className="day-head">
        <h3>{nameOf(person)}{!plan.isToday && <span className="day-when"> · {fmtDay(plan.day, { weekday: 'long' })}</span>}</h3>
        <span className="hq-muted">{mins(plan.callMinutes)} calls + {mins(plan.taskMinutes)} tasks of {mins(plan.budget)}</span>
      </div>
      <div className="day-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (plan.callMinutes / plan.budget) * 100)}%` }} className="day-bar-calls" /><span style={{ width: `${Math.max(0, pct - (plan.callMinutes / plan.budget) * 100)}%` }} className="day-bar-tasks" /></div>
      {plan.calendar !== 'connected' && <p className="hq-muted day-note">Google Calendar isn’t connected for {nameOf(person)} (Settings → Google Calendar), so only CRM calls are counted.</p>}
      <ul className="items hq-tasks day-list">
        {rows.map((r, i) => r.kind === 'event' ? (
          <li key={`e${i}`} className={`day-event${r.e.meeting ? ' day-call' : ''}`}>
            <span className="slot-time">{clock(r.e.start)}–{clock(r.e.end)}</span>
            {r.e.cityId ? <button type="button" className="linkish" onClick={() => actions.openCity(r.e.cityId)}>{r.e.title}</button> : <span>{r.e.title}</span>}
          </li>
        ) : (() => {
          const t = tasksById[r.p.task.id] || r.p.task;
          return (
            <TaskRow key={t.id} task={t} me={me} today={today} slot={r.p.start ? clock(r.p.start) : 'When you can'}
              city={t.cityId ? data.citiesById[t.cityId] : null} person={t.personId ? data.peopleById[t.personId] : null}
              onToggle={actions.toggle} onFocus={actions.focus} onOpenCity={actions.openCity} onOpenPerson={actions.openPerson} />
          );
        })())}
      </ul>
      {!plan.plan.length && <p className="hq-empty">No open tasks for {nameOf(person)}.</p>}
      {plan.more > 0 && <p className="hq-muted">{plan.more} more open task{plan.more === 1 ? '' : 's'} in the list below.</p>}
    </div>
  );
}

export function CallSheet({ id, data, onClose, actions }) {
  const [doc, setDoc] = useState(null);
  const [transcript, setTranscript] = useState(null);
  const [err, setErr] = useState('');
  const meta = data.calls.find((c) => c.id === id);
  useEffect(() => { hqFetch(`/api/hq/call?id=${encodeURIComponent(id)}`).then(setDoc).catch((e) => setErr(e.message)); }, [id]);
  const city = meta?.cityId ? data.citiesById[meta.cityId] : null;
  return (
    <Sheet title={meta?.title || 'Call notes'} onClose={onClose} wide>
      <div className="call-meta">
        <span>{meta ? fmtDay(meta.date, { weekday: 'long', month: 'long', day: 'numeric' }) : ''}</span>
        {city && <button type="button" className="tag tag-link" onClick={() => { onClose(); actions.openCity(city.id); }}>{city.name}</button>}
        {(meta?.other?.people || []).map((pid) => data.peopleById[pid] && (
          <button key={pid} type="button" className="tag tag-link tag-person" onClick={() => { onClose(); actions.openPerson(pid); }}>{data.peopleById[pid].name}</button>
        ))}
      </div>
      {err && <p className="hq-muted">{err}</p>}
      {!doc && !err && <p className="hq-muted">Loading the notes…</p>}
      {doc && <Markdown text={doc.md.replace(/^# .*\n/, '')} className="call-md" />}
      {doc?.hasTranscript && !transcript && (
        <button type="button" className="btn btn-quiet" onClick={() => hqFetch(`/api/hq/call?id=${encodeURIComponent(id)}&transcript=1`).then((d) => setTranscript(d.transcript || ''))}>Show the transcript</button>
      )}
      {transcript !== null && <><h3>Transcript</h3><Markdown text={transcript} className="call-md transcript" /></>}
    </Sheet>
  );
}

export default function CallsView({ data, me, today, actions, onOpenCall }) {
  const [who, setWho] = useState(me || 'all');
  const [q, setQ] = useState('');
  const [showDone, setShowDone] = useState(false);
  const version = data.tasks.filter((t) => t.done).length + ':' + (data.syncedAt || '');
  const open = data.tasks.filter((t) => !t.done && (who === 'all' || t.owner === who || t.owner === 'both'));
  const done = data.tasks.filter((t) => t.done && t.doneDate && t.doneDate >= today);
  const calls = useMemo(() => {
    const w = q.trim().toLowerCase();
    return data.calls.filter((c) => !w || `${c.title} ${c.attendees} ${data.citiesById[c.cityId]?.name || ''} ${c.other?.headline || ''}`.toLowerCase().includes(w));
  }, [data, q]);

  return (
    <section className="calls-view">
      <h2 className="hq-h2">Today’s five hours</h2>
      <p className="hq-muted hq-lede">Calls on your calendar count toward the five hours. A prep block is added before each booked call, and the most urgent tasks fill the free time that’s left. After 5pm it plans the next workday.</p>
      <div className="days">
        {(me ? [me, ...PERSON_IDS.filter((p) => p !== me)] : PERSON_IDS).map((p) => (
          <DayPlan key={p} person={p} data={data} me={me} today={today} actions={actions} version={version} />
        ))}
      </div>

      <div className="hq-section-head">
        <h2 className="hq-h2">All open tasks, most urgent first</h2>
        <div className="seg" role="group" aria-label="Whose tasks">
          {[['all', 'Everyone'], ['collin', 'Collin'], ['makenzie', 'Mak']].map(([id, label]) => (
            <button key={id} type="button" className={who === id ? 'on' : ''} aria-pressed={who === id} onClick={() => setWho(id)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="card-lite">
        <TaskList tasks={open} me={me} today={today} cities={data.citiesById} people={data.peopleById}
          onToggle={actions.toggle} onFocus={actions.focus} onOpenCity={actions.openCity} onOpenPerson={actions.openPerson} />
        {done.length > 0 && (
          <details className="done-today" open={showDone} onToggle={(e) => setShowDone(e.currentTarget.open)}>
            <summary>{done.length} done today</summary>
            <TaskList tasks={done} me={me} today={today} cities={data.citiesById} people={data.peopleById}
              onToggle={actions.toggle} onFocus={actions.focus} onOpenCity={actions.openCity} onOpenPerson={actions.openPerson} />
          </details>
        )}
      </div>

      <div className="hq-section-head">
        <h2 className="hq-h2">Call notes</h2>
        <input type="search" className="input call-search" placeholder="Search calls" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search call notes" />
      </div>
      <ul className="call-list">
        {calls.map((c) => {
          const city = c.cityId ? data.citiesById[c.cityId] : null;
          const cc = city?.calls?.find((x) => x.id === c.id);
          const mood = cc?.mood ?? c.other?.mood ?? null;
          return (
            <li key={c.id}>
              <button type="button" className="call-row" onClick={() => onOpenCall(c.id)}>
                <span className="call-date">{fmtDay(c.date, { month: 'short', day: 'numeric' })}</span>
                <span className="call-main">
                  <span className="call-title">{city ? `${city.name}${city.state ? `, ${city.state}` : ''}` : c.other?.headline || c.title}</span>
                  <span className="call-line">{cc?.oneLine || c.other?.summary || c.attendees}</span>
                </span>
                {mood !== null && mood >= 0 && <span className={`mood-dot m${Math.min(4, Math.floor(mood / 20))}`} title={`Mood ${mood}`} />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
