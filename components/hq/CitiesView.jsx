'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CityArt, MoodMeter } from './Art';
import TaskList from './TaskList';
import { fmtDay } from '@/lib/dates';

export const REL_LABEL = {
  planned: 'Call booked or email planned', talking: 'Talking by email', one_call: 'Had a first call', two_calls_plus: 'Had 2+ calls',
  offer: 'Pilot offered', verbal_yes: 'Said yes', contract_sent: 'Contract sent', signed: 'Signed', paused: 'On hold', lost: 'Closed',
};
const MONEY = { none: '', offered: 'Offered', quoted: 'Quoted', agreed: 'Agreed', invoiced: 'Invoiced', paid: 'Paid' };

function fmtAt(at) {
  const s = String(at || '');
  if (!s) return '';
  const d = fmtDay(s.slice(0, 10), { weekday: 'short', month: 'short', day: 'numeric' });
  if (s.length < 16) return d;
  const [h, m] = s.slice(11, 16).split(':').map(Number);
  return `${d}, ${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'} MT`;
}

function Usage({ u }) {
  if (!u) return <p className="hq-muted">No visits recorded (not on the site, or no insights yet).</p>;
  const delta = u.weekAgo !== null && u.weekAgo !== undefined ? u.people - u.weekAgo : null;
  return (
    <div className="usage">
      <div><b>{u.people}</b><span>people used it</span></div>
      <div><b>{u.roadmaps}</b><span>roadmaps made</span></div>
      <div><b>{u.addresses}</b><span>addresses checked</span></div>
      {delta !== null && <p className="hq-muted">{delta > 0 ? `+${delta} people in the last week` : 'No new people in the last week'} · as of {fmtDay(u.asOf, { month: 'short', day: 'numeric' })}</p>}
    </div>
  );
}

