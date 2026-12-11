// Pure Liabilities & Receivables math. No DOM, no database, so node tests can
// check every number. A debt record never changes an account balance on its
// own; only the settlement transactions it creates move money.

import { formatNumber } from './format.js';

export const DEBT_KINDS = ['payable', 'receivable'];

export const KIND_META = {
  payable: {
    label: 'Payable',
    plural: 'Payables',
    owner: 'You owe',
    category: 'Debt Repayment',
    txType: 'expense',
    action: 'Record payment',
    verb: 'pay',
    preposition: 'to',
  },
  receivable: {
    label: 'Receivable',
    plural: 'Receivables',
    owner: 'Owed to you',
    category: 'Loan Recovery',
    txType: 'income',
    action: 'Record received',
    verb: 'collect',
    preposition: 'from',
  },
};

export function categoryFor(kind) {
  return KIND_META[kind].category;
}

export function txTypeFor(kind) {
  return KIND_META[kind].txType;
}

export function paidOf(record) {
  return (record.payments || []).reduce((total, p) => total + Math.max(0, Number(p.amount) || 0), 0);
}

// Original, paid, remaining and the status derived from them.
// status: 'open' | 'partial' | 'settled'
export function debtInfo(record) {
  const amount = Math.max(0, Math.round(Number(record.amount) || 0));
  const paid = Math.min(amount, paidOf(record));
  const remaining = Math.max(0, amount - paid);
  let status = 'open';
  if (amount > 0 && remaining === 0) status = 'settled';
  else if (paid > 0) status = 'partial';
  return { amount, paid, remaining, status, settled: status === 'settled' };
}

// Wording differs by side: Paid vs Received, Unpaid vs Not Received.
export function statusLabel(kind, status) {
  if (kind === 'payable') {
    if (status === 'settled') return 'Paid';
    if (status === 'partial') return 'Partially Paid';
    return 'Unpaid';
  }
  if (status === 'settled') return 'Received';
  if (status === 'partial') return 'Partially Received';
  return 'Not Received';
}

// Totals for the two summary cards. Outstanding = remaining, not the original
// amount, so partial settlements immediately lower the total.
export function summarizeDebts(records) {
  const summary = {
    payable: { outstanding: 0, original: 0, paid: 0, openCount: 0, overdueCount: 0 },
    receivable: { outstanding: 0, original: 0, paid: 0, openCount: 0, overdueCount: 0 },
  };
  for (const record of records) {
    const kind = record.kind;
    if (!summary[kind]) continue;
    const info = debtInfo(record);
    summary[kind].original += info.amount;
    summary[kind].paid += info.paid;
    summary[kind].outstanding += info.remaining;
    if (info.remaining > 0) {
      summary[kind].openCount += 1;
      if (isOverdue(record)) summary[kind].overdueCount += 1;
    }
  }
  return summary;
}

