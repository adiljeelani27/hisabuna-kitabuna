// Backup and restore. The backup is a plain JSON file with everything except
// the PIN (a restored phone should not inherit a lock the user may not know).

import { getAll, replaceAll, migrateCategories } from './db.js';
import { saveFile } from './export/save.js';
import { toast } from './ui.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function stamp(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function exportBackup() {
  const settings = (await getAll('settings')).filter((s) => !String(s.key).startsWith('pin'));
  const payload = {
    app: 'cashbook',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      transactions: await getAll('transactions'),
      categories: await getAll('categories'),
      debts: await getAll('debts'),
      settings,
    },
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const saved = await saveFile({ fileName: `Cashbook-backup-${stamp()}.json`, blob });
  toast(saved.where === 'downloads' ? 'Backup saved to Downloads' : 'Backup ready');
}

// Throws a readable error when the file is not a valid Cashbook backup.
export function validateBackup(payload) {
  if (!payload || payload.app !== 'cashbook') throw new Error('Not a Cashbook backup file');
  if (payload.version !== 1) throw new Error(`Unsupported backup version: ${payload.version}`);
  const d = payload.data;
  if (!d || !Array.isArray(d.transactions) || !Array.isArray(d.categories) || !Array.isArray(d.settings)) {
    throw new Error('Backup is missing data sections');
  }
  for (const t of d.transactions) {
    if (typeof t.id !== 'string' || !['income', 'expense', 'transfer'].includes(t.type) ||
        !Number.isInteger(t.amount) || t.amount <= 0 ||
        !DATE_RE.test(String(t.date)) || typeof t.account !== 'string') {
      throw new Error('Backup has an invalid transaction');
    }
    if (t.type === 'transfer') {
      if (!t.account || typeof t.toAccount !== 'string' || !t.toAccount ||
          t.toAccount === t.account) {
        throw new Error('Backup has an invalid transfer');
      }
    }
  }
  for (const c of d.categories) {
    if (typeof c.id !== 'string' || typeof c.name !== 'string') throw new Error('Backup has an invalid category');
    // Side is optional so backups made before income/expense categories split
    // still restore; it is inferred from their transactions afterwards.
    if (c.type !== undefined && !['income', 'expense'].includes(c.type)) {
      throw new Error('Backup has an invalid category side');
    }
  }
  for (const s of d.settings) {
    if (typeof s.key !== 'string') throw new Error('Backup has an invalid setting');
  }
  // Debts are optional so backups made before this feature still restore.
  if (d.debts !== undefined) {
    if (!Array.isArray(d.debts)) throw new Error('Backup has an invalid debts section');
    for (const debt of d.debts) {
      if (typeof debt.id !== 'string' || !['payable', 'receivable'].includes(debt.kind) ||
          typeof debt.person !== 'string' || !Number.isInteger(debt.amount) || debt.amount <= 0 ||
          !DATE_RE.test(String(debt.date))) {
        throw new Error('Backup has an invalid debt record');
      }
      if (debt.payments !== undefined && !Array.isArray(debt.payments)) {
        throw new Error('Backup has invalid settlement history');
      }
    }
  }
  return d;
}

// Replaces everything in one IndexedDB transaction.
export async function restoreBackupFile(file) {
  const text = await file.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON');
  }
  const data = validateBackup(payload);
  await replaceAll(data);
  // Old backups have categories without a side; give them one before the
  // screen reads them.
  await migrateCategories();
  return {
    transactions: data.transactions.length,
    categories: data.categories.length,
    debts: (data.debts || []).length,
  };
}

// Opens the system file picker and returns the chosen file (or null).
export function pickFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', () => resolve(input.files[0] || null), { once: true });
    input.click();
  });
}
