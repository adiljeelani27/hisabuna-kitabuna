// Small IndexedDB wrapper. Three stores: transactions, categories, settings.
// Nothing else in the app touches IndexedDB directly.

const DB_NAME = 'cashbook';
const DB_VERSION = 1;

export const DEFAULT_CATEGORIES = [
  'Salary', 'Groceries', 'Food & Dining', 'Utilities', 'Transport',
  'Shopping', 'Health', 'Rent', 'Other',
];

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
// (IndexedDB returns rows by primary key, which is a random UUID).
export async function listCategories() {
  const rows = await getAll('categories');
  return rows.sort((a, b) => a.name.localeCompare(b.name));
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
    const stores = ['transactions', 'categories', 'settings'];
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
    for (const name of DEFAULT_CATEGORIES) {
      await add('categories', { id: crypto.randomUUID(), name });
    }
  }
}

export async function init() {
  if (navigator.storage && navigator.storage.persist) {
    try { await navigator.storage.persist(); } catch { /* not critical */ }
  }
  await seedDefaults();
}
