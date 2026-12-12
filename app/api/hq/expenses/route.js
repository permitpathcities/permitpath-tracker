import { db, json } from '@/lib/server';
import { PERSON_IDS } from '@/lib/people';
import { strictCode, syncKeyOk, noCode, hqReady } from '@/lib/hq';
import { CATEGORIES, PAYERS, toCents } from '@/lib/expenses';

export const dynamic = 'force-dynamic';

// The Expenses tab. Collin and Makenzie add, edit and remove expenses with the team code, with a photo
// or PDF of the receipt (which can also be attached later), and import a bank's CSV (Mercury's export)
// in one go. Claude on Collin's Mac may add one from a Gmail receipt with the sync key (never edits,
// imports or removes). Imports and Gmail receipts carry a source_ref, so the same payment is never
// added twice. Receipts are only served with the team code.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
const MAX_RECEIPT = 4 * 1024 * 1024; // Vercel takes requests up to 4.5 MB

async function list(sql) {
  return sql`select id, spent_on, vendor, amount_cents, category, paid_by, note, source, source_ref,
      receipt_name, receipt_type, (receipt is not null) as has_receipt, created_by, created_at
    from hq_expenses where not removed order by spent_on desc, id desc`;
}

// The fields of an expense from a form or JSON body; an error message if one is missing or wrong.
function fields(get) {
  const spent_on = String(get('spent_on') || '');
  const vendor = String(get('vendor') || '').trim().slice(0, 120);
  const amount_cents = toCents(get('amount'));
  const category = CATEGORIES.includes(get('category')) ? get('category') : 'Other';
  const paid_by = PAYERS.includes(get('paid_by')) ? get('paid_by') : null;
  const note = String(get('note') || '').trim().slice(0, 500) || null;
  if (!DAY.test(spent_on)) return { error: 'Pick the date it was paid.' };
  if (!vendor) return { error: 'Write who it was paid to.' };
  if (amount_cents === null || amount_cents === 0) return { error: 'Write the amount, like 24.99.' };
  return { spent_on, vendor, amount_cents, category, paid_by, note };
}

export async function GET(req) {
  const person = strictCode(req);
  if (!person && !syncKeyOk(req)) return noCode();
  try {
    await hqReady();
    const sql = db();
    const id = Number(new URL(req.url).searchParams.get('receipt'));
    if (id) {
      if (!person) return noCode();
      const [r] = await sql`select receipt, receipt_type, receipt_name from hq_expenses where id = ${id} and not removed`;
      if (!r?.receipt) return json({ error: 'No receipt for that expense.' }, 404);
      return new Response(r.receipt, { headers: {
        'content-type': RECEIPT_TYPES.includes(r.receipt_type) ? r.receipt_type : 'application/octet-stream',
        'content-disposition': `inline; filename="${String(r.receipt_name || 'receipt').replace(/[^\w.-]/g, '_')}"`,
        'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store',
      } });
    }
    return json({ expenses: await list(sql) });
  } catch (e) {
    console.error(e);
    return json({ error: 'Couldn’t load the expenses.' }, 500);
  }
}

