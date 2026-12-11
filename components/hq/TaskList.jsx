'use client';
import { fmtDay } from '@/lib/dates';
import { nameOf } from '@/lib/people';

const OWNER = { collin: 'Collin', makenzie: 'Mak', both: 'Together' };
export const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`);

export function dueLabel(due, today) {
  if (!due) return null;
  if (due < today) return { text: `Overdue · ${fmtDay(due, { month: 'short', day: 'numeric' })}`, cls: 'due-late' };
  if (due === today) return { text: 'Today', cls: 'due-today' };
  return { text: fmtDay(due, { weekday: 'short', month: 'short', day: 'numeric' }), cls: '' };
}

// canFocus: false in someone else's Today column, where "+ Today" would put their task in your focus.
export function TaskRow({ task, me, today, city, person, onToggle, onFocus, onOpenCity, onOpenPerson, suggested, canFocus = true }) {
  const d = dueLabel(task.due, today);
  const mineToTick = Boolean(me);
  const focused = (task.focusedBy || []).includes(me);
  return (
    <li className={`item hq-task own-${task.owner}${task.done ? ' item-done' : ''} urg-${task.urgency}`}>
      <button type="button" role="checkbox" aria-checked={task.done} disabled={!mineToTick} className="check" onClick={() => onToggle(task)}>
        <span className="box" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg></span>
        <span className="item-text">{task.what}</span>
      </button>
      <span className="tags hq-tags">
        <span className={`tag owner-${task.owner}`}>{OWNER[task.owner] || task.owner}</span>
        {suggested && !task.done && <span className="tag tag-suggested">{suggested}</span>}
        {d && <span className={`tag ${d.cls}`}>{d.text}</span>}
        <span className="tag">{mins(task.minutes)}</span>
        {city && <button type="button" className="tag tag-link" onClick={() => onOpenCity(city.id)}>{city.name}</button>}
        {person && <button type="button" className="tag tag-link tag-person" onClick={() => onOpenPerson(person.id)}>{person.name}</button>}
        {task.source === 'prep' && <span className="tag tag-prep">Call prep</span>}
        {task.auto?.status === 'ready' && <span className="tag tag-auto" title={task.auto.note}>Ready for you: {task.auto.note}</span>}
        {task.auto?.status === 'started' && <span className="tag tag-auto-run" title={task.auto.note}>Claude is on it</span>}
        {task.done && task.doneBy && <span className="tag">Done by {nameOf(task.doneBy)}</span>}
        {(task.focusedBy || []).filter((p) => p !== me).map((p) => <span key={p} className="tag">In {nameOf(p)}’s focus</span>)}
      </span>
      {me && canFocus && !task.done && (
        focused
          ? <span className="hq-focused" title="In your Today's focus">In today</span>
          : <button type="button" className="btn btn-small hq-focus" onClick={() => onFocus(task)} title="Add to your Today's focus">+ Today</button>
      )}
    </li>
  );
}

export default function TaskList({ tasks, empty = 'Nothing open.', suggestedIds, suggestedLabel, ...rest }) {
  const { cities = {}, people = {} } = rest;
  if (!tasks.length) return <p className="hq-empty">{empty}</p>;
  return (
    <ul className="items hq-tasks">
      {tasks.map((t) => (
        <TaskRow key={t.id} task={t} city={t.cityId ? cities[t.cityId] : null} person={t.personId ? people[t.personId] : null}
          suggested={suggestedIds?.has(t.id) ? suggestedLabel : null} {...rest} />
      ))}
    </ul>
  );
}
