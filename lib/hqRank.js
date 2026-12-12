// How HQ ranks tasks, shared by the server's day plan (lib/hq.js) and the Today tab.
// Pure functions only: nothing here may import server code.
import { addDays, nextWeekday } from './dates';

export const score = (task, t) => {
  let s = task.urgency * 100;
  if (task.due) {
    if (task.due < t) s += 60;
    else if (task.due === t) s += 40;
    else if (task.due <= addDays(t, 3)) s += 20;
  }
  return s;
};

// Something we told a city we'd do: an action item from a call, or a brief's "promised on the 12/8 call".
const PROMISE = /action item from|promised|we said|committed to/i;
export const promised = (task) => PROMISE.test(task?.why || '');
export function promiseLabel(task) {
  const m = String(task.why || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `Promised on the ${+m[2]}/${+m[3]} call` : 'Promised';
}

export function callLabel(day, t) {
  if (day === t) return 'Call today';
  if (day === addDays(t, 1)) return 'Call tomorrow';
  return `Call ${new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })}`;
}

// Time together is harder to find than time alone, so a together task goes ahead of solo work that is
// just as urgent (half an urgency level), but never ahead of solo work that is clearly more urgent.
// Work for a city with a call coming up moves up: two levels if the call is today or the next workday,
// one level if it's later in the week. So does something we promised a city: one level.
// calls: {cityId: {day}} from upcomingCalls().
const callBoost = (task, t, calls) => {
  const call = calls[task.cityId];
  return !call ? 0 : call.day <= nextWeekday(t) ? 200 : 100;
};
// Warmer cities come first: each point of a city's mood above 50 (Claude's 0-100 read of the calls)
// adds 5, so a Thrilled city's work (about 90) moves up about two urgency levels, a Warm one's (75) one,
// and a Polite one's hardly at all. A city Claude hasn't read (-1), or a task with no city, gets nothing.
// moods: {cityId: mood} from cityMoods().
export const warmth = (mood) => (mood > 50 ? Math.round((mood - 50) * 5) : 0);
export const cityMoods = (cities = []) =>
  Object.fromEntries(cities.filter((c) => c && c.mood >= 0).map((c) => [c.id, c.mood]));
const warmWord = (mood) => (mood >= 85 ? 'Thrilled city' : mood >= 70 ? 'Warm city' : null);

export const rank = (task, t, calls = {}, moods = {}) =>
  score(task, t) + (task.owner === 'both' ? 50 : 0) + callBoost(task, t, calls) + (promised(task) ? 100 : 0)
  + warmth(moods[task.cityId]);

// Left over from an earlier day, a task carries over only if it matters: urgent, promised, or for a
// city with a call soon.
export const urgent = (task, t) => task.urgency >= 4 || Boolean(task.due && task.due <= addDays(t, 1));
export const carries = (task, t, calls) => urgent(task, t) || promised(task) || Boolean(calls[task.cityId]);

// The tag that says why a task is up top: carried over, and the call coming up, what we promised, or
// how warm the city is.
export function reasonFor(task, t, calls, carried, moods = {}) {
  const call = calls[task.cityId];
  const why = call ? callLabel(call.day, t) : promised(task) ? promiseLabel(task) : warmWord(moods[task.cityId]);
  return [carried && 'Carried over', why].filter(Boolean).join(' · ') || null;
}

// The Urgent tab: what has to happen first. For each call in the next three days (soonest first), the
// open work for that city due by the call, or undated but promised or urgency 4+. Then every other
// promise to a city or a person that's overdue, due within two days, or undated and urgency 4+.
// t: the day being planned (the next workday after 5pm or on a weekend); calls: upcomingCalls().
export const URGENT_CALL_DAYS = 3;
export function urgentList({ tasks, calls = {}, moods = {}, t }) {
  const open = tasks.filter((x) => !x.done);
  const byRank = (a, b) => rank(b, t, calls, moods) - rank(a, t, calls, moods) || (a.due || '9').localeCompare(b.due || '9');
  const soon = addDays(t, URGENT_CALL_DAYS);
  const groups = Object.entries(calls)
    .filter(([, call]) => call.day <= soon)
    .sort(([, a], [, b]) => String(a.at).localeCompare(String(b.at)))
    .map(([cityId, call]) => ({
      cityId, call,
      tasks: open.filter((x) => x.cityId === cityId && (x.due ? x.due <= call.day : promised(x) || x.urgency >= 4)).sort(byRank),
    }));
  const inCalls = new Set(groups.flatMap((g) => g.tasks.map((x) => x.id)));
  const by = addDays(t, 2);
  const promises = open.filter((x) => !inCalls.has(x.id) && promised(x) && (x.due ? x.due <= by : x.urgency >= 4)).sort(byRank);
  return { calls: groups, promises, count: inCalls.size + promises.length };
}
