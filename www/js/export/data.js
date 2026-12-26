// Pure data builders for the PDF and Excel exports. No jsPDF/ExcelJS here so
// they can be unit tested in node.

import { displayCategoryName, sortNewestFirst } from '../calc.js';

// One row per transaction, ready for a table. Transfers carry a route in
// `account` and zero In/Out, so they never change income, expense or totals.
export function reportRows(transactions, categories) {
  return sortNewestFirst(transactions).map((t) => {
    const transfer = t.type === 'transfer';
    const from = t.account || 'Cash';
    const to = t.toAccount || 'Cash';
    return {
      date: t.date,
      category: displayCategoryName(t, categories),
      account: transfer ? `${from} → ${to}` : t.account,
      type: t.type,
      in: t.type === 'income' ? t.amount : 0,
      out: t.type === 'expense' ? t.amount : 0,
      amount: t.amount,
      from: transfer ? from : '',
      to: transfer ? to : '',
      note: t.note || '',
    };
  });
}

export function reportTotals(rows) {
  const totalIn = rows.reduce((a, r) => a + r.in, 0);
  const totalOut = rows.reduce((a, r) => a + r.out, 0);
  return { in: totalIn, out: totalOut, net: totalIn - totalOut };
}

function stamp(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// e.g. Cashbook-report-2026-12-10.pdf
export function exportFileName(kind, ext, ref = new Date()) {
  return `Cashbook-${kind}-${stamp(ref)}.${ext}`;
}

// e.g. Cashbook-report-2026-12-01_2026-12-15.pdf
export function reportFileName(ext, from, to) {
  return `Cashbook-report-${from}_${to}.${ext}`;
}

// Default From/To for the export sheet, matching the Reports period tab.
export function defaultExportRange(period, transactions = [], ref = new Date()) {
  const today = stamp(ref);
  if (period === 'day') return { from: today, to: today };
  if (period === 'week') {
    const start = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // Monday = 0
    return { from: stamp(start), to: today };
  }
  if (period === 'month') return { from: `${today.slice(0, 8)}01`, to: today };
  if (period === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  const dates = transactions.map((t) => t.date).filter(Boolean).sort();
  const from = dates.length && dates[0] < today ? dates[0] : today;
  return { from, to: today };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Returns the message to show in the export sheet, or null when valid.
export function rangeError(from, to) {
  if (!DATE_RE.test(from || '') || !DATE_RE.test(to || '')) return 'Choose both dates';
  if (from > to) return 'From date must be on or before To date';
  return null;
}
