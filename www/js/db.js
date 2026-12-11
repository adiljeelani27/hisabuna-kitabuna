// Small IndexedDB wrapper. Stores: transactions, categories, settings, debts.
// Nothing else in the app touches IndexedDB directly.

const DB_NAME = 'cashbook';
const DB_VERSION = 2;

export const DEFAULT_CATEGORIES = [
  { name: 'Salary', type: 'income' },
  { name: 'Business', type: 'income' },
  { name: 'Other Income', type: 'income' },
  { name: 'Groceries', type: 'expense' },
  { name: 'Food & Dining', type: 'expense' },
  { name: 'Utilities', type: 'expense' },
  { name: 'Transport', type: 'expense' },
  { name: 'Shopping', type: 'expense' },
  { name: 'Health', type: 'expense' },
  { name: 'Rent', type: 'expense' },
  { name: 'Other', type: 'expense' },
];

// Category sides are separate: an income source can never be picked on an
// expense (and the other way round).
export function categoryTypeOf(row) {
  return row && (row.type === 'income' || row.type === 'expense') ? row.type : null;
}

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('transactions')) {
        const store = db.createObjectStore('transactions', { keyPath: 'id' });
        store.createIndex('date', 'date');
        store.createIndex('categoryId', 'categoryId');
        store.createIndex('account', 'account');
      }
      if (!db.objectStoreNames.contains('categories')) {
        const store = db.createObjectStore('categories', { keyPath: 'id' });
        store.createIndex('name', 'name');
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
      // Liabilities & receivables. Only real money movements create
      // transactions; these records never touch the balance on their own.
      if (!db.objectStoreNames.contains('debts')) {
        const store = db.createObjectStore('debts', { keyPath: 'id' });
        store.createIndex('kind', 'kind');
        store.createIndex('person', 'person');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function run(storeName, mode, action) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;
    const req = action(store);
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export function getAll(storeName) {
  return run(storeName, 'readonly', (s) => s.getAll());
}

// Categories always come back sorted by name so their order is stable
// (IndexedDB returns rows by primary key, which is a random UUID). A row from
// an older install without a side is treated as an expense; migration below
// persists the proper side on the next launch.
export async function listCategories() {
  const rows = await getAll('categories');
  return rows
    .map((row) => ({ ...row, type: categoryTypeOf(row) || 'expense' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function get(storeName, key) {
  return run(storeName, 'readonly', (s) => s.get(key));
}

export function put(storeName, value) {
  return run(storeName, 'readwrite', (s) => s.put(value));
}

export function add(storeName, value) {
  return run(storeName, 'readwrite', (s) => s.add(value));
}

export function del(storeName, key) {
  return run(storeName, 'readwrite', (s) => s.delete(key));
}

// Replaces every row of several stores in ONE transaction.
// All-or-nothing: a bad file can never leave half-restored data.
export function replaceAll(data) {
  return open().then((db) => new Promise((resolve, reject) => {
    const stores = ['transactions', 'categories', 'settings', 'debts'];
    const tx = db.transaction(stores, 'readwrite');
    for (const name of stores) {
      const store = tx.objectStore(name);
      store.clear();
      for (const row of data[name] || []) store.put(row);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

// Several stores written in ONE transaction. Used for a settlement, where the
// payment history and its account transaction must both land or neither does.
export function batch(ops) {
  return open().then((db) => new Promise((resolve, reject) => {
    const stores = [...new Set(ops.map((op) => op.store))];
    const tx = db.transaction(stores, 'readwrite');
    for (const op of ops) {
      const store = tx.objectStore(op.store);
      if (op.op === 'add') store.add(op.value);
      else if (op.op === 'put') store.put(op.value);
      else if (op.op === 'delete') store.delete(op.key);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

// Setting helpers: settings rows are { key, value }.
export async function getSetting(key, fallback = null) {
  const row = await get('settings', key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  return put('settings', { key, value });
}

export async function seedDefaults() {
  const cats = await getAll('categories');
  if (cats.length === 0) {
    for (const { name, type } of DEFAULT_CATEGORIES) {
      await add('categories', { id: crypto.randomUUID(), name, type });
    }
  }
}

// Older installs (and old backups) have categories without a side. Infer it
// from how each one was actually used, then fall back to the name.
const INCOME_HINT = /(salary|income|business|bonus|profit|interest|loan recovery)/i;

export async function migrateCategories() {
  const cats = await getAll('categories');
  const missing = cats.filter((c) => !categoryTypeOf(c));
  if (missing.length === 0) return;
  const txs = await getAll('transactions');
  for (const cat of missing) {
    const used = txs.filter((t) => t.categoryId === cat.id);
    const income = used.filter((t) => t.type === 'income').length;
    const type = used.length
      ? (income > used.length / 2 ? 'income' : 'expense')
      : (INCOME_HINT.test(cat.name) ? 'income' : 'expense');
    await put('categories', { ...cat, type });
  }
}

export async function init() {
  if (navigator.storage && navigator.storage.persist) {
    try { await navigator.storage.persist(); } catch { /* not critical */ }
  }
  await seedDefaults();
  await migrateCategories();
}
