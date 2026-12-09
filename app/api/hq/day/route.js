import { json } from '@/lib/server';
import { today, addDays, isWeekday, nextWeekday } from '@/lib/dates';
import { PERSON_IDS } from '@/lib/people';
import { googleConfigured, connections, dayEvents } from '@/lib/google';
import { dayStartUtc } from '@/lib/booking';
import { strictCode, noCode, hqReady, core, tasksWithState, planDay, labelEvents, crmEvents } from '@/lib/hq';

export const dynamic = 'force-dynamic';

// Today's five hours for one person: calls from their own Google Calendar count toward the hours,
// other busy time blocks the clock, and the most urgent open tasks fill the rest.
export async function GET(req) {
  if (!strictCode(req)) return noCode();
  const person = new URL(req.url).searchParams.get('person');
  if (!PERSON_IDS.includes(person)) return json({ error: 'Unknown person.' }, 400);
  try {
    await hqReady();
    const c = await core();
    const now = Date.now();
    const realToday = today();
    // After 5pm, or on a weekend, plan the next working day instead.
    const late = now >= dayStartUtc(realToday) + 17 * 3600000;
    const t = !isWeekday(realToday) || late ? nextWeekday(realToday) : realToday;
    const tasks = await tasksWithState(c, realToday);
    let events = [];
    let calendar = 'not connected';
    if (googleConfigured()) {
      const acct = (await connections()).find((a) => a.person === person);
      if (acct) {
        try {
          const from = new Date(dayStartUtc(t));
          const to = new Date(dayStartUtc(addDays(t, 1)));
          events = labelEvents(await dayEvents(acct, from, to), c?.cities || []);
          calendar = 'connected';
        } catch (e) {
          console.error(e);
          calendar = 'error';
        }
      }
    }
    if (calendar !== 'connected') events = crmEvents(c, t);
    return json({ ...planDay({ person, tasks, events, t, now }), calendar, isToday: t === realToday });
  } catch (e) {
    console.error(e);
    return json({ error: e.message }, 500);
  }
}
