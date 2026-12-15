// Node tests for the Liabilities & Receivables math: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  debtInfo, statusLabel, summarizeDebts, dueLabel, daysFromToday, isOverdue,
  isDueToday, filterDebts, sortDebts, paymentError, reminderPlan, reminderBody,
  notificationIdFor, validateDebtInput, categoryFor,
} from '../www/js/debts.js';

const record = (extra = {}) => ({
  id: extra.id || 'd1',
  kind: 'payable',
  person: 'Ahmed',
  amount: 5000,
  date: '2026-12-01',
  dueDate: '',
  createdAt: 1,
  payments: [],
  ...extra,
});

const pay = (amount, extra = {}) => ({ id: `p${amount}`, amount, account: 'Cash', date: '2026-12-02', createdAt: 2, ...extra });

test('an unpaid record has zero paid and the original remaining', () => {
  const info = debtInfo(record());
  assert.equal(info.paid, 0);
  assert.equal(info.remaining, 5000);
  assert.equal(info.status, 'open');
  assert.equal(statusLabel('payable', info.status), 'Unpaid');
});

test('partial payments add up and leave the right remaining', () => {
  const info = debtInfo(record({ payments: [pay(2000), pay(500)] }));
  assert.equal(info.paid, 2500);
  assert.equal(info.remaining, 2500);
  assert.equal(info.status, 'partial');
  assert.equal(statusLabel('payable', 'partial'), 'Partially Paid');
  assert.equal(statusLabel('receivable', 'partial'), 'Partially Received');
});

test('reaching the amount settles automatically; overpayment never goes negative', () => {
  const info = debtInfo(record({ payments: [pay(3000), pay(2500)] }));
  assert.equal(info.paid, 5000);
  assert.equal(info.remaining, 0);
  assert.equal(info.status, 'settled');
  assert.equal(info.settled, true);
  assert.equal(statusLabel('payable', 'settled'), 'Paid');
  assert.equal(statusLabel('receivable', 'settled'), 'Received');
  assert.equal(statusLabel('receivable', 'open'), 'Not Received');
});

test('summary totals only outstanding money, sides stay separate', () => {
  const records = [
    record({ id: 'a', amount: 5000, payments: [pay(2000)] }),
    record({ id: 'b', amount: 1000 }),
    record({ id: 'c', kind: 'receivable', person: 'Ali', amount: 3000, payments: [pay(3000)] }),
    record({ id: 'd', kind: 'receivable', person: 'Sara', amount: 4000 }),
  ];
  const s = summarizeDebts(records);
  assert.equal(s.payable.outstanding, 4000);
  assert.equal(s.receivable.outstanding, 4000);
  assert.equal(s.payable.original, 6000);
  assert.equal(s.payable.paid, 2000);
  assert.equal(s.payable.openCount, 2);
  assert.equal(s.receivable.openCount, 1);
});

test('due labels cover today, future and overdue days', () => {
  const today = '2026-12-11';
  assert.equal(daysFromToday('2026-12-11', today), 0);
  assert.equal(daysFromToday('2026-12-15', today), 4);
  assert.equal(dueLabel(record({ dueDate: '2026-12-11' }), today), 'Due today');
  assert.equal(dueLabel(record({ dueDate: '2026-12-14' }), today), 'Due in 3 days');
  assert.equal(dueLabel(record({ dueDate: '2026-12-09' }), today), '2 days overdue');
  assert.equal(dueLabel(record({ dueDate: '2026-12-10' }), today), '1 day overdue');
  assert.equal(dueLabel(record()), 'No due date');
  assert.equal(isOverdue(record({ dueDate: '2026-12-01' }), today), true);
  assert.equal(isDueToday(record({ dueDate: today }), today), true);
});

test('settled records are never overdue or due today', () => {
  const settled = record({ dueDate: '2026-12-01', payments: [pay(5000)] });
  assert.equal(isOverdue(settled, '2026-12-11'), false);
  assert.equal(isDueToday(settled, '2026-12-11'), false);
});

