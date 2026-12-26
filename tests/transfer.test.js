// Node tests for Account Transfer validation, balances, Left, reports, backup
// validation and export rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { transferError, makeTransfer } from '../www/js/transfer.js';
import {
  summarize, byAccount, leftByAccount, monthlyComparison, sortTransactions,
  displayCategoryName, filterRange,
} from '../www/js/calc.js';
import { withUsed } from '../www/js/accounts.js';
import { reportRows, reportTotals } from '../www/js/export/data.js';
import { validateBackup } from '../www/js/backup.js';

const tx = (type, amount, extra = {}) => ({
  id: extra.id || Math.random().toString(36),
  type, amount, date: '2026-12-08', account: 'Cash', createdAt: extra.createdAt || 1, ...extra,
});
const transfer = (amount, from, to, extra = {}) =>
  ({ id: extra.id || `t${amount}`, type: 'transfer', amount, account: from, toAccount: to,
    date: extra.date || '2026-12-08', createdAt: extra.createdAt || 2, note: extra.note || '' });

test('transfer validation: amount > 0 whole, both accounts and different accounts, date', () => {
  assert.equal(transferError({ from: 'Cash', to: 'Bank', amount: '500', date: '2026-12-08' }), null);
  assert.equal(transferError({ from: 'Cash', to: 'Bank', amount: '0', date: '2026-12-08' }), 'Enter a whole amount greater than 0');
  assert.equal(transferError({ from: 'Cash', to: 'Bank', amount: '-5', date: '2026-12-08' }), 'Enter a whole amount greater than 0');
  assert.equal(transferError({ from: 'Cash', to: 'Bank', amount: '10.5', date: '2026-12-08' }), 'Enter a whole amount greater than 0');
  assert.equal(transferError({ from: 'Cash', to: 'Bank', amount: '', date: '2026-12-08' }), 'Enter a whole amount greater than 0');
  assert.equal(transferError({ from: 'Cash', to: 'Cash', amount: '500', date: '2026-12-08' }), 'From and To accounts must be different');
  assert.equal(transferError({ from: 'Cash', to: '', amount: '500', date: '2026-12-08' }), 'Pick both accounts');
  assert.equal(transferError({ from: 'Cash', to: 'Bank', amount: '500', date: '' }), 'Pick a date');
});

test('makeTransfer stores one transfer row with source and destination', () => {
  assert.deepEqual(makeTransfer({ from: ' Cash ', to: 'Bank', amount: '2000', date: '2026-12-08', note: ' savings ' }), {
    type: 'transfer', amount: 2000, account: 'Cash', toAccount: 'Bank', date: '2026-12-08', note: 'savings',
  });
});

test('transfer moves account balances but never counts in IN, OUT or spent percent', () => {
  const rows = [
    tx('income', 5000, { account: 'Cash', createdAt: 1 }),
    tx('expense', 700, { account: 'Cash', createdAt: 2 }),
    tx('income', 1000, { account: 'Bank', createdAt: 3 }),
    transfer(2000, 'Cash', 'Bank', { createdAt: 4 }),
  ];
  const sum = summarize(rows);
  assert.deepEqual(
    { in: sum.in, out: sum.out, net: sum.net, balance: sum.balance, spentPct: sum.spentPct, leftPct: sum.leftPct },
    { in: 6000, out: 700, net: 5300, balance: 5300, spentPct: 12, leftPct: 88 },
  );
  const accounts = byAccount(rows, ['Cash', 'Bank']);
  assert.equal(accounts.Cash, 2300);
  assert.equal(accounts.Bank, 3000);
  assert.equal(accounts.Cash + accounts.Bank, 5300, 'total balance is unchanged by a transfer');
});

test('Left subtracts source and adds destination without touching lastIncome or spentSince', () => {
  const rows = [
    tx('income', 5000, { account: 'Cash', createdAt: 1 }),
    tx('expense', 700, { account: 'Cash', createdAt: 2 }),
    tx('income', 1000, { account: 'Bank', createdAt: 3 }),
    transfer(2000, 'Cash', 'Bank', { createdAt: 4 }),
  ];
  const left = leftByAccount(rows, ['Cash', 'Bank']);
  assert.deepEqual(left.Cash, { left: 2300, lastIncome: 5000, spentSince: 700, hasIncome: true });
  assert.deepEqual(left.Bank, { left: 3000, lastIncome: 1000, spentSince: 0, hasIncome: true });
});

