// Categories screen: add, rename, delete. Deleting never touches transactions -
// they simply show as Uncategorized.

import { add, put, del } from '../db.js';
import { esc, toast, confirmSheet, inputSheet } from '../ui.js';

function emitChanged() {
  document.dispatchEvent(new Event('cashbook:data-changed'));
}

export async function renderCategories(root, state) {
  const counts = new Map();
  for (const t of state.transactions) counts.set(t.categoryId, (counts.get(t.categoryId) || 0) + 1);

  root.innerHTML = `
    <h1 class="page-title">Categories</h1>
    <p class="page-sub">Used on transactions and in reports.</p>

    <form id="cat-add" class="field" style="display:flex;gap:8px;align-items:center">
      <input type="text" id="cat-name" placeholder="New category name" maxlength="40" style="flex:1">
      <button class="btn btn-income" style="height:50px;padding:0 18px" type="submit">Add</button>
    </form>

    <ul class="list" id="cat-list">
      ${state.categories.map((c) => `
        <li class="list-row" data-id="${esc(c.id)}">
          <div class="grow">
            <div class="list-title">${esc(c.name)}</div>
            <div class="list-sub">${counts.get(c.id) || 0} transaction${(counts.get(c.id) || 0) === 1 ? '' : 's'}</div>
          </div>
          <button class="icon-btn" data-act="rename" aria-label="Rename">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>
          </button>
          <button class="icon-btn" data-act="delete" aria-label="Delete">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>
          </button>
        </li>`).join('')}
    </ul>
    ${state.categories.length === 0 ? '<div class="empty-state">No categories yet.</div>' : ''}
  `;

  root.querySelector('#cat-add').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = root.querySelector('#cat-name');
    const name = input.value.trim();
    if (!name) return;
    if (state.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      toast('That category already exists');
      return;
    }
    await add('categories', { id: crypto.randomUUID(), name });
    input.value = '';
    emitChanged();
    toast('Category added');
  });

  root.querySelector('#cat-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    const row = e.target.closest('.list-row');
    if (!btn || !row) return;
    const cat = state.categories.find((c) => c.id === row.dataset.id);
    if (!cat) return;

    if (btn.dataset.act === 'rename') {
      const next = await inputSheet({
        title: 'Rename category',
        label: 'Category name',
        value: cat.name,
        confirmText: 'Rename',
        validate: (text) => (state.categories.some((c) => c.id !== cat.id && c.name.toLowerCase() === text.toLowerCase())
          ? 'That category already exists' : null),
      });
      if (next === null || next === cat.name) return;
      await put('categories', { ...cat, name: next });
      emitChanged();
      toast('Category renamed');
    }

    if (btn.dataset.act === 'delete') {
      const used = counts.get(cat.id) || 0;
      const ok = await confirmSheet({
        title: `Delete "${cat.name}"?`,
        message: used > 0
          ? `${used} transaction${used === 1 ? '' : 's'} will stay and show as Uncategorized.`
          : 'This category is not used yet.',
        confirmText: 'Delete',
      });
      if (!ok) return;
      await del('categories', cat.id);
      emitChanged();
      toast('Category deleted');
    }
  });
}
