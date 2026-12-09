'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Figure, moodWord } from './Art';
import TaskList from './TaskList';
import { fmtDay, daysBetween } from '@/lib/dates';

const CHANNEL = { call: 'call', email: 'email', text: 'text', other: 'note', none: '' };

function PersonCard({ p, data, me, today, actions, open, onOpen }) {
  const city = p.cityId ? data.citiesById[p.cityId] : null;
  const tasks = data.tasks.filter((t) => !t.done && (t.personId === p.id || (city && t.cityId === city.id && (t.person || '').toLowerCase() === p.name.toLowerCase())));
  const ago = p.lastContact ? daysBetween(p.lastContact, today) : null;
  const ref = useRef(null);
  useEffect(() => { if (open) ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [open]);
  return (
    <li ref={ref} className={`person${open ? ' person-open' : ''}${p.champion ? ' person-champ' : ''}`}>
      <button type="button" className="person-top" onClick={() => onOpen(open ? null : p.id)} aria-expanded={open}>
        <Figure seed={p.id} warmth={p.warmth} size={64} label={`${p.name}: ${moodWord(p.warmth)}`} />
        <span className="person-id">
          <span className="person-name">{p.name}{p.champion && <span className="champ-star" title="Champion"> ★</span>}</span>
          <span className="person-role">{[p.role, p.org].filter(Boolean).join(', ')}</span>
          <span className={`person-warm ${p.warmth === null || p.warmth === undefined || p.warmth < 0 ? 'wnone' : `w${Math.min(4, Math.floor(p.warmth / 20))}`}`}>{moodWord(p.warmth)}</span>
          {p.lastContact && <span className={`person-when${ago > 21 ? ' stale' : ''}`}>Last {CHANNEL[p.lastChannel] || 'contact'} {fmtDay(p.lastContact, { month: 'short', day: 'numeric' })}{ago !== null ? ` (${ago === 0 ? 'today' : `${ago}d ago`})` : ''}</span>}
        </span>
        {tasks.length > 0 && <span className="person-count" title="Open tasks">{tasks.length}</span>}
      </button>
      {p.lastSaid && <p className="person-said"><span>Last thing said</span>{p.lastSaid}</p>}
      {open && (
        <div className="person-more">
          {p.about && <p className="hq-muted">{p.about}</p>}
          {city && <button type="button" className="tag tag-link" onClick={() => actions.openCity(city.id)}>{city.name}{city.state ? `, ${city.state}` : ''}</button>}
          <TaskList tasks={tasks} me={me} today={today} cities={data.citiesById} people={data.peopleById} empty={`No open tasks about ${p.name}.`}
            onToggle={actions.toggle} onFocus={actions.focus} onOpenCity={actions.openCity} onOpenPerson={actions.openPerson} />
        </div>
      )}
    </li>
  );
}

export default function ChampionsView({ data, me, today, focusId, actions }) {
  const [openId, setOpenId] = useState(focusId || null);
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');
  useEffect(() => { if (focusId) { setOpenId(focusId); const p = data.peopleById[focusId]; if (p && !p.champion) setAll(true); } }, [focusId]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = useMemo(() => {
    const w = q.trim().toLowerCase();
    const closed = new Set(data.cities.filter((c) => c.closed).map((c) => c.id));
    return data.people
      .filter((p) => all || p.champion || p.id === openId)
      .filter((p) => all || !closed.has(p.cityId) || p.id === openId)
      .filter((p) => !w || `${p.name} ${p.role} ${p.org} ${data.citiesById[p.cityId]?.name || ''}`.toLowerCase().includes(w))
      .sort((a, b) => Number(b.champion) - Number(a.champion) || (b.lastContact || '').localeCompare(a.lastContact || ''));
  }, [data, all, q, openId]);
  return (
    <section className="champions">
      <div className="cities-bar">
        <input type="search" className="input city-search" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
        <div className="seg" role="group" aria-label="Who to show">
          <button type="button" className={!all ? 'on' : ''} aria-pressed={!all} onClick={() => setAll(false)}>Champions</button>
          <button type="button" className={all ? 'on' : ''} aria-pressed={all} onClick={() => setAll(true)}>Everyone ({data.people.length})</button>
        </div>
      </div>
      <p className="hq-muted hq-lede">People to call often. Faces show how warm the last call or email was; the date turns red after three weeks of quiet.</p>
      <ul className="people">
        {people.map((p) => <PersonCard key={p.id} p={p} data={data} me={me} today={today} actions={actions} open={openId === p.id} onOpen={setOpenId} />)}
      </ul>
      {!people.length && <p className="hq-empty">Nobody matches.</p>}
    </section>
  );
}
