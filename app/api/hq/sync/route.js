import { db, json, notify } from '@/lib/server';
import { syncKeyOk, hqReady, core, tasksWithState } from '@/lib/hq';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const deny = () => json({ error: 'Sync key missing or wrong.' }, 401);

// The hq-sync script reads task states here, so a task you ticked off stays ticked after the next sync.
// ?open=1 also returns every open task with its state (call-prep tasks included) for the autopilot.
export async function GET(req) {
  if (!syncKeyOk(req)) return deny();
  try {
    await hqReady();
    const rows = await db()`select * from hq_task_state`;
    const focus = await db()`select hq_task, person, done, done_date from items where hq_task is not null`;
    const tasks = {};
    for (const r of rows) tasks[r.task_id] = { entity: r.entity, what: r.what, done: r.done, doneBy: r.done_by, doneDate: r.done_date, auto: r.auto_status ? { status: r.auto_status, note: r.auto_note, at: r.auto_at } : null };
    for (const f of focus) {
      const s = (tasks[f.hq_task] ||= { done: false });
      if (f.done) Object.assign(s, { done: true, doneBy: s.doneBy || f.person, doneDate: s.doneDate || f.done_date });
    }
    if (new URL(req.url).searchParams.get('open')) {
      const c = await core();
      const open = c ? (await tasksWithState(c)).filter((t) => !t.done) : [];
      return json({ tasks, open });
    }
    return json({ tasks });
  } catch (e) {
    console.error(e);
    return json({ error: e.message }, 500);
  }
}

// Body is one of:
//   { core }            the bundle: cities, people, tasks, call index, timeline
//   { calls: [...] }    call notes, a batch at a time
//   { keepCalls: [...] } ids of every current call; others are removed
//   { auto: { taskId, status, note, notify } }  the autopilot reporting on a task (never ticks it off)
export async function POST(req) {
  if (!syncKeyOk(req)) return deny();
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  try {
    await hqReady();
    const sql = db();
    if (body.core) {
      if (!Array.isArray(body.core.cities) || !Array.isArray(body.core.tasks)) return json({ error: 'That is not an HQ bundle.' }, 400);
      await sql`insert into hq_docs (key, data) values ('core', ${sql.json(body.core)})
        on conflict (key) do update set data = excluded.data, updated_at = now()`;
      return json({ ok: true, cities: body.core.cities.length, tasks: body.core.tasks.length });
    }
    if (Array.isArray(body.calls)) {
      for (const c of body.calls) {
        if (!c?.id) continue;
        await sql`insert into hq_docs (key, data) values (${'call:' + c.id}, ${sql.json(c)})
          on conflict (key) do update set data = excluded.data, updated_at = now()`;
      }
      return json({ ok: true, calls: body.calls.length });
    }
    if (Array.isArray(body.keepCalls)) {
      const keep = body.keepCalls.map((id) => 'call:' + id);
      const gone = await sql`delete from hq_docs where key like 'call:%' and not (key = any(${keep})) returning key`;
      return json({ ok: true, removed: gone.length });
    }
    if (body.auto?.taskId) {
      const { taskId, status, note } = body.auto;
      const s = ['started', 'ready', 'failed', 'skipped'].includes(status) ? status : null;
      if (!s) return json({ error: 'Unknown status.' }, 400);
      await sql`insert into hq_task_state (task_id, auto_status, auto_note, auto_at)
        values (${taskId}, ${s}, ${String(note || '').slice(0, 500)}, now())
        on conflict (task_id) do update set auto_status = excluded.auto_status, auto_note = excluded.auto_note, auto_at = now(), updated_at = now()`;
      if (s === 'ready' && body.auto.notify) {
        await notify('collin', { title: 'Ready for you', body: String(note || '').slice(0, 180), tag: `auto-${taskId}` });
      }
      return json({ ok: true });
    }
    return json({ error: 'Nothing to save.' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: e.message }, 500);
  }
}
