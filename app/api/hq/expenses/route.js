import { db, json } from '@/lib/server';
import { PERSON_IDS } from '@/lib/people';
import { strictCode, noCode, hqReady } from '@/lib/hq';

export const dynamic = 'force-dynamic';

// Expenses and their reimbursement status. Collin and Makenzie add them, move them through
// not sent in → sent in, waiting → reimbursed, and remove them in the Expenses tab. Team code only:
// amounts never leave the database for anyone without it.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ['not_sent', 'sent', 'reimbursed'];

async function list(sql) {
  return sql`select id, vendor, what, paid_on, amount_cents, status, note, created_by, created_at, status_by, status_at
    from hq_expenses where not removed order by paid_on nulls last, id`;
}

export async function GET(req) {
  if (!strictCode(req)) return noCode();
  try {
    await hqReady();
    return json({ expenses: await list(db()) });
  } catch (e) {
    console.error(e);
    return json({ error: 'Couldn’t load the expenses.' }, 500);
  }
}

// "12.50", "$1,204.5" or "20" → cents. Null if it isn't a sensible amount.
function toCents(v) {
  const s = String(v ?? '').replace(/[$,\s]/g, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export async function POST(req) {
  if (!strictCode(req)) return noCode();
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const { type, actor } = body || {};
  if (!PERSON_IDS.includes(actor)) return json({ error: 'Pick who you are first.' }, 400);
  try {
    await hqReady();
    const sql = db();
    if (type === 'add') {
      const vendor = String(body.vendor || '').trim().slice(0, 80);
      const what = String(body.what || '').trim().slice(0, 200) || null;
      const note = String(body.note || '').trim().slice(0, 280) || null;
      const paidOn = DAY.test(String(body.paidOn || '')) ? body.paidOn : null;
      const cents = toCents(body.amount);
      const status = STATUSES.includes(body.status) ? body.status : 'not_sent';
      if (!vendor) return json({ error: 'Write who it was paid to.' }, 400);
      if (cents === null) return json({ error: 'Write the amount, like 20.61.' }, 400);
      await sql`insert into hq_expenses (vendor, what, paid_on, amount_cents, status, note, created_by, status_by, status_at)
        values (${vendor}, ${what}, ${paidOn}, ${cents}, ${status}, ${note}, ${actor}, ${actor}, now())`;
      return json({ ok: true, expenses: await list(sql) });
    }
    const id = Number(body.id);
    if (!Number.isInteger(id) || id < 1) return json({ error: 'Unknown expense.' }, 400);
    const [row] = await sql`select id from hq_expenses where id = ${id} and not removed`;
    if (!row) return json({ error: 'That expense is gone. Refresh and try again.' }, 404);
    if (type === 'status') {
      if (!STATUSES.includes(body.status)) return json({ error: 'Unknown status.' }, 400);
      await sql`update hq_expenses set status = ${body.status}, status_by = ${actor}, status_at = now(), updated_at = now() where id = ${id}`;
    } else if (type === 'remove') {
      await sql`update hq_expenses set removed = true, updated_at = now() where id = ${id}`;
    } else {
      return json({ error: 'Unknown action' }, 400);
    }
    return json({ ok: true, expenses: await list(sql) });
  } catch (e) {
    console.error(e);
    return json({ error: 'Something went wrong saving that. Try again.' }, 500);
  }
}
