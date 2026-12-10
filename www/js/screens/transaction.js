// Add / Edit / Delete transaction sheet, with all validation.

import { add, put, del, listCategories } from '../db.js';
import { esc, el, openSheet, closeSheet, toast, confirmSheet, todayStr } from '../ui.js';
import { ACCOUNTS, resolveCategoryName } from '../calc.js';
import { formatNumber } from '../format.js';

let editing = null;

function emitChanged() {
  document.dispatchEvent(new Event('cashbook:data-changed'));
}

export async function openTransactionSheet({ type = 'expense', tx = null } = {}) {
  editing = tx;
  const categories = await listCategories();
  const isEdit = Boolean(tx);
  const state = {
    type: tx ? tx.type : type,
    categoryId: tx ? tx.categoryId : (categories[0]?.id ?? ''),
    account: tx ? tx.account : ACCOUNTS[0],
    date: tx ? tx.date : todayStr(),
  };

  const node = el(`
    <form class="tx-form" novalidate>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">${isEdit ? 'Edit transaction' : 'New transaction'}</h2>

      <div class="field">
        <span class="field-label caps-sm">Type</span>
        <div class="segmented" id="type-seg">
          <button type="button" class="seg income ${state.type === 'income' ? 'active' : ''}" data-type="income" ${isEdit ? 'disabled' : ''}>Income</button>
          <button type="button" class="seg expense ${state.type === 'expense' ? 'active' : ''}" data-type="expense" ${isEdit ? 'disabled' : ''}>Expense</button>
        </div>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="tx-amount">Amount (PKR)</label>
        <input id="tx-amount" type="number" inputmode="numeric" min="1" step="1" placeholder="0" value="${tx ? tx.amount : ''}" required>
      </div>

      <div class="field">
        <span class="field-label caps-sm">Category</span>
        <div class="chips" id="cat-chips">
          ${categories.map((c) => `<button type="button" class="chip ${c.id === state.categoryId ? 'active' : ''}" data-id="${esc(c.id)}">${esc(c.name)}</button>`).join('')}
        </div>
      </div>

      <div class="field">
        <span class="field-label caps-sm">Account</span>
        <div class="chips" id="acc-chips">
          ${ACCOUNTS.map((a) => `<button type="button" class="chip ${a === state.account ? 'active' : ''}" data-account="${esc(a)}">${esc(a)}</button>`).join('')}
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

  openSheet(node);
  node.querySelector('#tx-amount').focus({ preventScroll: true });

  const setType = (next) => {
    if (isEdit) return;
    state.type = next;
    for (const seg of node.querySelectorAll('#type-seg .seg')) {
      seg.classList.toggle('active', seg.dataset.type === next);
    }
    node.querySelector('#tx-save').className = `btn ${next === 'income' ? 'btn-income' : 'btn-expense'} btn-block`;
  };

  node.querySelector('#type-seg').addEventListener('click', (e) => {
    const seg = e.target.closest('.seg');
    if (seg && !seg.disabled) setType(seg.dataset.type);
  });

  node.querySelector('#cat-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.categoryId = chip.dataset.id;
    for (const c of node.querySelectorAll('#cat-chips .chip')) c.classList.toggle('active', c === chip);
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
      if (!ok) return;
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
  const categories = await listCategories();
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
