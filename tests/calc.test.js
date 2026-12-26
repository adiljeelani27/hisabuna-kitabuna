// Node tests for the calculation module: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  summarize, byAccount, leftByAccount, inPeriod, filterPeriod, filterRange,
  monthlyComparison, sortNewestFirst, sortTransactions, resolveCategoryName, barWidths,
} from '../www/js/calc.js';

const tx = (type, amount, extra = {}) => ({
  id: extra.id || Math.random().toString(36),
  type, amount, date: '2026-12-08', account: 'Cash', categoryId: 'c1', ...extra,
});

test('income 12,000 and expense 11,500 gives balance 500, SPENT 96%, LEFT 4%', () => {
  const s = summarize([tx('income', 12000), tx('expense', 11500)]);
  assert.equal(s.balance, 500);
  assert.equal(s.in, 12000);
  assert.equal(s.out, 11500);
  assert.equal(s.net, 500);
  assert.equal(s.spentPct, 96);
  assert.equal(s.leftPct, 4);
});

test('no income means no percentage at all', () => {
  const s = summarize([tx('expense', 500)]);
  assert.equal(s.spentPct, null);
  assert.equal(s.leftPct, null);
  assert.equal(s.balance, -500);
});

test('expenses above income give LEFT 0%', () => {
  const s = summarize([tx('income', 1000), tx('expense', 2000)]);
  assert.equal(s.spentPct, 200);
  assert.equal(s.leftPct, 0);
});

test('empty list is all zeros', () => {
  const s = summarize([]);
  assert.deepEqual(s, { in: 0, out: 0, net: 0, balance: 0, spentPct: null, leftPct: null });
});

test('editing a transaction recalculates correctly', () => {
  const rows = [tx('income', 12000), tx('expense', 11500)];
  assert.equal(summarize(rows).balance, 500);
  rows[1] = { ...rows[1], amount: 2000 };
  assert.equal(summarize(rows).balance, 10000);
});

test('deleting a transaction recalculates correctly', () => {
  const rows = [tx('income', 12000), tx('expense', 11500)];
  assert.equal(summarize(rows.filter((_, i) => i !== 0)).balance, -11500);
});

test('deleting a category keeps its transactions as Uncategorized', () => {
  const categories = [{ id: 'c1', name: 'Groceries' }];
  assert.equal(resolveCategoryName('c1', categories), 'Groceries');
  assert.equal(resolveCategoryName('c1', []), 'Uncategorized');
});

test('bar widths follow spent and left, always 100 together', () => {
  assert.deepEqual(barWidths({ in: 12000, out: 11500 }), { spent: 96, left: 4 });
  assert.deepEqual(barWidths({ in: 1000, out: 2000 }), { spent: 100, left: 0 });
  assert.deepEqual(barWidths({ in: 0, out: 0 }), { spent: 0, left: 100 });
  assert.deepEqual(barWidths({ in: 0, out: 500 }), { spent: 100, left: 0 });
});

test('account balances are all-time and per account', () => {
  const txs = [
    tx('income', 1000, { account: 'Cash' }),
    tx('expense', 300, { account: 'Cash' }),
    tx('income', 500, { account: 'Bank' }),
  ];
  const b = byAccount(txs, ['Cash', 'Bank', 'Easypaisa']);
  assert.equal(b.Cash, 700);
  assert.equal(b.Bank, 500);
  assert.equal(b.Easypaisa, 0);
  assert.equal(Object.keys(b).length, 3);
});

test('an account only used by older transactions is still listed', () => {
  const b = byAccount([tx('income', 500, { account: 'HBL' })], ['Cash']);
  assert.deepEqual(Object.keys(b), ['Cash', 'HBL']);
  assert.equal(b.HBL, 500);
});

test('Left follows the running income envelope in date order per account', () => {
  const rows = [
    tx('expense', 300, { account: 'Cash', date: '2026-12-02', createdAt: 2 }),
    tx('income', 1000, { account: 'Cash', date: '2026-12-01', createdAt: 1 }),
    tx('expense', 200, { account: 'Cash', date: '2026-12-03', createdAt: 3 }),
    tx('income', 500, { account: 'Bank', date: '2026-12-01', createdAt: 1 }),
  ];
  const snapshot = rows.map((row) => row.id);
  const left = leftByAccount(rows, ['Cash', 'Bank', 'Wallet']);
  assert.deepEqual(left.Cash, { left: 500, lastIncome: 1000, spentSince: 500, hasIncome: true });
  assert.deepEqual(left.Bank, { left: 500, lastIncome: 500, spentSince: 0, hasIncome: true });
  assert.deepEqual(left.Wallet, { left: 0, lastIncome: 0, spentSince: 0, hasIncome: false });
  assert.deepEqual(rows.map((row) => row.id), snapshot, 'input order is untouched');
});

test('Left walks same-day entries by createdAt', () => {
  const rows = [
    tx('expense', 100, { id: 'late', date: '2026-12-01', createdAt: 20 }),
    tx('income', 100, { id: 'early', date: '2026-12-01', createdAt: 10 }),
  ];
  assert.deepEqual(leftByAccount(rows).Cash, { left: 0, lastIncome: 100, spentSince: 100, hasIncome: true });
});

test('expenses before any income keep hasIncome false', () => {
  const info = leftByAccount([tx('expense', 300, { account: 'Cash' })]).Cash;
  assert.deepEqual(info, { left: -300, lastIncome: 0, spentSince: 300, hasIncome: false });
});

