'use client';
import { useState } from 'react';
import { TaskRow } from './TaskList';
import { fmtDay } from '@/lib/dates';
import { nameOf } from '@/lib/people';
import { rank, promised, promiseLabel, cityMoods } from '@/lib/hqRank';

const CITIES_SHOWN = 8;

export const isLate = (task, today) => Boolean(task.due) && task.due < today;

// HQ's pipeline tasks in a person's Today column. "Do today" is the day plan's short list: calls coming
// up, what we told a city we'd do, and what's overdue. Every other open task of theirs (and the ones done
// together) is grouped by city in collapsed rows: cities with a call coming up first, then the warmest and most urgent. Overdue tasks
// not in Do today skip the city rows: OverdueTasks lists them, open, under the checklist.
export default function DayTasks({ person, data, plan, day, dayErr, me, today, actions }) {
  const [allCities, setAllCities] = useState(false);
  const t = day?.day || today;
  const calls = day?.calls || {};
  const top = plan?.suggested || [];
  const topIds = new Set(top.map((x) => x.id));
  const byId = Object.fromEntries(data.tasks.map((x) => [x.id, x]));
  const moods = cityMoods(data.cities);
  const mine = person === me;
  const rowProps = {
    me, today, canFocus: mine,
    onToggle: actions.toggle, onFocus: actions.focus, onOpenCity: actions.openCity, onOpenPerson: actions.openPerson,
  };
  const personOf = (task) => (task.personId ? data.peopleById[task.personId] : null);

  const byCity = {};
  for (const task of data.tasks) {
    if (task.done || topIds.has(task.id) || isLate(task, today) || (task.owner !== person && task.owner !== 'both')) continue;
    (byCity[task.cityId || ''] ||= []).push(task);
  }
  const byRank = (a, b) => rank(b, t, calls, moods) - rank(a, t, calls, moods) || (a.due || '9').localeCompare(b.due || '9');
  const groups = Object.entries(byCity).map(([cityId, tasks]) => {
    tasks.sort(byRank);
    return {
      cityId, tasks, city: data.citiesById[cityId], call: calls[cityId], best: rank(tasks[0], t, calls, moods),
    };
  }).sort((a, b) => Number(!a.call) - Number(!b.call)
    || (a.call && b.call ? a.call.at.localeCompare(b.call.at) : 0)
    || b.best - a.best || b.tasks.length - a.tasks.length);
  const shown = allCities ? groups : groups.slice(0, CITIES_SHOWN);
  const label = day && !day.isToday ? `Do ${fmtDay(day.day, { weekday: 'long' })}` : 'Do today';

  return (
    <section className="hq-day" aria-label={`${nameOf(person)}’s pipeline tasks`}>
      <h4 className="focus-head">{label}{top.length > 0 && <span className="cl-count">{top.length}</span>}</h4>
      {dayErr ? <p className="empty">{dayErr}</p> : !plan ? <p className="empty">Loading…</p> : top.length ? (
        <>
          <ul className="items hq-tasks">
            {top.map((x) => {
              const task = byId[x.id] || x;
              return <TaskRow key={task.id} task={task} city={task.cityId ? data.citiesById[task.cityId] : null} person={personOf(task)}
                suggested={x.reason} {...rowProps} />;
            })}
          </ul>
          <p className="cl-hint">Calls coming up, what we told cities we’d do, and what’s overdue, five at most, warmer cities first. The rest are under their city, and anything overdue is at the bottom. A box’s color is whose task it is; the redder the left edge, the more urgent.</p>
        </>
      ) : <p className="empty">Nothing pressing from the pipeline.</p>}

      {groups.length > 0 && (
        <>
          <h4 className="cl-head">By city <span className="cl-count">{groups.length}</span></h4>
          <div className="city-groups">
            {shown.map((g) => (
              <details key={g.cityId} className="city-group">
                <summary>
                  <span className="cg-name">{g.city?.name || 'Other'}</span>
                  {g.call && <span className="tag tag-suggested">{g.call.label}</span>}
                  <span className="cl-count">{g.tasks.length}</span>
                </summary>
                <ul className="items hq-tasks">
                  {g.tasks.map((task) => (
                    <TaskRow key={task.id} task={task} city={null} person={personOf(task)}
                      suggested={promised(task) ? promiseLabel(task) : null} {...rowProps} />
                  ))}
                </ul>
                {g.city && <button type="button" className="linkish cg-open" onClick={() => actions.openCity(g.cityId)}>Open {g.city.name}</button>}
              </details>
            ))}
          </div>
          {groups.length > CITIES_SHOWN && (
            <button type="button" className="btn btn-quiet btn-block" onClick={() => setAllCities(!allCities)}>
              {allCities ? 'Show fewer cities' : `Show all ${groups.length} cities`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

// Every overdue task of this person's (and the ones done together) that isn't already in Do today, oldest
// first, in a section that starts open so nothing late is hidden. Goes under the checklist.
export function OverdueTasks({ person, data, plan, dayErr, me, today, actions }) {
  if (!plan && !dayErr) return null;
  const topIds = new Set((plan?.suggested || []).map((x) => x.id));
  const moods = cityMoods(data.cities);
  const late = data.tasks
    .filter((x) => !x.done && isLate(x, today) && !topIds.has(x.id) && (x.owner === person || x.owner === 'both'))
    .sort((a, b) => a.due.localeCompare(b.due) || rank(b, today, {}, moods) - rank(a, today, {}, moods));
  if (!late.length) return null;
  return (
    <details className="hq-overdue" open aria-label={`${nameOf(person)}’s overdue tasks`}>
      <summary>Overdue <span className="cl-count cl-count-late">{late.length}</span></summary>
      <p className="cl-hint">Past their due date, oldest first.</p>
      <ul className="items hq-tasks">
        {late.map((task) => (
          <TaskRow key={task.id} task={task} city={task.cityId ? data.citiesById[task.cityId] : null}
            person={task.personId ? data.peopleById[task.personId] : null}
            suggested={promised(task) ? promiseLabel(task) : null}
            me={me} today={today} canFocus={person === me}
            onToggle={actions.toggle} onFocus={actions.focus} onOpenCity={actions.openCity} onOpenPerson={actions.openPerson} />
        ))}
      </ul>
    </details>
  );
}