export async function POST(req) {
  const person = strictCode(req);
  const claude = !person && syncKeyOk(req);
  if (!person && !claude) return noCode();
  try {
    await hqReady();
    const sql = db();

    // A new expense from the tab with its receipt file, or a receipt for one already there (id):
    // multipart form data.
    if ((req.headers.get('content-type') || '').startsWith('multipart/form-data')) {
      if (!person) return json({ error: 'Claude adds expenses without a file.' }, 400);
      const form = await req.formData();
      const actor = form.get('actor');
      if (!PERSON_IDS.includes(actor)) return json({ error: 'Pick who you are first.' }, 400);
      const file = form.get('receipt');
      let receipt = null, receipt_type = null, receipt_name = null;
      if (file && typeof file === 'object' && file.size > 0) {
        if (!RECEIPT_TYPES.includes(file.type)) return json({ error: 'The receipt has to be a photo or a PDF.' }, 400);
        if (file.size > MAX_RECEIPT) return json({ error: 'That receipt is over 4 MB. Try a smaller photo or PDF.' }, 400);
        receipt = Buffer.from(await file.arrayBuffer());
        receipt_type = file.type;
        receipt_name = String(file.name || 'receipt').slice(0, 120);
      }
      if (form.get('id')) {
        const id = Number(form.get('id'));
        if (!Number.isInteger(id) || id < 1 || !receipt) return json({ error: 'Choose a photo or PDF of the receipt.' }, 400);
        const done = await sql`update hq_expenses set receipt = ${receipt}, receipt_type = ${receipt_type}, receipt_name = ${receipt_name},
          updated_at = now() where id = ${id} and not removed returning id`;
        if (!done.length) return json({ error: 'That expense is gone. Refresh and try again.' }, 404);
        return json({ ok: true, expenses: await list(sql) });
      }
      const f = fields((k) => form.get(k));
      if (f.error) return json({ error: f.error }, 400);
      await sql`insert into hq_expenses (spent_on, vendor, amount_cents, category, paid_by, note, receipt, receipt_type, receipt_name, created_by)
        values (${f.spent_on}, ${f.vendor}, ${f.amount_cents}, ${f.category}, ${f.paid_by}, ${f.note}, ${receipt}, ${receipt_type}, ${receipt_name}, ${actor})`;
      return json({ ok: true, expenses: await list(sql) });
    }

    let body;
    try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
    const { type, actor } = body || {};
    if (claude ? !(type === 'add' && actor === 'claude') : !PERSON_IDS.includes(actor)) {
      return json({ error: claude ? 'Claude can only add an expense.' : 'Pick who you are first.' }, 400);
    }
    if (type === 'import') {
      // Payments out from a bank's CSV, already read and checked over in the tab.
      const bank = ['mercury', 'bank'].includes(body.bank) ? body.bank : 'bank';
      const items = Array.isArray(body.items) ? body.items.slice(0, 2000) : [];
      const rows = [];
      let bad = 0;
      for (const it of items) {
        const f = fields((k) => it?.[k]);
        const ref = String(it?.source_ref || '').slice(0, 200);
        if (f.error || !ref) { bad++; continue; }
        rows.push({ ...f, source: bank, source_ref: ref, created_by: actor });
      }
      const added = rows.length ? await sql`insert into hq_expenses
        ${sql(rows, 'spent_on', 'vendor', 'amount_cents', 'category', 'paid_by', 'note', 'source', 'source_ref', 'created_by')}
        on conflict (source_ref) do nothing returning id` : [];
      return json({ ok: true, added: added.length, already: rows.length - added.length, bad, expenses: await list(sql) });
    }
    if (type === 'add') {
      const f = fields((k) => body[k]);
      if (f.error) return json({ error: f.error }, 400);
      const source = claude ? 'gmail' : 'manual';
      const ref = claude && body.source_ref ? String(body.source_ref).slice(0, 200) : null;
      const added = await sql`insert into hq_expenses (spent_on, vendor, amount_cents, category, paid_by, note, source, source_ref, created_by)
        values (${f.spent_on}, ${f.vendor}, ${f.amount_cents}, ${f.category}, ${f.paid_by}, ${f.note}, ${source}, ${ref}, ${actor})
        on conflict (source_ref) do nothing returning id`;
      return json({ ok: true, added: added.length, expenses: claude ? undefined : await list(sql) });
    }
    const id = Number(body.id);
    if (!Number.isInteger(id) || id < 1) return json({ error: 'Unknown expense.' }, 400);
    const [row] = await sql`select id from hq_expenses where id = ${id} and not removed`;
    if (!row) return json({ error: 'That expense is gone. Refresh and try again.' }, 404);
    if (type === 'update') {
      const f = fields((k) => body[k]);
      if (f.error) return json({ error: f.error }, 400);
      await sql`update hq_expenses set spent_on = ${f.spent_on}, vendor = ${f.vendor}, amount_cents = ${f.amount_cents},
        category = ${f.category}, paid_by = ${f.paid_by}, note = ${f.note}, updated_at = now() where id = ${id}`;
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