test('filters: partial, completed, due today, overdue, and both sides', () => {
  const today = '2026-12-11';
  const records = [
    record({ id: 'open', person: 'Ali' }),
    record({ id: 'part', payments: [pay(100)] }),
    record({ id: 'done', payments: [pay(5000)] }),
    record({ id: 'today', dueDate: today }),
    record({ id: 'late', dueDate: '2026-12-01' }),
    record({ id: 'other', kind: 'receivable', person: 'Sara' }),
  ];
  const ids = (status) => filterDebts(records, { kind: 'payable', status, today }).map((r) => r.id);
  assert.deepEqual(ids('all').sort(), ['done', 'late', 'open', 'part', 'today']);
  assert.deepEqual(ids('partial'), ['part']);
  assert.deepEqual(ids('settled'), ['done']);
  assert.deepEqual(ids('due-today'), ['today']);
  assert.deepEqual(ids('overdue'), ['late']);
  assert.deepEqual(filterDebts(records, { kind: 'receivable', status: 'all', today }).map((r) => r.id), ['other']);
  assert.deepEqual(
    filterDebts(records, { kind: 'all', status: 'all', today }).map((r) => r.id).sort(),
    ['done', 'late', 'open', 'other', 'part', 'today'],
  );
});

test('search matches the person name, case-insensitively', () => {
  const records = [record({ id: 'a', person: 'Ahmed Raza' }), record({ id: 'b', person: 'Ali' })];
  const found = filterDebts(records, { kind: 'payable', query: 'ahmed' });
  assert.deepEqual(found.map((r) => r.id), ['a']);
});

test('default sort is chronological newest first; settling never moves a row', () => {
  const records = [
    record({ id: 'old', date: '2026-12-01', createdAt: 1 }),
    record({ id: 'mid', date: '2026-12-02', createdAt: 2 }),
    record({ id: 'new', date: '2026-12-03', createdAt: 3 }),
  ];
  assert.deepEqual(sortDebts(records).map((r) => r.id), ['new', 'mid', 'old']);
  assert.deepEqual(sortDebts(records, { key: 'date', dir: 'asc' }).map((r) => r.id), ['old', 'mid', 'new']);

  const settled = records.map((r) => (r.id === 'mid' ? { ...r, payments: [pay(5000)] } : r));
  assert.deepEqual(sortDebts(settled).map((r) => r.id), ['new', 'mid', 'old']);
});

test('amount, type, status, due and name sorts each keep a date tie-break', () => {
  const records = [
    record({ id: 'a', kind: 'payable', person: 'Zara', amount: 100, date: '2026-12-01', createdAt: 1, dueDate: '2026-12-20' }),
    record({ id: 'b', kind: 'receivable', person: 'Ahmed', amount: 900, date: '2026-12-02', createdAt: 2 }),
    record({ id: 'c', kind: 'payable', person: 'Bilal', amount: 500, date: '2026-12-03', createdAt: 3, dueDate: '2026-12-10', payments: [pay(500)] }),
  ];
  assert.deepEqual(sortDebts(records, { key: 'amount', dir: 'desc' }).map((r) => r.id), ['b', 'c', 'a']);
  assert.deepEqual(sortDebts(records, { key: 'amount', dir: 'asc' }).map((r) => r.id), ['a', 'c', 'b']);
  assert.deepEqual(sortDebts(records, { key: 'type', dir: 'asc' }).map((r) => r.id), ['c', 'a', 'b']);
  assert.deepEqual(sortDebts(records, { key: 'type', dir: 'desc' }).map((r) => r.id), ['b', 'c', 'a']);
  assert.deepEqual(sortDebts(records, { key: 'status', dir: 'asc' }).map((r) => r.id), ['b', 'a', 'c']);
  assert.deepEqual(sortDebts(records, { key: 'status', dir: 'desc' }).map((r) => r.id), ['c', 'b', 'a']);
  assert.deepEqual(sortDebts(records, { key: 'due', dir: 'asc' }).map((r) => r.id), ['c', 'a', 'b']);
  assert.deepEqual(sortDebts(records, { key: 'due', dir: 'desc' }).map((r) => r.id), ['a', 'c', 'b']);
  assert.deepEqual(sortDebts(records, { key: 'name', dir: 'asc' }).map((r) => r.id), ['b', 'c', 'a']);
  assert.deepEqual(sortDebts(records, { key: 'name', dir: 'desc' }).map((r) => r.id), ['a', 'c', 'b']);
});

