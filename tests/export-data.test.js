// Node tests for the export data builders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportRows, reportTotals, exportFileName } from '../www/js/export/data.js';

const categories = [{ id: 'c1', name: 'Groceries' }];
const txs = [
  { id: 'a', type: 'income', amount: 12000, date: '2026-12-08', account: 'Cash', categoryId: 'c9', createdAt: 1 },
  { id: 'b', type: 'expense', amount: 3500, date: '2026-12-07', account: 'Cash', categoryId: 'c1', note: 'veg', createdAt: 2 },
];

test('report rows: newest first, deleted category becomes Uncategorized, one side zeroed', () => {
  const rows = reportRows(txs, categories);
  assert.equal(rows[0].date, '2026-12-08');
  assert.equal(rows[0].category, 'Uncategorized');
  assert.equal(rows[0].in, 12000);
  assert.equal(rows[0].out, 0);
  assert.equal(rows[1].category, 'Groceries');
  assert.equal(rows[1].out, 3500);
  assert.equal(rows[1].in, 0);
  assert.equal(rows[1].note, 'veg');
});

test('report totals', () => {
  const totals = reportTotals(reportRows(txs, categories));
  assert.deepEqual(totals, { in: 12000, out: 3500, net: 8500 });
});

test('empty report totals are zero', () => {
  assert.deepEqual(reportTotals([]), { in: 0, out: 0, net: 0 });
});

test('export file names are stamped', () => {
  const d = new Date(2026, 11, 10);
  assert.equal(exportFileName('report', 'pdf', d), 'Cashbook-report-2026-12-10.pdf');
  assert.equal(exportFileName('backup', 'json', d), 'Cashbook-backup-2026-12-10.json');
});