test('Left creates destination state when it had no income yet and transfer is same-account no-op safe', () => {
  const rows = [
    tx('income', 1000, { account: 'Cash', createdAt: 1 }),
    transfer(300, 'Cash', 'Wallet', { createdAt: 2 }),
  ];
  const left = leftByAccount(rows, ['Cash']);
  assert.equal(left.Cash.left, 700);
  assert.equal(left.Wallet.left, 300);
  assert.equal(left.Wallet.lastIncome, 0);
  assert.equal(left.Wallet.spentSince, 0);
  assert.equal(left.Wallet.hasIncome, false);
  const same = byAccount([tx('income', 100, { account: 'Cash' }), transfer(50, 'Cash', 'Cash')], ['Cash']);
  assert.equal(same.Cash, 100);
});

test('monthly comparison ignores transfers', () => {
  const rows = [
    tx('income', 1000, { date: '2026-12-01' }),
    transfer(500, 'Cash', 'Bank', { date: '2026-12-02' }),
  ];
  const months = monthlyComparison(rows, new Date(2026, 11, 10), 6);
  assert.equal(months[5].in, 1000);
  assert.equal(months[5].out, 0);
  assert.equal(months[5].net, 1000);
});

test('transfer remains in period range and sorts with a Transfer label', () => {
  const rows = [transfer(500, 'Cash', 'Bank', { date: '2026-12-08' })];
  assert.equal(filterRange(rows, '2026-12-01', '2026-12-31').length, 1);
  assert.equal(displayCategoryName(rows[0], []), 'Transfer');
  assert.equal(sortTransactions(rows, { key: 'category', dir: 'asc' }, { categories: [] }).length, 1);
  const mixed = [
    tx('income', 100, { id: 'i', date: '2026-12-03' }),
    transfer(100, 'Cash', 'Bank', { id: 't', date: '2026-12-02' }),
    tx('expense', 100, { id: 'e', date: '2026-12-01' }),
  ];
  assert.deepEqual(sortTransactions(mixed, { key: 'type', dir: 'asc' }).map((r) => r.id), ['i', 'e', 't']);
});

test('withUsed includes both sides of a transfer', () => {
  const rows = [{ account: 'Cash', toAccount: 'HBL' }, { account: 'Bank' }];
  assert.deepEqual(withUsed(['Cash'], rows), ['Cash', 'HBL', 'Bank']);
});

test('report rows include Transfer with zero In/Out and unchanged totals', () => {
  const rows = [
    tx('income', 5000, { account: 'Cash', categoryId: 'c1', createdAt: 1 }),
    tx('expense', 700, { account: 'Cash', categoryId: 'c1', createdAt: 2 }),
    transfer(2000, 'Cash', 'Bank', { createdAt: 3, note: 'savings' }),
  ];
  const report = reportRows(rows, [{ id: 'c1', name: 'Groceries' }]);
  const row = report.find((r) => r.type === 'transfer');
  assert.equal(row.category, 'Transfer');
  assert.equal(row.account, 'Cash → Bank');
  assert.equal(row.from, 'Cash');
  assert.equal(row.to, 'Bank');
  assert.equal(row.in, 0);
  assert.equal(row.out, 0);
  assert.equal(row.amount, 2000);
  assert.equal(row.note, 'savings');
  assert.deepEqual(reportTotals(report), { in: 5000, out: 700, net: 4300 });
});

test('backup validation accepts old backups and transfers, rejects bad transfers', () => {
  const base = {
    app: 'cashbook', version: 1,
    data: {
      categories: [{ id: 'c1', name: 'Groceries' }],
      settings: [],
      transactions: [tx('income', 100, { id: 'old', categoryId: 'c1' })],
    },
  };
  assert.equal(validateBackup(base).transactions.length, 1);
  const withTransfer = {
    ...base,
    data: { ...base.data, transactions: [...base.data.transactions, transfer(50, 'Cash', 'Bank', { id: 'tr' })] },
  };
  assert.equal(validateBackup(withTransfer).transactions.length, 2);
  const bad = (row) => ({
    ...base,
    data: { ...base.data, transactions: [{ ...transfer(50, 'Cash', 'Bank', { id: 'tr' }), ...row }] },
  });
  assert.throws(() => validateBackup(bad({ toAccount: '' })), /invalid transfer|invalid transaction/);
  assert.throws(() => validateBackup(bad({ toAccount: 'Cash' })), /invalid transfer/);
  assert.throws(() => validateBackup(bad({ amount: 0 })), /invalid transaction/);
});