test('payment validation rejects blanks, decimals, zero, overpay and settled', () => {
  const open = record();
  assert.equal(paymentError(open, ''), 'Enter a whole amount greater than 0');
  assert.equal(paymentError(open, '12.5'), 'Enter a whole amount greater than 0');
  assert.equal(paymentError(open, '0'), 'Enter a whole amount greater than 0');
  assert.equal(paymentError(open, '0'), 'Enter a whole amount greater than 0');
  assert.match(paymentError(open, '6000'), /Only Rs 5,000 is remaining/);
  assert.equal(paymentError(open, '5000'), null);
  assert.equal(paymentError(record({ payments: [pay(5000)] }), '1'), 'This record is already settled');
});

test('debt input validation needs a person and a positive whole amount', () => {
  assert.equal(validateDebtInput({ person: '', amount: '100' }), 'Enter the person\'s name');
  assert.equal(validateDebtInput({ person: 'Ali', amount: '0' }), 'Enter a whole amount greater than 0');
  assert.equal(validateDebtInput({ person: 'Ali', amount: '100' }), null);
});

test('categories keep loan money identifiable in reports', () => {
  assert.equal(categoryFor('payable'), 'Debt Repayment');
  assert.equal(categoryFor('receivable'), 'Loan Recovery');
});

test('notification ids are stable, positive and different per record', () => {
  const a = notificationIdFor('debt-a');
  assert.equal(a, notificationIdFor('debt-a'));
  assert.notEqual(a, notificationIdFor('debt-b'));
  assert.ok(a > 0);
});

test('reminder plan schedules the due day and a week of overdue follow-ups', () => {
  // 11 Dec 2026, 08:00 local; due today at 9:00 -> 8 alarms from today.
  const now = new Date(2026, 11, 11, 8, 0).getTime();
  const plan = reminderPlan(record({ dueDate: '2026-12-11' }), '09:00', now);
  assert.equal(plan.length, 8);
  assert.equal(new Date(plan[0].at).getDate(), 11);
  assert.equal(new Date(plan[0].at).getHours(), 9);
  assert.match(plan[0].body, /^Today you need to pay Rs 5,000 to Ahmed\.$/);
  assert.equal(new Date(plan[1].at).getDate(), 12);
  assert.match(plan[1].body, /^Rs 5,000 to Ahmed is 1 day overdue\.$/);
  assert.equal(plan[7].key, 'd1:7');
});

test('overdue reminders start tomorrow and use the remaining amount', () => {
  const now = new Date(2026, 11, 11, 10, 0).getTime();
  const plan = reminderPlan(record({ dueDate: '2026-12-01', payments: [pay(2000)] }), '09:00', now);
  assert.equal(plan.length, 7);
  assert.equal(new Date(plan[0].at).getDate(), 12);
  assert.match(plan[0].body, /^Rs 3,000 to Ahmed is 11 days overdue\.$/);
});

test('a settled or undated record gets no reminders', () => {
  const now = new Date(2026, 11, 11, 8, 0).getTime();
  assert.deepEqual(reminderPlan(record({ dueDate: '2026-12-12', payments: [pay(5000)] }), '09:00', now), []);
  assert.deepEqual(reminderPlan(record(), '09:00', now), []);
});

test('a reminder time already past today is skipped, not fired late', () => {
  const now = new Date(2026, 11, 11, 10, 0).getTime();
  const plan = reminderPlan(record({ dueDate: '2026-12-11' }), '09:00', now);
  assert.equal(new Date(plan[0].at).getDate(), 12);
});

test('receivable wording says collect, both for today and overdue', () => {
  const today = reminderBody(record({ kind: 'receivable', person: 'Ali' }), 0);
  assert.equal(today, 'Today you need to collect Rs 5,000 from Ali.');
  const late = reminderBody(record({ kind: 'receivable', person: 'Ali' }), 3);
  assert.equal(late, 'Rs 5,000 from Ali is 3 days overdue.');
});
