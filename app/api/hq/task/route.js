import { db, json } from '@/lib/server';
import { today } from '@/lib/dates';
import { PERSON_IDS } from '@/lib/people';
import { strictCode, noCode, hqReady, core, tasksWithState } from '@/lib/hq';

export const dynamic = 'force-dynamic';

// Tick an HQ task done or not done, or move it into your Today's focus list.
// Only people tick tasks off; the sync script and the autopilot never do.
export async function POST(req) {
  if (!strictCode(req)) return noCode();
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const { type, id, actor } = body || {};
  if (!PERSON_IDS.includes(actor)) return json({ error: 'Pick who you are first.' }, 400);
  if (!/^[a-z0-9_-]{3,80}$/i.test(String(id || ''))) return json({ error: 'Unknown task.' }, 400);
  try {
    await hqReady();
    const sql = db();
    const task = (await tasksWithState(await core())).find((x) => x.id === id);
    if (!task) return json({ error: 'That task is no longer on the list. Refresh and try again.' }, 404);
    const t = today();
    if (type === 'toggle') {
      const done = Boolean(body.done);
      await sql`insert into hq_task_state (task_id, entity, what, done, done_by, done_date)
        values (${id}, ${task.entity || null}, ${task.what}, ${done}, ${done ? actor : null}, ${done ? t : null})
        on conflict (task_id) do update set done = excluded.done, done_by = excluded.done_by, done_date = excluded.done_date,
          entity = excluded.entity, what = excluded.what, updated_at = now()`;
      if (!done) await sql`update items set done = false, done_date = null, updated_at = now() where hq_task = ${id} and done = true and done_date = ${t}`;
      return json({ ok: true });
    }
    if (type === 'focus') {
      const [exists] = await sql`select id from items where hq_task = ${id} and person = ${actor} and done = false`;
      if (exists) return json({ ok: true, already: true });
      const city = (await core())?.cities?.find((c) => c.id === task.cityId);
      const text = (city && !task.what.toLowerCase().includes(city.name.toLowerCase()) ? `${city.name}: ${task.what}` : task.what).slice(0, 280);
      const [item] = await sql`insert into items (person, text, source, plan_date, hq_task)
        values (${actor}, ${text}, 'plan', ${t}, ${id}) returning *`;
      return json({ ok: true, item });
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'Something went wrong saving that. Try again.' }, 500);
  }
}
