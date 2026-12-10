import { db, json } from '@/lib/server';
import { strictCode, noCode, hqReady } from '@/lib/hq';

export const dynamic = 'force-dynamic';

// One call's notes; the transcript only when asked for. Team code only.
export async function GET(req) {
  if (!strictCode(req)) return noCode();
  const u = new URL(req.url);
  const id = u.searchParams.get('id') || '';
  const withTranscript = u.searchParams.get('transcript') === '1';
  try {
    await hqReady();
    const [row] = await db()`select data from hq_docs where key = ${'call:' + id}`;
    if (!row) return json({ error: 'No notes for that call.' }, 404);
    const { transcript, ...rest } = row.data;
    return json(withTranscript ? { ...rest, transcript } : { ...rest, hasTranscript: Boolean(transcript) });
  } catch (e) {
    console.error(e);
    return json({ error: e.message }, 500);
  }
}
