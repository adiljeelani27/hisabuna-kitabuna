// Add / Edit / Delete transaction sheet, with all validation.
// The type is chosen on the dashboard (Income / Expense button), so the sheet
// opens straight in that type and shows it as a big colour bar on top.

import { add, put, del, listCategories, getAll } from '../db.js';
import { esc, el, openSheet, closeSheet, toast, confirmSheet, todayStr } from '../ui.js';
import { resolveCategoryName } from '../calc.js';
import { listAccounts, withUsed } from '../accounts.js';
import { formatNumber } from '../format.js';

let editing = null;

const PENCIL = '<svg class="chip-pen" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>';

function emitChanged() {
  document.dispatchEvent(new Event('cashbook:data-changed'));
}

export async function openTransactionSheet({ type = 'expense', tx = null } = {}) {
  editing = tx;
  let allCategories = await listCategories();
  const initialType = tx ? tx.type : type;
  // Income picks from income sources only, expense from expense heads only.
  let categories = allCategories.filter((c) => c.type === initialType);
  // A transaction saved before categories had sides may point at the other
  // side; keep it in the list while editing so nothing changes silently.
  if (tx && !categories.some((c) => c.id === tx.categoryId)) {
    const current = allCategories.find((c) => c.id === tx.categoryId);
    if (current) categories = [current, ...categories];
  }
  // keep every account that was ever used selectable (older data used the
  // four fixed names) plus the user's own list; Cash stays the default
  const accounts = withUsed(await listAccounts(), await getAll('transactions'));
  const isEdit = Boolean(tx);
  const state = {
    type: initialType,
    categoryId: tx ? tx.categoryId : (categories[0]?.id ?? ''),
    account: tx ? tx.account : accounts[0],
    date: tx ? tx.date : todayStr(),
  };
  let renaming = null; // category being renamed, null = adding a new one

  const node = el(`
    <form class="tx-form" novalidate aria-label="${isEdit ? 'Edit' : 'New'} ${state.type}">
      <div class="sheet-handle"></div>

      <div class="type-banner ${state.type}">
        <span class="type-sign">${state.type === 'income' ? '+' : '−'}</span>
        <span class="type-word">${state.type === 'income' ? 'Income' : 'Expense'}</span>
        ${isEdit ? '<span class="type-note">Editing</span>' : ''}
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="tx-amount">Amount (PKR)</label>
        <input id="tx-amount" type="number" inputmode="numeric" min="1" step="1" placeholder="0" value="${tx ? tx.amount : ''}" required>
      </div>

      <div class="field">
        <span class="field-label caps-sm">Category</span>
        <div class="chips" id="cat-chips"></div>
        <div class="inline-editor" id="cat-editor" hidden>
          <input type="text" id="cat-name" maxlength="40" placeholder="Category name" autocomplete="off">
          <div class="inline-actions">
            <button type="button" class="btn btn-ghost btn-block" id="cat-cancel">Cancel</button>
            <button type="button" class="btn btn-income btn-block" id="cat-save">Add</button>
          </div>
        </div>
      </div>

      <div class="field">
        <span class="field-label caps-sm">Account</span>
        <div class="chips" id="acc-chips">
          ${accounts.map((a) => `<button type="button" class="chip ${a === state.account ? 'active' : ''}" data-account="${esc(a)}">${esc(a)}</button>`).join('')}
        </div>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="tx-date">Date</label>
        <input id="tx-date" type="date" value="${esc(state.date)}" required>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="tx-note">Note (optional)</label>
        <input id="tx-note" type="text" maxlength="120" placeholder="What was it for?" value="${tx ? esc(tx.note || '') : ''}">
      </div>

      <div class="sheet-actions">
        ${isEdit ? '<button type="button" class="btn btn-danger btn-block" id="tx-delete">Delete</button>' : ''}
        <button type="button" class="btn btn-ghost btn-block" id="tx-cancel">Cancel</button>
        <button type="submit" class="btn ${state.type === 'income' ? 'btn-income' : 'btn-expense'} btn-block" id="tx-save">Save</button>
      </div>
    </form>
  `);

  const drawCats = () => {
    node.querySelector('#cat-chips').innerHTML = categories.map((c) => `
      <button type="button" class="chip ${c.id === state.categoryId ? 'active' : ''}" data-id="${esc(c.id)}">${esc(c.name)}${c.id === state.categoryId ? PENCIL : ''}</button>`).join('')
      + '<button type="button" class="chip add" data-new="1">+ New</button>';
  };

  const closeCatEditor = () => {
    renaming = null;
    node.querySelector('#cat-editor').hidden = true;
  };

  const openCatEditor = (category) => {
    renaming = category;
    const box = node.querySelector('#cat-editor');
    const input = node.querySelector('#cat-name');
    box.hidden = false;
    input.value = category ? category.name : '';
    node.querySelector('#cat-save').textContent = category ? 'Rename' : 'Add';
    input.focus({ preventScroll: true });
    input.select();
  };

  const saveCat = async () => {
    const input = node.querySelector('#cat-name');
    const name = input.value.trim();
    if (!name) {
      toast('Enter a category name');
      return;
    }
    if (allCategories.some((c) => c.id !== renaming?.id && c.type === (renaming ? renaming.type : state.type)
      && c.name.toLowerCase() === name.toLowerCase())) {
      toast('That category already exists');
      return;
    }
    const wasRename = Boolean(renaming);
    if (renaming) {
      const updated = { ...renaming, name };
      await put('categories', updated);
      allCategories = allCategories.map((c) => (c.id === updated.id ? updated : c));
      categories = categories.map((c) => (c.id === updated.id ? updated : c));
      state.categoryId = updated.id;
    } else {
      const created = { id: crypto.randomUUID(), name, type: state.type };
      await add('categories', created);
      allCategories = [...allCategories, created];
      categories = [...categories, created].sort((a, b) => a.name.localeCompare(b.name));
      state.categoryId = created.id;
    }
    closeCatEditor();
    drawCats();
    emitChanged();
    toast(wasRename ? 'Category renamed' : 'Category added');
  };

  openSheet(node);
  drawCats();
  node.querySelector('#tx-amount').focus({ preventScroll: true });

  node.querySelector('#cat-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    if (chip.dataset.new) {
      openCatEditor(null);
      return;
    }
    if (chip.dataset.id === state.categoryId) {
      // tapping the selected chip again renames it (handy for "Other")
      openCatEditor(categories.find((c) => c.id === state.categoryId) || null);
      return;
    }
    state.categoryId = chip.dataset.id;
    closeCatEditor();
    drawCats();
  });

  node.querySelector('#cat-save').addEventListener('click', saveCat);
  node.querySelector('#cat-cancel').addEventListener('click', closeCatEditor);
  node.querySelector('#cat-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveCat();
    } else if (e.key === 'Escape') {
      closeCatEditor();
    }
  });

  node.querySelector('#acc-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.account = chip.dataset.account;
    for (const c of node.querySelectorAll('#acc-chips .chip')) c.classList.toggle('active', c === chip);
  });

  node.querySelector('#tx-date').addEventListener('change', (e) => { state.date = e.target.value; });

  node.querySelector('#tx-cancel').addEventListener('click', () => closeSheet());

  if (isEdit) {
    node.querySelector('#tx-delete').addEventListener('click', async () => {
      const ok = await confirmSheet({
        title: 'Delete transaction?',
        message: 'This cannot be undone.',
        confirmText: 'Delete',
      });
      if (!ok) {
        openTransactionSheet({ tx });
        return;
      }
      await del('transactions', editing.id);
      closeSheet();
      emitChanged();
      toast('Transaction deleted');
    });
  }

  node.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amountRaw = node.querySelector('#tx-amount').value.trim();
    const amount = Number(amountRaw);
    if (!amountRaw || !Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0) {
      toast('Enter a whole amount greater than 0');
      node.querySelector('#tx-amount').focus();
      return;
    }
    if (!state.categoryId) {
      toast('Pick a category');
      return;
    }
    if (!state.date) {
      toast('Pick a date');
      return;
    }
    const record = {
      type: state.type,
      amount,
      categoryId: state.categoryId,
      account: state.account,
      date: state.date,
      note: node.querySelector('#tx-note').value.trim(),
    };
    if (isEdit) {
      await put('transactions', { ...editing, ...record });
    } else {
      await add('transactions', { id: crypto.randomUUID(), createdAt: Date.now(), ...record });
    }
    closeSheet();
    emitChanged();
    toast(isEdit ? 'Transaction updated' : 'Transaction saved');
  });
}

// Quick category assign from the history row ("Add category" link).
export async function openCategoryAssign(tx) {
  const all = await listCategories();
  const categories = all.filter((c) => c.type === tx.type);
  if (!categories.some((c) => c.id === tx.categoryId)) {
    const current = all.find((c) => c.id === tx.categoryId);
    if (current) categories.unshift(current);
  }
  const node = el(`
    <div>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">Assign category</h2>
      <p class="muted" style="margin-top:-10px">Rs ${formatNumber(tx.amount)} - ${esc(resolveCategoryName(tx.categoryId, categories))}</p>
      <div class="chips" id="assign-chips">
        ${categories.map((c) => `<button type="button" class="chip ${c.id === tx.categoryId ? 'active' : ''}" data-id="${esc(c.id)}">${esc(c.name)}</button>`).join('')}
      </div>
    </div>
  `);
  openSheet(node);
  node.querySelector('#assign-chips').addEventListener('click', async (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    await put('transactions', { ...tx, categoryId: chip.dataset.id });
    closeSheet();
    emitChanged();
    toast('Category updated');
  });
}
