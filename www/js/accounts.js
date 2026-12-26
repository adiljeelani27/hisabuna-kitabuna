// Account names are a setting, not a fixed list. Cash is always the default and
// always first; every other name belongs to the user.

import { getSetting, put, setSetting } from './db.js';

export const DEFAULT_ACCOUNTS = ['Cash'];
const KEY = 'accounts';

function clean(names) {
  const list = [];
  for (const name of names) {
    const trimmed = String(name ?? '').trim().slice(0, 24);
    if (trimmed && !list.includes(trimmed)) list.push(trimmed);
  }
  if (!list.includes('Cash')) list.unshift('Cash');
  return list;
}

export async function listAccounts() {
  const stored = await getSetting(KEY, null);
  return clean(Array.isArray(stored) ? stored : DEFAULT_ACCOUNTS);
}

export async function saveAccounts(names) {
  const list = clean(names);
  await setSetting(KEY, list);
  return list;
}

// The accounts to show: the user's list first, then any name that older
// transactions still use, so no money ever disappears from the breakdown.
export function withUsed(configured, transactions) {
  const list = configured.slice();
  for (const t of transactions) {
    for (const raw of [t.account, t.toAccount]) {
      const name = String(raw ?? '').trim();
      if (name && !list.includes(name)) list.push(name);
    }
  }
  return list;
}

// Renaming an account renames it on its transactions too (in memory and in the
// database), so the breakdown can never split one account into two rows.
export async function renameAccount(oldName, newName, transactions) {
  const name = String(newName ?? '').trim().slice(0, 24);
  const list = await listAccounts();
  const next = list.map((n) => (n === oldName ? name : n));
  if (!next.includes(name)) next.push(name);
  const saved = await saveAccounts(next);
  for (const t of transactions) {
    let changed = false;
    if (t.account === oldName) {
      t.account = name;
      changed = true;
    }
    if (t.toAccount === oldName) {
      t.toAccount = name;
      changed = true;
    }
    if (changed) await put('transactions', t);
  }
  return saved;
}

// Deleting an account moves its transactions to Cash, the default account.
// Money is never dropped, and Cash always exists.
export async function removeAccount(name, transactions) {
  const list = await listAccounts();
  const saved = await saveAccounts(list.filter((n) => n !== name));
  for (const t of transactions) {
    let changed = false;
    if (t.account === name) {
      t.account = 'Cash';
      changed = true;
    }
    if (t.toAccount === name) {
      t.toAccount = 'Cash';
      changed = true;
    }
    if (changed) await put('transactions', t);
  }
  return saved;
}
