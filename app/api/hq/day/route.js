import { json } from '@/lib/server';
import { today, addDays, isWeekday, nextWeekday } from '@/lib/dates';
import { PERSON_IDS } from '@/lib/people';
import { googleConfigured, connections, dayEvents } from '@/lib/google';
import { dayStartUtc } from '@/lib/booking';
import { strictCode, noCode, hqReady, core, tasksWithState, suggestDays, labelEvents, crmEvents, upcomingCalls, shownSince, recordShown, cityMoods } from '@/lib/hq';

export const dynamic = 'force-dynamic';

// A short suggested list for each person for today (or the next workday): calls from each person's own
// Google Calendar count toward their five hours, and the most urgent tasks that fit the rest are
// suggested, with no clock times. Together tasks are suggested to both or to neither. Today's list is
// recorded, so it stays put through the day and the urgent leftovers carry over to the next one.
export async function GET(req) {
  if (!strictCode(req)) return noCode();
  try {
    await hqReady();
    const c = await core();
    const now = Date.now();
    const realToday = today();
    // After 5pm, or on a weekend, plan the next working day instead.
    const late = now >= dayStartUtc(realToday) + 17 * 3600000;
    const t = !isWeekday(realToday) || late ? nextWeekday(realToday) : realToday;
    const tasks = await tasksWithState(c, realToday);
    const accts = googleConfigured() ? await connections() : [];
    const from = new Date(dayStartUtc(t));
    const to = new Date(dayStartUtc(addDays(t, 1)));
    const eventsBy = {};
    const calendar = {};
    await Promise.all(PERSON_IDS.map(async (p) => {
      const acct = accts.find((a) => a.person === p);
      calendar[p] = 'not connected';
      if (acct) {
        try {
          eventsBy[p] = labelEvents(await dayEvents(acct, from, to), c, t);
          calendar[p] = 'connected';
        } catch (e) {
          console.error(e);
          calendar[p] = 'error';
        }
      }
      if (calendar[p] !== 'connected') eventsBy[p] = crmEvents(c, t);
    }));
    const shown = await shownSince(t);
    const calls = upcomingCalls(c, t, now);
    const out = suggestDays({ people: PERSON_IDS, tasks, eventsBy, t, calls, moods: cityMoods(c.cities), shown, now });
    // Only a list for today is recorded; the evening preview of the next workday isn't.
    if (t === realToday) await recordShown(t, out.plans);
    for (const p of PERSON_IDS) out.plans[p].calendar = calendar[p];
    // calls: each city's next CRM call this week, which the Today tab uses to order the cities.
    return json({ ...out, calls, isToday: t === realToday });
  } catch (e) {
    console.error(e);
    return json({ error: e.message }, 500);
  }
}
