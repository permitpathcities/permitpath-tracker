'use client';
import { useEffect, useMemo, useState } from 'react';
import Sheet from '../Sheet';
import Markdown from './Markdown';
import TaskList, { TaskRow, mins } from './TaskList';
import { hqFetch, useDayPlan } from './useHQ';
import { fmtDay } from '@/lib/dates';
import { PERSON_IDS, nameOf, partnerOf } from '@/lib/people';
import { rank, cityMoods } from '@/lib/hqRank';

const clock = (ms) => new Date(ms).toLocaleTimeString('en-US', { timeZone: 'America/Denver', hour: 'numeric', minute: '2-digit' });

// One person's suggestions: their calls (real appointments, so they keep their times) and a short
// list of tasks with no times. A suggestion, never a schedule.
function DayPlan({ person, plan, err, data, me, today, actions }) {
  if (err) return <div className="day card-lite"><h3>{nameOf(person)}</h3><p className="hq-muted">{err}</p></div>;
  if (!plan) return <div className="day card-lite"><h3>{nameOf(person)}</h3><p className="hq-muted">Loading…</p></div>;
  const tasksById = Object.fromEntries(data.tasks.map((t) => [t.id, t]));
  const n = plan.suggested.length;
  const calls = plan.calls.length;
  return (
    <div className="day card-lite">
      <div className="day-head">
        <h3>{nameOf(person)}</h3>
        <span className="hq-muted">{calls ? `${calls} call${calls === 1 ? '' : 's'} · ` : ''}{n ? `${n} suggested, about ${mins(plan.taskMinutes)}` : 'nothing suggested'}</span>
      </div>
      {plan.calendar !== 'connected' && <p className="hq-muted day-note">Google Calendar isn’t connected for {nameOf(person)} (Settings → Google Calendar), so only calls booked in the CRM are counted.</p>}
      {calls > 0 && (
        <ul className="items hq-tasks day-list">
          {plan.calls.map((e, i) => (
            <li key={`c${i}`} className="day-event day-call">
              <span className="slot-time">{clock(e.start)}–{clock(e.end)}</span>
              {e.cityId ? <button type="button" className="linkish" onClick={() => actions.openCity(e.cityId)}>{e.title}</button> : <span>{e.title}</span>}
            </li>
          ))}
        </ul>
      )}
      {n > 0 && (
        <ul className="items hq-tasks day-list">
          {plan.suggested.map((x) => {
            const t = tasksById[x.id] || x;
            return (
              <TaskRow key={t.id} task={t} me={me} today={today}
                city={t.cityId ? data.citiesById[t.cityId] : null} person={t.personId ? data.peopleById[t.personId] : null}
                onToggle={actions.toggle} onFocus={actions.focus} onOpenCity={actions.openCity} onOpenPerson={actions.openPerson}
                suggested={x.reason} />
            );
          })}
        </ul>
      )}
      {plan.more > 0 && <p className="hq-muted">{plan.more} more open in the lists below.</p>}
    </div>
  );
}

// Work Collin and Mak do together. The most urgent are also in both people's suggestions.
function Together({ suggested, label, data, me, today, actions, byRank }) {
  const open = data.tasks.filter((t) => !t.done && t.owner === 'both')
    .sort((a, b) => Number(suggested.has(b.id)) - Number(suggested.has(a.id)) || byRank(a, b));
  return (
    <>
      <div className="hq-section-head"><h2 className="hq-h2">Together</h2></div>
      <p className="hq-muted hq-lede">Things you and {me ? nameOf(partnerOf(me)) : 'your partner'} do together: calls you both join, prep before them, and decisions you make together. The most urgent are also in both of your suggestions.</p>
      <div className="card-lite together">
        <TaskList tasks={open} empty="Nothing to do together right now." me={me} today={today} cities={data.citiesById} people={data.peopleById}
          suggestedIds={suggested} suggestedLabel={label}
          onToggle={actions.toggle} onFocus={actions.focus} onOpenCity={actions.openCity} onOpenPerson={actions.openPerson} />
      </div>
    </>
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
  const { day, error: dayErr } = useDayPlan(data);
  const suggested = useMemo(() => new Set(day?.suggested || []), [day]);
  const label = day && !day.isToday ? `Suggested for ${fmtDay(day.day, { weekday: 'long' })}` : 'Suggested for today';
  // Most urgent first, warmer cities ahead (see rank in lib/hqRank).
  const byRank = useMemo(() => {
    const moods = cityMoods(data.cities);
    const calls = day?.calls || {};
    return (a, b) => rank(b, today, calls, moods) - rank(a, today, calls, moods) || (a.due || '9').localeCompare(b.due || '9');
  }, [data, day, today]);
  // Together tasks have their own section above, so each person's list holds only their own.
  const open = data.tasks.filter((t) => !t.done && t.owner !== 'both' && (who === 'all' || t.owner === who)).sort(byRank);
  const done = data.tasks.filter((t) => t.done && t.doneDate && t.doneDate >= today);
  const calls = useMemo(() => {
    const w = q.trim().toLowerCase();
    return data.calls.filter((c) => !w || `${c.title} ${c.attendees} ${data.citiesById[c.cityId]?.name || ''} ${c.other?.headline || ''}`.toLowerCase().includes(w));
  }, [data, q]);

  return (
    <section className="calls-view">
      <h2 className="hq-h2">{label}</h2>
      <p className="hq-muted hq-lede">A short list for each of you, not a schedule: the most urgent things that fit around the day’s calls, five at most. Work for a city with a call this week comes first, then the warmest cities, and urgent tasks you didn’t get to carry over to the next day. Pick what you want and do it whenever you like. After 5pm it suggests for the next workday.</p>
      <div className="days">
        {(me ? [me, ...PERSON_IDS.filter((p) => p !== me)] : PERSON_IDS).map((p) => (
          <DayPlan key={p} person={p} plan={day?.plans?.[p]} err={dayErr} data={data} me={me} today={today} actions={actions} />
        ))}
      </div>

      <Together suggested={suggested} label={label} data={data} me={me} today={today} actions={actions} byRank={byRank} />

      <div className="hq-section-head">
        <h2 className="hq-h2">Each person’s tasks, most urgent first, warmer cities ahead</h2>
        <div className="seg" role="group" aria-label="Whose tasks">
          {[['all', 'Everyone'], ['collin', 'Collin'], ['makenzie', 'Mak']].map(([id, label]) => (
            <button key={id} type="button" className={who === id ? 'on' : ''} aria-pressed={who === id} onClick={() => setWho(id)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="card-lite">
        <TaskList tasks={open} me={me} today={today} cities={data.citiesById} people={data.peopleById}
          suggestedIds={suggested} suggestedLabel={label}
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
