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