test('Left goes negative when overspent and resets on the next income', () => {
  const rows = [
    tx('income', 1000, { createdAt: 1 }),
    tx('expense', 1500, { createdAt: 2 }),
  ];
  const over = leftByAccount(rows).Cash;
  assert.deepEqual(over, { left: -500, lastIncome: 1000, spentSince: 1500, hasIncome: true });
  assert.equal(byAccount(rows).Cash, -500, 'all-time balance is unchanged');
  const reset = leftByAccount([...rows, tx('income', 200, { createdAt: 3 })]).Cash;
  assert.deepEqual(reset, { left: 200, lastIncome: 200, spentSince: 0, hasIncome: true });
});

test('period filter: day, week, month, year, all', () => {
  const ref = new Date(2026, 11, 10); // Thursday 10 Dec 2026
  assert.equal(inPeriod('2026-12-10', 'day', ref), true);
  assert.equal(inPeriod('2026-12-09', 'day', ref), false);
  // week starts Monday 7 Dec
  assert.equal(inPeriod('2026-12-07', 'week', ref), true);
  assert.equal(inPeriod('2026-12-06', 'week', ref), false);
  assert.equal(inPeriod('2026-12-31', 'month', ref), true);
  assert.equal(inPeriod('2026-11-30', 'month', ref), false);
  assert.equal(inPeriod('2026-01-01', 'year', ref), true);
  assert.equal(inPeriod('2025-12-31', 'year', ref), false);
  assert.equal(inPeriod('2020-01-01', 'all', ref), true);
  const txs = [tx('income', 1, { date: '2026-12-10' }), tx('income', 1, { date: '2026-12-01' })];
  assert.equal(filterPeriod(txs, 'day', ref).length, 1);
  assert.equal(filterPeriod(txs, 'month', ref).length, 2);
});

test('date range filter includes both ends', () => {
  const rows = [
    tx('income', 1, { id: 'a', date: '2026-12-01' }),
    tx('income', 1, { id: 'b', date: '2026-12-05' }),
    tx('income', 1, { id: 'c', date: '2026-12-10' }),
    tx('income', 1, { id: 'd', date: '2026-12-15' }),
  ];
  assert.deepEqual(filterRange(rows, '2026-12-05', '2026-12-10').map((t) => t.id), ['b', 'c']);
  assert.deepEqual(filterRange(rows, '2026-12-05', '2026-12-05').map((t) => t.id), ['b']);
  assert.deepEqual(filterRange(rows, '2026-12-20', '2026-12-25'), []);
  assert.deepEqual(filterRange(rows, '', '2026-12-10'), []);
});

test('six month comparison is oldest first and sums per month', () => {
  const ref = new Date(2026, 11, 10);
  const rows = [
    tx('income', 100, { date: '2026-07-02' }),
    tx('expense', 40, { date: '2026-07-05' }),
    tx('income', 200, { date: '2026-12-01' }),
    tx('income', 999, { date: '2026-01-01' }), // outside the window
  ];
  const m = monthlyComparison(rows, ref, 6);
  assert.equal(m.length, 6);
  assert.equal(m[0].key, '2026-07');
  assert.equal(m[0].in, 100);
  assert.equal(m[0].out, 40);
  assert.equal(m[5].key, '2026-12');
  assert.equal(m[5].in, 200);
  assert.equal(m.reduce((a, b) => a + b.in, 0), 300);
});

test('newest first sort', () => {
  const rows = [
    tx('income', 1, { date: '2026-12-01', createdAt: 1 }),
    tx('income', 2, { date: '2026-12-08', createdAt: 2 }),
    tx('income', 3, { date: '2026-12-08', createdAt: 3 }),
  ];
  assert.deepEqual(sortNewestFirst(rows).map((t) => t.amount), [3, 2, 1]);
});

test('date sort defaults to newest first and can run oldest first', () => {
  const rows = [
    tx('income', 1, { id: 'old', date: '2026-12-01', createdAt: 1 }),
    tx('income', 2, { id: 'new', date: '2026-12-08', createdAt: 2 }),
  ];
  assert.deepEqual(sortTransactions(rows).map((t) => t.id), ['new', 'old']);
  assert.deepEqual(sortTransactions(rows, { key: 'date', dir: 'asc' }).map((t) => t.id), ['old', 'new']);
});

test('amount, type, account and category sorts keep the newest-first tie-break', () => {
  const rows = [
    tx('income', 500, { id: 'a', date: '2026-12-01', account: 'Bank', categoryId: 'c1' }),
    tx('expense', 900, { id: 'b', date: '2026-12-03', account: 'Cash', categoryId: 'c2' }),
    tx('income', 900, { id: 'c', date: '2026-12-05', account: 'Easypaisa', categoryId: 'c1' }),
  ];
  const categories = [{ id: 'c1', name: 'Salary' }, { id: 'c2', name: 'Food' }];
  assert.deepEqual(sortTransactions(rows, { key: 'amount', dir: 'desc' }).map((t) => t.id), ['c', 'b', 'a']);
  assert.deepEqual(sortTransactions(rows, { key: 'amount', dir: 'asc' }).map((t) => t.id), ['a', 'c', 'b']);
  assert.deepEqual(sortTransactions(rows, { key: 'type', dir: 'asc' }).map((t) => t.id), ['c', 'a', 'b']);
  assert.deepEqual(sortTransactions(rows, { key: 'type', dir: 'desc' }).map((t) => t.id), ['b', 'c', 'a']);
  assert.deepEqual(
    sortTransactions(rows, { key: 'account', account: 'Easypaisa' }, { accounts: ['Cash', 'Bank', 'Easypaisa'] }).map((t) => t.id),
    ['c', 'b', 'a'],
  );
  assert.deepEqual(sortTransactions(rows, { key: 'category', dir: 'asc' }, { categories }).map((t) => t.id), ['b', 'c', 'a']);
});
