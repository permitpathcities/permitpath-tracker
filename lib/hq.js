import crypto from 'node:crypto';
import { db, ready, json } from './server';
import { today as todayMT, addDays, isWeekday, nextWeekday } from './dates';
import { zonedToUtc } from './booking';
import { TZ } from './dates';

// HQ's pipeline data (cities, people, call notes, tasks) quotes city staff word for word.
// It is never in this repo: the hq-sync script on Collin's Mac sends it here, and it is served
// only to someone with the team code (fails closed if TEAM_CODE isn't set).

export function strictCode(req) {
  const code = (process.env.TEAM_CODE || '').trim();
  return Boolean(code) && safeEqual((req.headers.get('x-team-code') || '').trim(), code);
}

// The sync script uses its own key, so the team code never has to live in a script.
export function syncKeyOk(req) {
  const key = (process.env.HQ_SYNC_KEY || '').trim();
  return key.length >= 24 && safeEqual((req.headers.get('x-sync-key') || '').trim(), key);
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export const noCode = () => json({ error: 'This needs your team code.', code: 'team_code' }, 401);

const SCHEMA = [
  `create table if not exists hq_docs (
    key text primary key, data jsonb not null, updated_at timestamptz not null default now())`,
  `create table if not exists hq_task_state (
    task_id text primary key, entity text, what text,
    done boolean not null default false, done_by text, done_date text,
    auto_status text, auto_note text, auto_at timestamptz,
    updated_at timestamptz not null default now())`,
  // A task moved into someone's "Today's focus" list keeps a link back to the HQ task.
  `alter table items add column if not exists hq_task text`,
];
let _ready;
export function hqReady() {
  if (!_ready) {
    _ready = (async () => {
      await ready();
      const sql = db();
      for (const stmt of SCHEMA) await sql.unsafe(stmt);
    })().catch((e) => { _ready = null; throw e; });
  }
  return _ready;
}

export async function core() {
  const [row] = await db()`select data, updated_at from hq_docs where key = 'core'`;
  return row ? { ...row.data, syncedAt: row.updated_at } : null;
}

// Prep blocks for booked calls: one per city meeting, due the weekday before (or the same day).
export function prepTasks(c, t = todayMT()) {
  const out = [];
  for (const city of c?.cities || []) {
    const seen = new Set();
    for (const m of [...(city.meetings || [])].sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
      const day = String(m.at).slice(0, 10);
      if (day < t || day > addDays(t, 7) || seen.has(day)) continue;
      const at = String(m.at);
      if (at.length >= 16 && zonedToUtc(day, +at.slice(11, 13), +at.slice(14, 16), TZ) < Date.now()) continue; // already happened
      seen.add(day); // one prep block per city per day, for the first call that day
      let due = addDays(day, -1);
      while (!isWeekday(due)) due = addDays(due, -1);
      if (due < t) due = t;
      out.push({
        id: `prep_${city.id}_${day}`, entity: city.id, cityId: city.id, personId: city.championId || null, person: city.champion || '',
        owner: 'both', what: `Prep for ${city.name}: ${m.label} (${fmtShort(m.at)}). Read the brief, people and last call.`,
        due, minutes: 30, urgency: day <= addDays(t, 1) ? 5 : 4, why: 'Booked in the CRM', source: 'prep', meetingAt: m.at,
      });
    }
  }
  return out;
}
function fmtShort(at) {
  const s = String(at);
  const d = new Date(s.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric', timeZone: 'UTC' });
  if (s.length < 16) return d;
  const [h, m] = s.slice(11, 16).split(':').map(Number);
  return `${d} ${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'} MT`;
}

// Every task with its live state: checked off in HQ, or done from Today's focus.
export async function tasksWithState(c, t = todayMT()) {
  const sql = db();
  const [states, focus] = await Promise.all([
    sql`select * from hq_task_state`,
    sql`select hq_task, person, done, plan_date from items where hq_task is not null`,
  ]);
  const byId = Object.fromEntries(states.map((s) => [s.task_id, s]));
  const focusBy = {};
  for (const f of focus) (focusBy[f.hq_task] ||= []).push(f);
  const all = [...prepTasks(c, t), ...(c?.tasks || [])];
  return all.map((task) => {
    const s = byId[task.id];
    const f = focusBy[task.id] || [];
    return {
      ...task,
      done: Boolean(s?.done) || f.some((x) => x.done),
      doneBy: s?.done_by || f.find((x) => x.done)?.person || null,
      doneDate: s?.done_date || null,
      focusedBy: f.filter((x) => !x.done).map((x) => x.person),
      auto: s?.auto_status ? { status: s.auto_status, note: s.auto_note, at: s.auto_at } : null,
    };
  });
}

// ---------- suggested for today ----------
// A short list per person, never a schedule: no clock times, just the most urgent things that fit the
// hours left around that day's calls. Each person picks what to do and when.
export const DAY = { budget: 300, startHour: 8, endHour: 18, most: 5 };

const score = (task, t) => {
  let s = task.urgency * 100;
  if (task.due) {
    if (task.due < t) s += 60;
    else if (task.due === t) s += 40;
    else if (task.due <= addDays(t, 3)) s += 20;
  }
  return s;
};

// Time together is harder to find than time alone, so a together task goes ahead of solo work that is
// just as urgent (half an urgency level), but never ahead of solo work that is clearly more urgent.
const rank = (task, t) => score(task, t) + (task.owner === 'both' ? 50 : 0);
const byScore = (t) => (a, b) => rank(b, t) - rank(a, t) || (a.due || '9').localeCompare(b.due || '9');

// Minutes not blocked by the calendar between `from` and the end of the day.
function freeMinutes(evs, from, dayEnd) {
  let free = 0;
  let cur = from;
  for (const e of evs) {
    if (e.start > cur) free += Math.min(e.start, dayEnd) - cur;
    cur = Math.max(cur, e.end);
  }
  if (cur < dayEnd) free += dayEnd - cur;
  return Math.max(0, free / 60000);
}

// eventsBy: {person: [{start, end, title, meeting, cityId}]} in ms. Calls count toward each person's
// five hours; other busy time only shortens the day. Most urgent first, up to DAY.most tasks each;
// a together task is suggested to both people or to neither.
export function suggestDays({ people, tasks, eventsBy, t, now = Date.now() }) {
  const dayStart = zonedToUtc(t, DAY.startHour, 0, TZ);
  const dayEnd = zonedToUtc(t, DAY.endHour, 0, TZ);
  const from = Math.max(dayStart, now);
  const st = {};
  for (const p of people) {
    const evs = (eventsBy[p] || []).filter((e) => e.end > dayStart && e.start < dayEnd).sort((a, b) => a.start - b.start);
    const callMin = Math.round(evs.filter((e) => e.meeting).reduce((m, e) => m + (Math.min(e.end, dayEnd) - Math.max(e.start, dayStart)) / 60000, 0));
    st[p] = { evs, callMin, left: Math.min(DAY.budget - callMin, freeMinutes(evs, from, dayEnd)), picks: [], more: 0 };
  }
  for (const task of tasks.filter((x) => !x.done && (x.owner === 'both' || people.includes(x.owner))).sort(byScore(t))) {
    const who = task.owner === 'both' ? people : [task.owner];
    const fits = who.every((p) => st[p].picks.length < DAY.most && st[p].left >= task.minutes);
    for (const p of who) {
      if (!fits) { st[p].more++; continue; }
      st[p].picks.push(task);
      st[p].left -= task.minutes;
    }
  }
  const plans = {};
  for (const p of people) {
    const s = st[p];
    plans[p] = {
      person: p, day: t, budget: DAY.budget, callMinutes: s.callMin,
      taskMinutes: s.picks.reduce((m, x) => m + x.minutes, 0),
      calls: s.evs.filter((e) => e.meeting).map((e) => ({ start: e.start, end: e.end, title: e.title, cityId: e.cityId || null })),
      suggested: s.picks,
      more: s.more,
    };
  }
  return { day: t, plans, suggested: [...new Set(people.flatMap((p) => st[p].picks.map((x) => x.id)))] };
}

// Calendar events come without titles (see dayEvents in lib/google). A call is named from the CRM
// meeting booked at about the same time; other calls show as "Call", everything else as "Busy".
export function labelEvents(events, c, t) {
  const crm = crmEvents(c, t);
  return events.map((e) => {
    const m = e.meeting ? crm.find((x) => Math.abs(x.start - e.start) <= 20 * 60000) : null;
    return { ...e, title: m ? m.title : e.meeting ? 'Call' : 'Busy', cityId: m?.cityId || null };
  });
}

// CRM meetings as calendar stand-ins when a calendar isn't connected.
export function crmEvents(c, t) {
  const out = [];
  for (const city of c?.cities || []) {
    for (const m of city.meetings || []) {
      const s = String(m.at);
      if (s.slice(0, 10) !== t || s.length < 16) continue;
      const [h, mi] = s.slice(11, 16).split(':').map(Number);
      const start = zonedToUtc(t, h, mi, TZ);
      out.push({ start, end: start + 30 * 60000, title: `${city.name}: ${m.label}`, meeting: true, cityId: city.id });
    }
  }
  return out;
}

export { nextWeekday };
