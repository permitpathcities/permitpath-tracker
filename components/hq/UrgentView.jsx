'use client';
import { useState } from 'react';
import { TaskRow } from './TaskList';
import { fmtDay } from '@/lib/dates';
import { promised, promiseLabel, callLabel, URGENT_CALL_DAYS } from '@/lib/hqRank';

// The call's day is said from the real today ("Call Tue" on a Saturday), not from the day being
// planned, which after 5pm or on a weekend is the next workday.
// "8:00am MT" from a CRM meeting time like 2026-12-15T08:00 (Mountain time); nothing for a date alone.
function clockOf(at) {
  const s = String(at || '');
  if (s.length < 16) return '';
  const h = +s.slice(11, 13);
  return ` · ${h % 12 || 12}:${s.slice(14, 16)}${h < 12 ? 'am' : 'pm'} MT`;
}

// What has to happen first, for both of us: getting ready for the calls in the next few days, then what
// we promised people. Built by urgentList() in lib/hqRank from the day plan's upcoming calls.
export default function UrgentView({ data, urgent, day, dayErr, me, today, actions }) {
  const [who, setWho] = useState('all');
  if (dayErr) return <p className="hq-empty">Couldn’t work out the calls coming up. {dayErr}</p>;
  if (!urgent) return <p className="hq-empty">Loading…</p>;
  const pick = (tasks) => (who === 'all' ? tasks : tasks.filter((x) => x.owner === who || x.owner === 'both'));
  const row = (task, showCity) => (
    <TaskRow key={task.id} task={task} me={me} today={today}
      city={showCity && task.cityId ? data.citiesById[task.cityId] : null}
      person={task.personId ? data.peopleById[task.personId] : null}
      suggested={promised(task) ? promiseLabel(task) : null}
      onToggle={actions.toggle} onFocus={actions.focus} onOpenCity={actions.openCity} onOpenPerson={actions.openPerson} />
  );
  const promises = pick(urgent.promises);
  const from = day && !day.isToday ? ` from ${fmtDay(day.day, { weekday: 'long' })}` : '';

  return (
    <section className="urgent-view">
      <div className="hq-section-head">
        <h2 className="hq-h2">Urgent</h2>
        <div className="seg" role="group" aria-label="Whose tasks">
          {[['all', 'Everyone'], ['collin', 'Collin'], ['makenzie', 'Mak']].map(([id, label]) => (
            <button key={id} type="button" className={who === id ? 'on' : ''} aria-pressed={who === id} onClick={() => setWho(id)}>{label}</button>
          ))}
        </div>
      </div>
      <p className="hq-muted hq-lede">What has to happen first: getting ready for the calls in the next {URGENT_CALL_DAYS} days{from}, and what we promised people. A box’s color is whose task it is; the redder the left edge, the more urgent. Anything else overdue is under Overdue on the Today tab.</p>

      <h3 className="urgent-head">Before the next calls</h3>
      {urgent.calls.length ? (
        <div className="urgent-calls">
          {urgent.calls.map((g) => {
            const city = data.citiesById[g.cityId];
            const tasks = pick(g.tasks);
            return (
              <div key={g.cityId} className="card-lite urgent-call">
                <div className="urgent-call-head">
                  <span className="urgent-city">{city?.name || 'A city'}</span>
                  <span className="tag tag-suggested">{callLabel(g.call.day, today)}{clockOf(g.call.at)}</span>
                  {city && <button type="button" className="linkish" onClick={() => actions.openCity(g.cityId)}>Open {city.name}</button>}
                </div>
                {tasks.length
                  ? <ul className="items hq-tasks">{tasks.map((task) => row(task, false))}</ul>
                  : <p className="hq-muted">Nothing open before this call{who === 'all' ? '' : ' for them'}.</p>}
              </div>
            );
          })}
        </div>
      ) : <p className="hq-empty">No calls in the next {URGENT_CALL_DAYS} days.</p>}

      <h3 className="urgent-head">Promised</h3>
      {promises.length ? (
        <div className="card-lite"><ul className="items hq-tasks">{promises.map((task) => row(task, true))}</ul></div>
      ) : <p className="hq-empty">No promises coming due.</p>}
    </section>
  );
}
