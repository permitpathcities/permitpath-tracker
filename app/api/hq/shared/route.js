import { db, json } from '@/lib/server';
import { PERSON_IDS } from '@/lib/people';
import { strictCode, syncKeyOk, noCode, hqReady } from '@/lib/hq';

export const dynamic = 'force-dynamic';

// Shared tasks: things either person can do. Collin and Makenzie add, take, tick and remove them in
// the Shared tab (team code). Claude on Collin's Mac may add one with the sync key, but never takes,
// ticks or removes one.
const DAY = /^\d{4}-\d{2}-\d{2}$/;

async function list(sql) {
  return sql`select id, what, due, created_by, created_at, taken_by, done, done_by, done_at from hq_shared
    where not removed and (not done or done_at > now() - interval '14 days')
    order by done, due nulls last, id`;
}

export async function GET(req) {
  if (!strictCode(req) && !syncKeyOk(req)) return noCode();
  try {
    await hqReady();
    return json({ tasks: await list(db()) });
  } catch (e) {
    console.error(e);
    return json({ error: 'Couldn’t load the shared tasks.' }, 500);
  }
}

export async function POST(req) {
  const person = strictCode(req);
  const claude = !person && syncKeyOk(req);
  if (!person && !claude) return noCode();
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const { type, actor } = body || {};
  if (claude ? !(type === 'add' && actor === 'claude') : !PERSON_IDS.includes(actor)) {
    return json({ error: claude ? 'Claude can only add a shared task.' : 'Pick who you are first.' }, 400);
  }
  try {
    await hqReady();
    const sql = db();
    if (type === 'add') {
      const what = String(body.what || '').trim().slice(0, 280);
      const due = DAY.test(String(body.due || '')) ? body.due : null;
      if (!what) return json({ error: 'Write what needs doing.' }, 400);
      await sql`insert into hq_shared (what, due, created_by) values (${what}, ${due}, ${actor})`;
      return json({ ok: true, tasks: await list(sql) });
    }
    const id = Number(body.id);
    if (!Number.isInteger(id) || id < 1) return json({ error: 'Unknown task.' }, 400);
    const [task] = await sql`select * from hq_shared where id = ${id} and not removed`;
    if (!task) return json({ error: 'That task is gone. Refresh and try again.' }, 404);
    if (type === 'take') {
      // Taking it again lets it go, so the other person can pick it up.
      const mine = task.taken_by === actor;
      await sql`update hq_shared set taken_by = ${mine ? null : actor}, taken_at = case when ${!mine} then now() end, updated_at = now() where id = ${id}`;
    } else if (type === 'toggle') {
      const done = Boolean(body.done);
      await sql`update hq_shared set done = ${done}, done_by = ${done ? actor : null}, done_at = case when ${done} then now() end, updated_at = now() where id = ${id}`;
    } else if (type === 'remove') {
      await sql`update hq_shared set removed = true, updated_at = now() where id = ${id}`;
    } else {
      return json({ error: 'Unknown action' }, 400);
    }
    return json({ ok: true, tasks: await list(sql) });
  } catch (e) {
    console.error(e);
    return json({ error: 'Something went wrong saving that. Try again.' }, 500);
  }
}
