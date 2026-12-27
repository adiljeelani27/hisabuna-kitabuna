// Node tests for the automatic monthly report helpers: month ranges, due
// moment, file names, data signatures, pending months and Settings labels.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REPORT_HOUR, monthKeyOf, previousMonthKey, lastDayOfMonth, monthRange,
  autoReportFileName, dueDateTime, isReportDue, latestDueMonth,
  reportSignature, pendingReportMonths, lastAutoReportLabel,
} from '../www/js/monthly-report.js';

const tx = (id, date, amount = 500, extra = {}) => ({
  id, type: 'expense', amount, date, account: 'Cash', createdAt: 1,
  categoryId: 'c1', note: '', ...extra,
});
const baseState = () => ({
  appName: 'Cashbook',
  accounts: ['Cash', 'Bank'],
  categories: [{ id: 'c1', name: 'Groceries' }, { id: 'c2', name: 'Salary' }],
  transactions: [
    tx('a1', '2026-11-10', 300),
    tx('a2', '2026-12-05', 500),
  ],
});

test('month keys, previous month and month ranges handle year boundaries and leap years', () => {
  assert.equal(monthKeyOf(new Date(2026, 11, 26)), '2026-12');
  assert.equal(monthKeyOf(new Date(2026, 0, 1)), '2026-01');
  assert.equal(previousMonthKey('2026-01'), '2025-12');
  assert.equal(previousMonthKey('2026-03'), '2026-02');
  assert.equal(previousMonthKey('bad'), '');
  assert.equal(lastDayOfMonth('2026-02'), 28);
  assert.equal(lastDayOfMonth('2028-02'), 29);
  assert.equal(lastDayOfMonth('2026-04'), 30);
  assert.equal(lastDayOfMonth('2026-12'), 31);
  assert.equal(lastDayOfMonth('bad'), 0);
  assert.deepEqual(monthRange('2026-02'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(monthRange('2028-02'), { from: '2028-02-01', to: '2028-02-29' });
  assert.deepEqual(monthRange('2026-12'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(monthRange(''), { from: '', to: '' });
  assert.equal(autoReportFileName('2026-11'), 'Report-2026-11.pdf');
});

test('due moment is 9 PM on the last day of the month', () => {
  const due = dueDateTime('2026-11');
  assert.equal(REPORT_HOUR, 21);
  assert.equal(due.getFullYear(), 2026);
  assert.equal(due.getMonth(), 10);
  assert.equal(due.getDate(), 30);
  assert.equal(due.getHours(), 21);
  assert.equal(due.getMinutes(), 0);
  assert.equal(isReportDue('2026-11', new Date(2026, 10, 30, 20, 59)), false);
  assert.equal(isReportDue('2026-11', new Date(2026, 10, 30, 21, 0)), true);
  assert.equal(isReportDue('bad', new Date(2026, 10, 30, 21, 0)), false);
});

test('latestDueMonth flips at the last-day evening and rolls the year', () => {
  assert.equal(latestDueMonth(new Date(2026, 11, 1, 10, 0)), '2026-11');
  assert.equal(latestDueMonth(new Date(2026, 11, 31, 20, 59)), '2026-11');
  assert.equal(latestDueMonth(new Date(2026, 11, 31, 21, 0)), '2026-12');
  assert.equal(latestDueMonth(new Date(2027, 0, 1, 8, 0)), '2026-12');
  assert.equal(latestDueMonth(new Date(2026, 2, 1, 9, 0)), '2026-02');
  assert.equal(latestDueMonth(new Date(2028, 2, 1, 9, 0)), '2028-02');
});

test('reportSignature ignores other months and changes with real data edits', () => {
  const state = baseState();
  const nov = reportSignature('2026-11', state);
  assert.match(nov, /^[0-9a-f]{8}-\d+$/);
  assert.equal(reportSignature('2026-11', baseState()), nov);

  // Changes in another month do not touch November's signature.
  const otherMonth = baseState();
  otherMonth.transactions[1].amount = 999;
  assert.equal(reportSignature('2026-11', otherMonth), nov);

  const amount = baseState();
  amount.transactions[0].amount = 350;
  assert.notEqual(reportSignature('2026-11', amount), nov);

  const note = baseState();
  note.transactions[0].note = 'edited';
  assert.notEqual(reportSignature('2026-11', note), nov);

  const lateEntry = baseState();
  lateEntry.transactions.push(tx('late', '2026-11-29', 120));
  assert.notEqual(reportSignature('2026-11', lateEntry), nov);

  const category = baseState();
  category.categories[0].name = 'Food';
  assert.notEqual(reportSignature('2026-11', category), nov);

  const account = baseState();
  account.accounts = ['Cash', 'Wallet'];
  assert.notEqual(reportSignature('2026-11', account), nov);

  const appName = baseState();
  appName.appName = 'My Ledger';
  assert.notEqual(reportSignature('2026-11', appName), nov);
});

test('pendingReportMonths lists missing months, skips up-to-date and disabled ones', () => {
  const state = baseState();
  const now = new Date(2026, 11, 1, 10, 0); // Dec 1 -> November is latest due.
  const settings = { enabled: true, signatures: {} };
  assert.deepEqual(pendingReportMonths(settings, state, now), [{ month: '2026-11', updated: false }]);

  const savedNov = { enabled: true, signatures: { '2026-11': reportSignature('2026-11', state) } };
  assert.deepEqual(pendingReportMonths(savedNov, state, now), []);

  assert.deepEqual(pendingReportMonths({ ...savedNov, enabled: false }, state, now), []);

  // December becomes due after 9 PM on Dec 31.
  const decDue = pendingReportMonths(savedNov, state, new Date(2026, 11, 31, 21, 30));
  assert.deepEqual(decDue, [{ month: '2026-12', updated: false }]);
});

test('pendingReportMonths regenerates only the changed auto-saved month', () => {
  const state = baseState();
  const signatures = {
    '2026-11': reportSignature('2026-11', state),
    '2026-12': reportSignature('2026-12', state),
  };
  const settings = { enabled: true, signatures };
  const jan = new Date(2027, 0, 2, 9, 0);

  // Late December entry updates December only.
  const decEdit = baseState();
  decEdit.transactions.push(tx('late-dec', '2026-12-30', 80));
  assert.deepEqual(pendingReportMonths(settings, decEdit, jan),
    [{ month: '2026-12', updated: true }]);

  // Late November entry updates November only.
  const novEdit = baseState();
  novEdit.transactions.push(tx('late-nov', '2026-11-30', 80));
  assert.deepEqual(pendingReportMonths(settings, novEdit, jan),
    [{ month: '2026-11', updated: true }]);

  // Future month keys and future months are never due.
  const future = { enabled: true, signatures: { '2027-02': 'x', 'bad': 'x' } };
  const res = pendingReportMonths(future, state, new Date(2026, 11, 15, 12, 0));
  assert.equal(res.some((r) => r.month === '2027-02'), false);
  assert.equal(res.some((r) => r.month === 'bad'), false);
});

test('lastAutoReportLabel shows Never or a readable date', () => {
  assert.equal(lastAutoReportLabel(null), 'Never');
  assert.equal(lastAutoReportLabel({}), 'Never');
  assert.equal(lastAutoReportLabel({ lastSavedAt: 0 }), 'Never');
  const stamp = new Date(2026, 11, 26, 14, 30).getTime();
  assert.equal(lastAutoReportLabel({ lastSavedAt: stamp }), '26 Dec 2026');
});
