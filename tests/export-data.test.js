// Node tests for the export data builders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  reportRows, reportTotals, exportFileName, reportFileName, defaultExportRange, rangeError,
} from '../www/js/export/data.js';
import { formatDateFull, formatDateRange } from '../www/js/format.js';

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

test('range export file names carry both dates', () => {
  assert.equal(reportFileName('pdf', '2026-12-01', '2026-12-15'), 'Cashbook-report-2026-12-01_2026-12-15.pdf');
  assert.equal(reportFileName('xlsx', '2026-12-01', '2026-12-15'), 'Cashbook-report-2026-12-01_2026-12-15.xlsx');
});

test('default export range follows the reports period tab', () => {
  const ref = new Date(2026, 11, 15); // Tue 15 Dec 2026
  const rows = [{ date: '2026-11-20' }, { date: '2025-06-01' }, { date: '2026-12-14' }];
  assert.deepEqual(defaultExportRange('all', rows, ref), { from: '2025-06-01', to: '2026-12-15' });
  assert.deepEqual(defaultExportRange('all', [], ref), { from: '2026-12-15', to: '2026-12-15' });
  assert.deepEqual(defaultExportRange('day', rows, ref), { from: '2026-12-15', to: '2026-12-15' });
  assert.deepEqual(defaultExportRange('week', rows, ref), { from: '2026-12-14', to: '2026-12-15' });
  assert.deepEqual(defaultExportRange('month', rows, ref), { from: '2026-12-01', to: '2026-12-15' });
  assert.deepEqual(defaultExportRange('year', rows, ref), { from: '2026-01-01', to: '2026-12-15' });
  // a future-dated transaction never pushes From past today
  assert.deepEqual(defaultExportRange('all', [{ date: '2027-01-01' }], ref), { from: '2026-12-15', to: '2026-12-15' });
});

test('export range validation', () => {
  assert.equal(rangeError('', ''), 'Choose both dates');
  assert.equal(rangeError('2026-12-01', ''), 'Choose both dates');
  assert.equal(rangeError('', '2026-12-01'), 'Choose both dates');
  assert.equal(rangeError('2026-12-10', '2026-12-01'), 'From date must be on or before To date');
  assert.equal(rangeError('2026-12-01', '2026-12-01'), null);
  assert.equal(rangeError('2026-12-01', '2026-12-10'), null);
  assert.equal(rangeError('not-a-date', '2026-12-10'), 'Choose both dates');
});

test('date range labels', () => {
  assert.equal(formatDateFull('2026-12-05'), '05 Dec 2026');
  assert.equal(formatDateRange('2026-12-05', '2026-12-05'), '05 Dec 2026');
  assert.equal(formatDateRange('2026-12-01', '2026-12-15'), '01 Dec 2026 – 15 Dec 2026');
});
