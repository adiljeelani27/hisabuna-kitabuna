// Categories screen: income sources and expense heads live in two separate
// sections. Adding, renaming and deleting stays inside one side, so an expense
// can never pick an income category (and the reverse) in the transaction sheet.
// Deleting never touches transactions - they simply show as Uncategorized.

import { add, put, del } from '../db.js';
import { esc, toast, confirmSheet, inputSheet } from '../ui.js';

function emitChanged() {
  document.dispatchEvent(new Event('cashbook:data-changed'));
}

const SIDES = [
  ['income', 'Income', 'Where your money comes from.'],
  ['expense', 'Expense', 'Where your money goes.'],
];

export async function renderCategories(root, state) {
  const counts = new Map();
  for (const t of state.transactions) counts.set(t.categoryId, (counts.get(t.categoryId) || 0) + 1);

  const rowHTML = (cat) => {
    const used = counts.get(cat.id) || 0;
    return `
      <li class="list-row" data-id="${esc(cat.id)}">
        <div class="grow">
          <div class="list-title">${esc(cat.name)}</div>
          <div class="list-sub">${used} transaction${used === 1 ? '' : 's'}</div>
        </div>
        <button class="icon-btn" data-act="rename" aria-label="Rename">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>
        </button>
        <button class="icon-btn" data-act="delete" aria-label="Delete">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>
        </button>
      </li>`;
  };

  const sectionHTML = ([type, title, note]) => {
    const list = state.categories.filter((c) => c.type === type);
    return `
      <section class="cat-section" data-type="${type}">
        <div class="row-between cat-head">
          <h2 class="section-title">${title}</h2>
          <span class="caps">${list.length}</span>
        </div>
        <p class="cat-note">${note}</p>
        <form class="field cat-add" data-type="${type}">
          <input type="text" class="cat-name" placeholder="New ${title.toLowerCase()} category"
            maxlength="40" autocomplete="off" aria-label="New ${title.toLowerCase()} category">
          <button class="btn ${type === 'income' ? 'btn-income' : 'btn-expense'}" type="submit">Add</button>
        </form>
        ${list.length
          ? `<ul class="list cat-list">${list.map(rowHTML).join('')}</ul>`
          : `<div class="empty-state cat-empty">No ${title.toLowerCase()} categories yet.</div>`}
      </section>`;
  };

  root.innerHTML = `
    <h1 class="page-title">Categories</h1>
    <p class="page-sub">Income and expense categories stay separate.</p>
    ${SIDES.map(sectionHTML).join('')}
  `;

  for (const form of root.querySelectorAll('.cat-add')) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const type = form.dataset.type;
      const input = form.querySelector('.cat-name');
      const name = input.value.trim();
      if (!name) return;
      if (state.categories.some((c) => c.type === type && c.name.toLowerCase() === name.toLowerCase())) {
        toast(`That ${type} category already exists`);
        return;
      }
      await add('categories', { id: crypto.randomUUID(), name, type });
      emitChanged();
      toast('Category added');
    });
  }

  root.addEventListener('click', async (e) => {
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
        validate: (text) => (state.categories.some((c) => c.id !== cat.id && c.type === cat.type
          && c.name.toLowerCase() === text.toLowerCase())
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
