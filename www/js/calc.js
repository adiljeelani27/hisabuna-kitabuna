// Balance math. Balances are never stored: every number is derived from the
// transactions list, so edits and deletes can never leave a stale total.

export const PERIODS = ['all', 'day', 'week', 'month', 'year'];

function parseDay(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function startOfWeek(ref) {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const offset = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - offset);
  return d;
}

// Is a 'YYYY-MM-DD' day inside the period that contains `ref`?
export function inPeriod(dateStr, period, ref = new Date()) {
  if (period === 'all') return true;
  const day = parseDay(dateStr);
  if (period === 'day') {
    return day.getFullYear() === ref.getFullYear() &&
      day.getMonth() === ref.getMonth() &&
      day.getDate() === ref.getDate();
  }
  if (period === 'week') {
    const start = startOfWeek(ref);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return day >= start && day < end;
  }
  if (period === 'month') {
    return day.getFullYear() === ref.getFullYear() && day.getMonth() === ref.getMonth();
  }
  if (period === 'year') {
    return day.getFullYear() === ref.getFullYear();
  }
  return true;
}

export function filterPeriod(txs, period, ref = new Date()) {
  if (period === 'all') return txs.slice();
  return txs.filter((t) => inPeriod(t.date, period, ref));
}

export function sortNewestFirst(txs) {
  return txs.slice().sort((a, b) =>
    a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : (a.date < b.date ? 1 : -1)
  );
}

// Totals for one list of transactions.
// SPENT % = out / in, LEFT % = 100 - SPENT % (never below 0).
// With no income there is no percentage at all.
export function summarize(txs) {
  let income = 0;
  let out = 0;
  for (const t of txs) {
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') out += t.amount;
  }
  const net = income - out;
  let spentPct = null;
  let leftPct = null;
  if (income > 0) {
    spentPct = Math.round((out / income) * 100);
    leftPct = Math.max(0, 100 - spentPct);
  }
  return { in: income, out, net, balance: net, spentPct, leftPct };
}

// All-time balance per account. The user's accounts come first (even at zero);
// any other name still used by old transactions is kept instead of hidden.
export function byAccount(txs, accounts = []) {
  const result = {};
  for (const account of accounts) result[account] = 0;
  for (const t of txs) {
    const name = t.account || 'Cash';
    if (!(name in result)) result[name] = 0;
    result[name] += t.type === 'income' ? t.amount : -t.amount;
  }
  return result;
}

// Widths of the dark (spent) and lime (left) segments of the balance bar.
// Always sums to 100. With no income there is no percentage: everything is
// dark when something was spent, otherwise everything is lime.
export function barWidths(sum) {
  if (sum.in === 0) return sum.out > 0 ? { spent: 100, left: 0 } : { spent: 0, left: 100 };
  const spent = Math.min(100, Math.max(0, Math.round((sum.out / sum.in) * 100)));
  return { spent, left: 100 - spent };
}

// A deleted category must never hide a transaction: it falls back to Uncategorized.
export function resolveCategoryName(categoryId, categories) {
  const found = categories.find((c) => c.id === categoryId);
  return found ? found.name : 'Uncategorized';
}

// IN/OUT per month for the reports comparison, oldest month first.
export function monthlyComparison(txs, ref = new Date(), months = 6) {
  const buckets = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
    buckets.push({
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      year: d.getFullYear(),
      month: d.getMonth(),
      in: 0,
      out: 0,
    });
  }
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  for (const t of txs) {
    const bucket = byKey.get(t.date.slice(0, 7));
    if (!bucket) continue;
    if (t.type === 'income') bucket.in += t.amount;
    else if (t.type === 'expense') bucket.out += t.amount;
  }
  return buckets.map((b) => ({ ...b, net: b.in - b.out }));
}