export function todayStr(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function parseDay(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(y, m - 1, d);
}

function startOfDay(value) {
  const d = value instanceof Date ? value : new Date(value);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// Positive = the date is still ahead, negative = how many days late.
export function daysFromToday(dateStr, today = todayStr()) {
  if (!dateStr) return null;
  const diff = startOfDay(parseDay(dateStr)) - startOfDay(parseDay(today));
  return Math.round(diff / 86400000);
}

export function overdueDays(record, today = todayStr()) {
  if (!record.dueDate) return 0;
  const days = daysFromToday(record.dueDate, today);
  return days === null ? 0 : Math.max(0, -days);
}

export function isOverdue(record, today = todayStr()) {
  if (!record.dueDate) return false;
  if (debtInfo(record).remaining <= 0) return false;
  return daysFromToday(record.dueDate, today) < 0;
}

export function isDueToday(record, today = todayStr()) {
  if (!record.dueDate) return false;
  if (debtInfo(record).remaining <= 0) return false;
  return record.dueDate === today;
}

// Short label used on the record row and in the detail sheet.
export function dueLabel(record, today = todayStr()) {
  if (!record.dueDate) return 'No due date';
  const days = daysFromToday(record.dueDate, today);
  if (days === 0) return 'Due today';
  if (days === null) return 'No due date';
  if (days > 0) return `Due in ${days} day${days === 1 ? '' : 's'}`;
  const late = -days;
  return `${late} day${late === 1 ? '' : 's'} overdue`;
}

const FILTERS = ['all', 'outstanding', 'partial', 'settled', 'due-today', 'overdue'];

// Filter one side of the ledger. `status` is one of FILTERS.
export function filterDebts(records, { kind, status = 'all', query = '', today = todayStr() } = {}) {
  const needle = String(query).trim().toLowerCase();
  return records.filter((record) => {
    if (kind && record.kind !== kind) return false;
    if (needle && !`${record.person} ${record.note || ''}`.toLowerCase().includes(needle)) return false;
    const info = debtInfo(record);
    if (status === 'outstanding') return info.remaining > 0;
    if (status === 'partial') return info.status === 'partial';
    if (status === 'settled') return info.status === 'settled';
    if (status === 'due-today') return isDueToday(record, today);
    if (status === 'overdue') return isOverdue(record, today);
    return true;
  });
}

export function isKnownFilter(status) {
  return FILTERS.includes(status);
}

// Date order: settled records sink to the bottom, the rest come soonest-due
// first (no due date last), newest first when the dates match.
export function sortDebts(records) {
  const weight = (record) => {
    const info = debtInfo(record);
    if (info.settled) return [2, 0];
    if (!record.dueDate) return [1, 0];
    return [0, parseDay(record.dueDate).getTime()];
  };
  return records.slice().sort((a, b) => {
    const wa = weight(a);
    const wb = weight(b);
    if (wa[0] !== wb[0]) return wa[0] - wb[0];
    if (wa[1] !== wb[1]) return wa[1] - wb[1];
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

// Returns an error message for an invalid settlement, or null.
export function paymentError(record, rawAmount) {
  const text = String(rawAmount ?? '').trim();
  if (!text || !/^\d+$/.test(text)) return 'Enter a whole amount greater than 0';
  const amount = Number(text);
  const info = debtInfo(record);
  if (info.remaining <= 0) return 'This record is already settled';
  if (amount <= 0) return 'Enter a whole amount greater than 0';
  if (amount > info.remaining) return `Only Rs ${formatNumber(info.remaining)} is remaining`;
  return null;
}

// Stable 31-bit id for Android notifications, so rescheduling replaces the
// previous notification instead of stacking duplicates.
export function notificationIdFor(recordId) {
  let hash = 2166136261;
  const text = String(recordId);
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 2147483647 + 1;
}

function reminderTitle(kind, person, overdue) {
  if (kind === 'payable') return overdue ? `Overdue: pay ${person}` : `Payment to ${person}`;
  return overdue ? `Overdue: collect from ${person}` : `Collection from ${person}`;
}

export function reminderBody(record, overdue = 0) {
  const info = debtInfo(record);
  const amount = `Rs ${formatNumber(info.remaining)}`;
  if (overdue <= 0) {
    return record.kind === 'payable'
      ? `Today you need to pay ${amount} to ${record.person}.`
      : `Today you need to collect ${amount} from ${record.person}.`;
  }
  const days = `${overdue} day${overdue === 1 ? '' : 's'}`;
  return record.kind === 'payable'
    ? `${amount} to ${record.person} is ${days} overdue.`
    : `${amount} from ${record.person} is ${days} overdue.`;
}

// Alarms for one record: the due day plus the next 7 days (overdue follow-ups),
// all at the user's reminder time. Times already in the past are skipped, so
// opening the app does not fire an immediate catch-up notification.
export function reminderPlan(record, time = '09:00', now = Date.now()) {
  const info = debtInfo(record);
  if (!record.dueDate || info.remaining <= 0) return [];
  const [hh, mm] = String(time).split(':').map(Number);
  const hour = Number.isFinite(hh) ? hh : 9;
  const minute = Number.isFinite(mm) ? mm : 0;
  const due = parseDay(record.dueDate);
  const today = startOfDay(new Date(now));
  const start = due.getTime() < today.getTime() ? today : due;
  const notificationId = notificationIdFor(record.id);
  const plan = [];
  for (let offset = 0; offset < 8; offset++) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset, hour, minute, 0, 0);
    if (day.getTime() <= now) continue;
    const overdue = Math.max(0, Math.round((startOfDay(day) - due) / 86400000));
    plan.push({
      key: `${record.id}:${offset}`,
      notificationId,
      recordId: record.id,
      at: day.getTime(),
      title: reminderTitle(record.kind, record.person, overdue > 0),
      body: reminderBody(record, overdue),
    });
  }
  return plan;
}

// A record is only valid to save when the person and amount are real.
export function validateDebtInput({ person, amount }) {
  if (!String(person ?? '').trim()) return 'Enter the person\'s name';
  const text = String(amount ?? '').trim();
  if (!text || !/^\d+$/.test(text)) return 'Enter a whole amount greater than 0';
  if (Number(text) <= 0) return 'Enter a whole amount greater than 0';
  return null;
}
