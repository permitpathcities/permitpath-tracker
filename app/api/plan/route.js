import { db, ready, json } from '@/lib/server';

export const dynamic = 'force-dynamic';

// The business plan has pricing and strategy, so unlike the dashboard it is never served without the team code.
function strictCode(req) {
  const code = (process.env.TEAM_CODE || '').trim();
  return Boolean(code) && (req.headers.get('x-team-code') || '').trim() === code;
}

export async function GET(req) {
  if (!strictCode(req)) return json({ error: 'The plan needs your team code.', code: 'team_code' }, 401);
  try {
    await ready();
    const [row] = await db()`select html, updated_at, updated_by from plan_doc where id = 1`;
    return json(row ? { html: row.html, updatedAt: row.updated_at, updatedBy: row.updated_by } : { html: null });
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}

export async function PUT(req) {
  if (!strictCode(req)) return json({ error: 'The plan needs your team code.', code: 'team_code' }, 401);
  try {
    const { html, actor } = await req.json();
    if (typeof html !== 'string' || html.length < 200 || html.length > 3_000_000) return json({ error: 'That does not look like the plan page.' }, 400);
    await ready();
    await db()`insert into plan_doc (id, html, updated_by) values (1, ${html}, ${actor || null})
      on conflict (id) do update set html = excluded.html, updated_at = now(), updated_by = excluded.updated_by`;
    return json({ ok: true });
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}
