// Pure Account Transfer validation and record shape. A transfer is one
// transaction row with type 'transfer': source in `account`, destination in
// `toAccount`, no category, and it never counts as income or expense.

export const TRANSFER_TYPE = 'transfer';

export function transferError({ from, to, amount, date } = {}) {
  const raw = String(amount ?? '').trim();
  const num = Number(raw);
  if (!raw || !Number.isFinite(num) || !Number.isInteger(num) || num <= 0) {
    return 'Enter a whole amount greater than 0';
  }
  if (!from || !to) return 'Pick both accounts';
  if (from === to) return 'From and To accounts must be different';
  if (!date) return 'Pick a date';
  return null;
}

export function makeTransfer({ from, to, amount, date, note = '' }) {
  return {
    type: TRANSFER_TYPE,
    amount: Math.round(Number(amount)),
    account: String(from ?? '').trim().slice(0, 24),
    toAccount: String(to ?? '').trim().slice(0, 24),
    date: String(date ?? ''),
    note: String(note ?? '').trim().slice(0, 120),
  };
}
