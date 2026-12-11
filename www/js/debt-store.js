// Database side of Liabilities & Receivables. Every real money movement is a
// normal transaction linked back to the record; creating or editing a debt
// never writes a transaction, so account balances stay untouched until money
// actually moves.

import { add, put, del, get, getAll, listCategories, batch } from './db.js';
import { debtInfo, paymentError, categoryFor, txTypeFor, KIND_META } from './debts.js';

function clean(text, max) {
  return String(text ?? '').trim().slice(0, max);
}

export async function listDebts() {
  const rows = await getAll('debts');
  return rows.map((row) => ({ ...row, payments: Array.isArray(row.payments) ? row.payments : [] }));
}

export function getDebt(id) {
  return get('debts', id);
}

export async function createDebt(input) {
  const now = Date.now();
  const record = {
    id: crypto.randomUUID(),
    kind: input.kind === 'receivable' ? 'receivable' : 'payable',
    person: clean(input.person, 60),
    amount: Math.round(Number(input.amount) || 0),
    date: input.date,
    dueDate: input.dueDate || '',
    note: clean(input.note, 200),
    reminder: input.reminder !== false,
    createdAt: now,
    updatedAt: now,
    payments: [],
  };
  await add('debts', record);
  return record;
}

export async function updateDebt(id, patch) {
  const current = await getDebt(id);
  if (!current) throw new Error('That record no longer exists');
  const info = debtInfo(current);
  if (patch.amount !== undefined && Math.round(Number(patch.amount)) < info.paid) {
    throw new Error(`Already paid Rs ${info.paid}; the amount cannot be smaller`);
  }
  const next = {
    ...current,
    ...patch,
    amount: patch.amount !== undefined ? Math.round(Number(patch.amount)) : current.amount,
    person: patch.person !== undefined ? clean(patch.person, 60) : current.person,
    note: patch.note !== undefined ? clean(patch.note, 200) : current.note,
    dueDate: patch.dueDate !== undefined ? (patch.dueDate || '') : current.dueDate,
    payments: current.payments || [],
    updatedAt: Date.now(),
  };
  await put('debts', next);
  return next;
}

// The two categories that keep loan money identifiable in reports.
// They are ordinary categories, created once and then reused by name on the
// correct side (settlements are expense/income transactions).
export async function ensureDebtCategory(kind) {
  const name = categoryFor(kind);
  const type = txTypeFor(kind);
  const categories = await listCategories();
  const found = categories.find((c) => c.type === type
    && c.name.trim().toLowerCase() === name.toLowerCase());
  if (found) return found;
  const created = { id: crypto.randomUUID(), name, type };
  await add('categories', created);
  return created;
}

// Records one payment (payable) or collection (receivable). Re-reads the
// record first so a stale sheet can never overpay or post twice.
export async function recordSettlement(debtId, { amount, account, date, note = '' }) {
  const current = await getDebt(debtId);
  if (!current) throw new Error('That record no longer exists');
  const error = paymentError(current, amount);
  if (error) throw new Error(error);
  const value = Number(amount);
  const category = await ensureDebtCategory(current.kind);
  const meta = KIND_META[current.kind];
  const createdAt = Date.now();
  const settlement = {
    id: crypto.randomUUID(),
    amount: value,
    account: account || 'Cash',
    date,
    note: clean(note, 120),
    createdAt,
    txId: crypto.randomUUID(),
  };
  const text = current.kind === 'payable'
    ? `Paid to ${current.person}`
    : `Received from ${current.person}`;
  const tx = {
    id: settlement.txId,
    type: txTypeFor(current.kind),
    amount: value,
    categoryId: category.id,
    account: settlement.account,
    date,
    note: settlement.note ? `${text} · ${settlement.note}` : text,
    createdAt,
    debtId: current.id,
    settlementId: settlement.id,
  };
  const next = {
    ...current,
    payments: [...(current.payments || []), settlement],
    updatedAt: createdAt,
  };
  // one IndexedDB transaction: the money movement and its history together
  await batch([
    { store: 'transactions', op: 'add', value: tx },
    { store: 'debts', op: 'put', value: next },
  ]);
  return { record: next, transaction: tx, meta };
}

// Undo one settlement: its transaction is removed in the same transaction, so
// the account balance goes back exactly as it was.
export async function removeSettlement(debtId, settlementId) {
  const current = await getDebt(debtId);
  if (!current) throw new Error('That record no longer exists');
  const settlement = (current.payments || []).find((p) => p.id === settlementId);
  if (!settlement) throw new Error('That payment is already gone');
  const next = {
    ...current,
    payments: current.payments.filter((p) => p.id !== settlementId),
    updatedAt: Date.now(),
  };
  const ops = [{ store: 'debts', op: 'put', value: next }];
  if (settlement.txId) {
    ops.push({ store: 'transactions', op: 'delete', key: settlement.txId });
  } else {
    const txs = await getAll('transactions');
    for (const tx of txs) {
      if (tx.settlementId === settlementId) ops.push({ store: 'transactions', op: 'delete', key: tx.id });
    }
  }
  await batch(ops);
  return next;
}

// Deleting a record also removes the transactions its settlements created,
// so no money movement is left behind without its history.
export async function deleteDebt(debtId) {
  const current = await getDebt(debtId);
  if (!current) return 0;
  const txs = await getAll('transactions');
  const linked = txs.filter((tx) => tx.debtId === debtId);
  const ops = [{ store: 'debts', op: 'delete', key: debtId }];
  for (const tx of linked) ops.push({ store: 'transactions', op: 'delete', key: tx.id });
  await batch(ops);
  return linked.length;
}

// Removes a single transaction without touching a debt (used if an old
// settlement lost its link).
export function deleteTransaction(id) {
  return del('transactions', id);
}
