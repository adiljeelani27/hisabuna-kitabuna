// Pure data builders for the PDF and Excel exports. No jsPDF/ExcelJS here so
// they can be unit tested in node.

import { resolveCategoryName, sortNewestFirst } from '../calc.js';

// One row per transaction, ready for a table.
export function reportRows(transactions, categories) {
  return sortNewestFirst(transactions).map((t) => ({
    date: t.date,
    category: resolveCategoryName(t.categoryId, categories),
    account: t.account,
    type: t.type,
    in: t.type === 'income' ? t.amount : 0,
    out: t.type === 'expense' ? t.amount : 0,
    note: t.note || '',
  }));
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
