import { json } from '@/lib/server';
import { strictCode, noCode, hqReady, core, tasksWithState } from '@/lib/hq';

export const dynamic = 'force-dynamic';

// Cities, people, call index, timeline and tasks with their live state. Team code only.
export async function GET(req) {
  if (!strictCode(req)) return noCode();
  try {
    await hqReady();
    const c = await core();
    if (!c) return json({ empty: true });
    const tasks = await tasksWithState(c);
    return json({ ...c, tasks });
  } catch (e) {
    console.error(e);
    return json({ error: e.message }, 500);
  }
}
