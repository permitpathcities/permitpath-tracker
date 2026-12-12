// Shared by the Expenses tab and its API: the categories, who can pay, and reading an amount.
export const CATEGORIES = [
  'Software & hosting', 'AI & APIs', 'Domains & email', 'Legal & filing', 'Insurance',
  'Marketing & ads', 'Travel', 'Meals', 'Equipment', 'Other',
];
export const PAYERS = ['collin', 'makenzie', 'company'];

// "$1,234.50", "1234.5" or "-12" -> cents; null if it isn't a sensible amount.
export function toCents(v) {
  const s = String(v ?? '').replace(/[$,\s]/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const c = Math.round(Number(s) * 100);
  return Math.abs(c) <= 100_000_000 ? c : null;
}
export const money = (cents) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

// ---------- Importing a bank's CSV (Mercury's export, or most other banks') ----------

// RFC 4180-ish: quoted fields may hold commas, quotes ("") and line breaks.
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  const s = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}

// 2026-12-01, 12-01-2026, 12/1/2026 or 12/01/26 (US order), with or without a time -> YYYY-MM-DD.
export function toDay(v) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})\b/);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

// "-$1,234.50", "(1,234.50)" or "1234.5" -> cents, keeping the sign; null if empty.
function signedCents(v) {
  let s = String(v ?? '').trim();
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || s.includes('-');
  s = s.replace(/[()$,\s+-]/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const c = Math.round(Number(s) * 100);
  return neg ? -c : c;
}

const GUESS = [
  [/anthropic|openai|claude|chatgpt|perplexity|replicate|mistral|cohere|elevenlabs/i, 'AI & APIs'],
  [/namecheap|godaddy|cloudflare|squarespace|google ?(workspace|domains|gsuite)|porkbun|route ?53|hover\.com|zoho|gandi/i, 'Domains & email'],
  [/vercel|neon|github|netlify|heroku|aws|amazon web|digitalocean|supabase|render\.com|fly\.io|notion|figma|canva|zoom|slack|circleback|loom|calendly|docusign|icloud|apple\.com|microsoft|adobe|dropbox|1password|linear|airtable|mapbox|esri|arcgis/i, 'Software & hosting'],
  [/secretary of state|division of corp|commerce|legalzoom|registered agent|county clerk|lawyer|attorney|law (firm|office)|llp|filing fee/i, 'Legal & filing'],
  [/insurance|hiscox|next insurance|thimble|hartford|embroker/i, 'Insurance'],
  [/facebook|meta ?(ads|platforms)|fb ?ads|google ?ads|linkedin|instagram|tiktok|mailchimp|vistaprint/i, 'Marketing & ads'],
  [/airline|air ?lines|delta|united|southwest|alaska air|allegiant|frontier|jetblue|expedia|airbnb|hotel|marriott|hilton|hyatt|uber(?! ?eats)|lyft|parking|hertz|enterprise rent|avis/i, 'Travel'],
  [/restaurant|cafe|caf[eé]|coffee|starbucks|chick-fil-a|doordash|grubhub|uber ?eats|pizza|grill|kitchen|diner|jamba|chipotle/i, 'Meals'],
  [/best buy|apple store|b&h|dell|logitech|staples|office depot|uline|amazon/i, 'Equipment'],
];
const BANK_CATEGORY = [
  [/software|saas|subscription/i, 'Software & hosting'], [/advertis|marketing/i, 'Marketing & ads'],
  [/legal|professional|tax|government|filing/i, 'Legal & filing'], [/insurance/i, 'Insurance'],
  [/travel|airfare|lodging|transport/i, 'Travel'], [/meal|restaurant|food|dining/i, 'Meals'],
  [/equipment|office|supplies|hardware/i, 'Equipment'],
];
export function guessCategory(vendor, bankCategory = '') {
  for (const [re, c] of GUESS) if (re.test(vendor)) return c;
  for (const [re, c] of BANK_CATEGORY) if (re.test(bankCategory)) return c;
  return 'Other';
}

// The payments out in a bank's CSV, ready to preview and import. Columns are found by their names:
// a date, a description (or counterparty), an amount (or separate debit/credit), and, if there,
// status, category, note and a timestamp or reference that tells same-day twins apart. Money in is
// left out; failed or cancelled payments too. Transfers are kept but marked, so they start unticked.
export function parseBankCsv(text, bank = 'mercury') {
  const [head = [], ...body] = parseCsv(text);
  const h = head.map((x) => x.trim().toLowerCase());
  const col = (...res) => { for (const re of res) { const i = h.findIndex((x) => re.test(x)); if (i >= 0) return i; } return -1; };
  const c = {
    date: col(/^date/, /date/, /posted/), vendor: col(/^description$/, /counterparty/, /merchant/, /^name$/, /payee/, /description/),
    amount: col(/^amount$/, /amount/), debit: col(/debit|withdrawal|money out/), credit: col(/credit|deposit|money in/),
    status: col(/status/), category: col(/mercury category/, /category/), note: col(/^note/, /memo/),
    ref: col(/timestamp/, /reference/, /transaction id/, /^id$/), card: col(/name on card/),
  };
  if (c.date < 0 || c.vendor < 0 || (c.amount < 0 && c.debit < 0)) {
    return { error: 'Couldn’t find the date, description and amount columns in that file.', rows: [] };
  }
  const get = (r, i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
  const seen = {};
  const rows = [];
  let moneyIn = 0, failed = 0, unreadable = 0;
  for (const r of body) {
    const spent_on = toDay(get(r, c.date));
    const vendor = get(r, c.vendor).slice(0, 120);
    let cents = c.amount >= 0 ? signedCents(get(r, c.amount)) : null;
    if (cents === null && c.debit >= 0) { const d = signedCents(get(r, c.debit)); cents = d ? -Math.abs(d) : null; }
    if (cents === null && c.credit >= 0 && signedCents(get(r, c.credit))) { moneyIn++; continue; }
    if (!spent_on || !vendor || cents === null) { unreadable++; continue; }
    if (/fail|cancel|declin|reject|void/i.test(get(r, c.status))) { failed++; continue; }
    if (cents >= 0) { moneyIn++; continue; }
    const key = `${bank}|${spent_on}|${vendor}|${cents}|${get(r, c.ref)}`;
    seen[key] = (seen[key] || 0) + 1;
    const bankCat = get(r, c.category);
    const card = get(r, c.card);
    rows.push({
      spent_on, vendor, amount: (-cents / 100).toFixed(2), amount_cents: -cents,
      category: guessCategory(vendor, bankCat), paid_by: 'company',
      note: [get(r, c.note), card && `Card: ${card}`].filter(Boolean).join(' · ').slice(0, 500) || null,
      source_ref: `${key}|${seen[key]}`.slice(0, 200),
      transfer: /transfer|savings|treasury|owner|distribution|payroll/i.test(`${vendor} ${bankCat}`),
    });
  }
  return { rows, moneyIn, failed, unreadable, columns: Object.fromEntries(Object.entries(c).filter(([, i]) => i >= 0).map(([k, i]) => [k, head[i].trim()])) };
}