function CityDetail({ city, data, me, today, actions, onOpenCall }) {
  const [allPeople, setAllPeople] = useState(false);
  const everyone = (city.people || []).map((id) => data.peopleById[id]).filter(Boolean)
    .sort((a, b) => Number(b.id === city.championId || b.champion) - Number(a.id === city.championId || a.champion) || (b.lastContact || '').localeCompare(a.lastContact || ''));
  const people = allPeople ? everyone : everyone.slice(0, 6);
  const tasks = data.tasks.filter((t) => t.cityId === city.id && !t.done);
  const warn = (city.alerts || []).filter((a) => a.level === 'warn');
  const info = (city.alerts || []).filter((a) => a.level !== 'warn');
  return (
    <div className="city-detail">
      <div className="city-head">
        <div>
          <p className="city-rank">#{city.rank} of {data.cities.length}</p>
          <h2>{city.name}{city.state ? <span>, {city.state}</span> : null}</h2>
        </div>
        <div className="city-chips">
          <span className={`chip rel-${city.relationship}`}>{REL_LABEL[city.relationship] || city.relationship}</span>
          <span className={`chip build-${city.build?.state}`}>{city.build?.label}</span>
          {city.meetings?.[0] && <span className="chip chip-call">Next call {fmtAt(city.meetings[0].at)}</span>}
        </div>
      </div>

      <div className="city-grid">
        <section className="card-lite city-step">
          <h3>Where they are</h3>
          <p>{city.step || <span className="hq-muted">No brief yet.</span>}</p>
          <h3>Next step</h3>
          <p>{city.nextStep || <span className="hq-muted">None planned.</span>}{city.nextAt ? <span className="hq-muted"> · {fmtAt(city.nextAt)}</span> : null}</p>
          {city.waiting && <p className="hq-muted">Waiting on {city.waiting === 'us' ? 'us' : 'them'}.</p>}
        </section>

        <section className="card-lite">
          <h3>Who we talked to</h3>
          {people.length ? (
            <ul className="people-mini">
              {people.map((p) => (
                <li key={p.id}>
                  <button type="button" className="linkish" onClick={() => actions.openPerson(p.id)}>
                    {p.name}{p.id === city.championId || p.champion ? <span className="champ-star" title="Champion"> ★ champion</span> : null}
                  </button>
                  <span className="hq-muted">{[p.role, p.org].filter(Boolean).join(', ')}</span>
                </li>
              ))}
            </ul>
          ) : <p className="hq-muted">Nobody yet.</p>}
          {everyone.length > 6 && <button type="button" className="linkish more-people" onClick={() => setAllPeople(!allPeople)}>{allPeople ? 'Show fewer' : `Show all ${everyone.length}`}</button>}
        </section>

        <section className="card-lite">
          <MoodMeter value={city.mood} why={city.moodWhy}
            none={city.calls?.length ? 'Not read yet' : 'No call yet'}
            noneWhy={city.calls?.length ? `Claude hasn’t read ${city.name}’s call notes yet, so there’s no mood or “liked / wanted” for it.` : ''} />
        </section>

        <section className="card-lite">
          <h3>Money</h3>
          {city.money?.label ? <p><span className={`chip money-${city.money.status}`}>{MONEY[city.money.status] || city.money.status}</span> {city.money.label}</p> : <p className="hq-muted">Nothing offered yet.</p>}
          <h3>Usage on the site</h3>
          <Usage u={city.usage} />
        </section>

        <section className="card-lite liked">
          <h3>What they liked</h3>
          {city.liked?.length ? <ul>{city.liked.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="hq-muted">Nothing noted.</p>}
        </section>
        <section className="card-lite wanted">
          <h3>What they wanted</h3>
          {city.wanted?.length ? <ul>{city.wanted.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="hq-muted">Nothing noted.</p>}
        </section>

        <section className={`card-lite live-status${warn.length ? ' live-warn' : ''}`}>
          <h3>{warn.length ? <span className="mini-warn" aria-hidden="true">!</span> : null}Live on the site</h3>
          <p>{city.build?.label}{city.link ? <> · <a href={city.link} target="_blank" rel="noopener">Open {city.name}</a></> : null}</p>
          {warn.map((a, i) => <p key={i} className="alert-warn">{a.text}</p>)}
          {info.map((a, i) => <p key={`i${i}`} className="hq-muted">{a.text}</p>)}
          {!city.alerts?.length && <p className="hq-muted">No agenda items or stale data flagged.</p>}
        </section>

        <section className="card-lite">
          <h3>Calls</h3>
          {city.calls?.length ? (
            <ul className="call-mini">
              {[...city.calls].reverse().map((c) => (
                <li key={c.id}>
                  <button type="button" className="linkish" onClick={() => onOpenCall(c.id)}>{fmtDay(c.date, { month: 'short', day: 'numeric' })}: {c.oneLine || c.title}</button>
                </li>
              ))}
            </ul>
          ) : <p className="hq-muted">No call notes.</p>}
        </section>
      </div>

      <section className="card-lite city-tasks">
        <h3>Open tasks for {city.name}</h3>
        <TaskList tasks={tasks} me={me} today={today} cities={data.citiesById} people={data.peopleById} empty="No open tasks."
          onToggle={actions.toggle} onFocus={actions.focus} onOpenCity={actions.openCity} onOpenPerson={actions.openPerson} />
      </section>
    </div>
  );
}

export default function CitiesView({ data, me, today, focusId, actions, onOpenCall }) {
  const [q, setQ] = useState('');
  const [showClosed, setShowClosed] = useState(false);
  const [idx, setIdx] = useState(0);
  const strip = useRef(null);
  const list = useMemo(() => {
    const words = q.trim().toLowerCase();
    return data.cities.filter((c) => (showClosed || !c.closed || c.id === focusId)
      && (!words || `${c.name} ${c.state} ${c.champion} ${(c.people || []).map((id) => data.peopleById[id]?.name).join(' ')}`.toLowerCase().includes(words)));
  }, [data, q, showClosed, focusId]);

  const go = (i, smooth = true) => {
    const n = Math.max(0, Math.min(list.length - 1, i));
    setIdx(n);
    const el = strip.current;
    if (el) el.scrollTo({ left: n * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
  };
  useEffect(() => {
    if (!focusId) return;
    const i = list.findIndex((c) => c.id === focusId);
    if (i >= 0) requestAnimationFrame(() => go(i, false));
  }, [focusId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (idx >= list.length) go(0, false); }, [list.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const el = strip.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== idx) setIdx(i);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
  };
  const city = list[idx];
  const closedCount = data.cities.filter((c) => c.closed).length;

  return (
    <section className="cities" aria-label="Cities">
      <div className="cities-bar">
        <input type="search" className="input city-search" placeholder={`Search ${data.cities.length} cities or people`} value={q}
          onChange={(e) => { setQ(e.target.value); go(0, false); }} aria-label="Search cities" />
        <label className="show-closed"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Show closed ({closedCount})</label>
      </div>
      {!list.length && <p className="hq-empty">No city matches “{q}”.</p>}
      {list.length > 0 && (
        <>
          <div className="city-stage" onKeyDown={onKey}>
            <button type="button" className="city-nav city-prev" onClick={() => go(idx - 1)} disabled={idx === 0} aria-label="Previous city">‹</button>
            <div className="city-strip" ref={strip} onScroll={onScroll} tabIndex={0} aria-label="Cities, best client first. Use the arrow keys to move.">
              {list.map((c, i) => (
                <div className="city-slide" key={c.id} aria-hidden={i !== idx}>
                  {Math.abs(i - idx) <= 2 ? (
                    c.link
                      ? <a href={c.link} target="_blank" rel="noopener" className="city-art-link" tabIndex={i === idx ? 0 : -1} title={`Open ${c.name} on permitpathcities.com`}><CityArt city={c} /></a>
                      : <div className="city-art-link city-art-nolink" title="Not on the site yet"><CityArt city={c} /></div>
                  ) : <div className="city-art-placeholder" />}
                </div>
              ))}
            </div>
            <button type="button" className="city-nav city-next" onClick={() => go(idx + 1)} disabled={idx >= list.length - 1} aria-label="Next city">›</button>
          </div>
          <div className="city-dots" role="tablist" aria-label="Pick a city">
            {list.map((c, i) => (
              <button key={c.id} type="button" role="tab" aria-selected={i === idx} className={`city-dot${i === idx ? ' on' : ''} lvl-${Math.round(c.level * 4)}`}
                onClick={() => go(i)} title={c.name}><span className="sr">{c.name}</span></button>
            ))}
          </div>
          {city && <CityDetail key={city.id} city={city} data={data} me={me} today={today} actions={actions} onOpenCall={onOpenCall} />}
        </>
      )}
    </section>
  );
}
