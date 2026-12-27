// Quick Add popup: one sheet with top buttons for Expense, Income, Payable,
// Receivable and Record Payment. Only the selected form is visible and every
// path uses the same validation and stores as the full in-app forms.

import { add, put, getAll, listCategories } from './db.js';
import { listAccounts, withUsed } from './accounts.js';
import { listDebts, createDebt, recordSettlement } from './debt-store.js';
import { KIND_META, debtInfo, paymentError, validateDebtInput } from './debts.js';
import { getReminderSettings } from './reminders.js';
import { esc, el, openSheet, closeSheet, toast, todayStr } from './ui.js';
import { formatNumber, formatDateFull } from './format.js';

const TABS = [
  ['expense', 'Expense'],
  ['income', 'Income'],
  ['payable', 'Payable'],
  ['receivable', 'Receivable'],
  ['payment', 'Record Payment'],
];

function emitChanged() {
  document.dispatchEvent(new Event('cashbook:data-changed'));
}

function timeLabel(value) {
  const [h, m] = String(value || '09:00').split(':').map(Number);
  const hour = Number.isFinite(h) ? h : 9;
  const minute = Number.isFinite(m) ? m : 0;
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
}

function amountErrorForTransaction(raw) {
  const amountRaw = String(raw ?? '').trim();
  const amount = Number(amountRaw);
  if (!amountRaw || !Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0) {
    return 'Enter a whole amount greater than 0';
  }
  return null;
}

function accountChips(accounts, selected) {
  return accounts.map((a) =>
    `<button type="button" class="chip ${a === selected ? 'active' : ''}" data-account="${esc(a)}">${esc(a)}</button>`).join('');
}

// A native date input stays underneath a formatted label ("26 Dec 2026") so
// the picker and validation behave exactly like the full forms.
function dateFieldHTML({ id, value = '', optional = false }) {
  const empty = optional ? 'No due date' : 'Pick a date';
  const shown = value ? formatDateFull(value) : empty;
  return `
    <div class="date-field">
      <input type="date" id="${id}" value="${esc(value)}"${optional ? '' : ' required'}>
      <span class="date-display${value ? '' : ' placeholder'}" data-date-display="${id}" data-empty="${esc(empty)}">${esc(shown)}</span>
    </div>`;
}

function bindDateFields(node) {
  for (const input of node.querySelectorAll('.date-field input[type="date"]')) {
    const display = input.parentElement.querySelector('.date-display');
    const update = () => {
      const value = input.value;
      display.textContent = value ? formatDateFull(value) : (display.dataset.empty || '');
      display.classList.toggle('placeholder', !value);
    };
    input.addEventListener('input', update);
    input.addEventListener('change', update);
    update();
  }
}

export async function openQuickAdd({
  mode = 'app',
  onClose = null,
  initialTab = 'expense',
} = {}) {
  let activeTab = TABS.some(([key]) => key === initialTab) ? initialTab : 'expense';
  let renderToken = 0;
  let closing = false;

  const finishCancel = () => {
    if (closing) return;
    closing = true;
    closeSheet();
    if (mode === 'widget' && onClose) onClose();
  };

  const finishSaved = () => {
    if (closing) return;
    closing = true;
    emitChanged();
    closeSheet();
    toast('Saved');
    if (mode === 'widget' && onClose) {
      setTimeout(onClose, 950);
    }
  };

  const root = el(`
    <div class="quick-add">
      <div class="qa-head">
        <h2 class="sheet-title" id="qa-title">Quick Add</h2>
      </div>
      <div class="qa-tabs" role="tablist" aria-label="Quick Add type">
        ${TABS.map(([key, label]) =>
          `<button type="button" class="qa-tab ${key === activeTab ? 'active' : ''}" role="tab"
            aria-selected="${key === activeTab}" data-qa-tab="${key}">${esc(label)}</button>`).join('')}
      </div>
      <div class="qa-body" id="qa-body"></div>
    </div>
  `);

  const body = () => root.querySelector('#qa-body');
  const title = () => root.querySelector('#qa-title');
  const tabs = () => root.querySelector('.qa-tabs');
  const setView = (heading, showTabs) => {
    title().textContent = heading;
    tabs().hidden = !showTabs;
  };
  const setActiveTab = (tab) => {
    activeTab = tab;
    for (const button of root.querySelectorAll('[data-qa-tab]')) {
      const active = button.dataset.qaTab === tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    }
  };

  const renderBody = async () => {
    const token = ++renderToken;
    const tab = activeTab;
    if (tab === 'expense' || tab === 'income') {
      await renderTransactionForm(tab, token);
    } else if (tab === 'payable' || tab === 'receivable') {
      await renderDebtForm(tab, token);
    } else {
      await renderPaymentList(token);
    }
  };

  const stillCurrent = (token) => token === renderToken && !closing;

  // ---------- Expense / Income: same fields and validation as transaction.js ----------
  async function renderTransactionForm(type, token) {
    setView('Quick Add', true);
    let allCategories = await listCategories();
    let categories = allCategories.filter((c) => c.type === type);
    const accounts = withUsed(await listAccounts(), await getAll('transactions'));
    if (!stillCurrent(token)) return;

    const state = {
      categoryId: categories[0]?.id ?? '',
      account: accounts[0] || 'Cash',
    };
    let renaming = null;

    const node = el(`
      <form class="qa-form tx-form" novalidate aria-label="New ${type}">
        <div class="field">
          <label class="field-label caps-sm" for="qa-amount">Amount (PKR)</label>
          <input id="qa-amount" type="number" inputmode="numeric" min="1" step="1" placeholder="0" required>
        </div>

        <div class="field">
          <span class="field-label caps-sm">Category</span>
          <div class="chips" id="qa-cat-chips"></div>
          <div class="inline-editor" id="qa-cat-editor" hidden>
            <input type="text" id="qa-cat-name" maxlength="40" placeholder="Category name" autocomplete="off">
            <div class="inline-actions">
              <button type="button" class="btn btn-ghost btn-block" id="qa-cat-cancel">Cancel</button>
              <button type="button" class="btn btn-income btn-block" id="qa-cat-save">Add</button>
            </div>
          </div>
        </div>

        <div class="field">
          <span class="field-label caps-sm">Account</span>
          <div class="chips" id="qa-acc-chips">
            ${accountChips(accounts, state.account)}
          </div>
        </div>

        <div class="field">
          <label class="field-label caps-sm" for="qa-date">Date</label>
          ${dateFieldHTML({ id: 'qa-date', value: todayStr() })}
        </div>

        <div class="field">
          <label class="field-label caps-sm" for="qa-note">Note (optional)</label>
          <input id="qa-note" type="text" maxlength="120" placeholder="What was it for?">
        </div>

        <div class="sheet-actions">
          <button type="button" class="btn btn-ghost btn-block" id="qa-cancel">Cancel</button>
          <button type="submit" class="btn ${type === 'income' ? 'btn-income' : 'btn-expense'} btn-block" id="qa-save">Save</button>
        </div>
      </form>
    `);

    const drawCats = () => {
      node.querySelector('#qa-cat-chips').innerHTML = categories.map((c) => `
        <button type="button" class="chip ${c.id === state.categoryId ? 'active' : ''}" data-id="${esc(c.id)}">${esc(c.name)}</button>`).join('')
        + '<button type="button" class="chip add" data-new="1">+ New</button>';
    };

    const closeCatEditor = () => {
      renaming = null;
      node.querySelector('#qa-cat-editor').hidden = true;
    };

    const openCatEditor = (category) => {
      renaming = category;
      const box = node.querySelector('#qa-cat-editor');
      const input = node.querySelector('#qa-cat-name');
      box.hidden = false;
      input.value = category ? category.name : '';
      node.querySelector('#qa-cat-save').textContent = category ? 'Rename' : 'Add';
      input.focus({ preventScroll: true });
      input.select();
    };

    const saveCat = async () => {
      const input = node.querySelector('#qa-cat-name');
      const name = input.value.trim();
      if (!name) {
        toast('Enter a category name');
        return;
      }
      if (allCategories.some((c) => c.id !== renaming?.id && c.type === (renaming ? renaming.type : type)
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
        const created = { id: crypto.randomUUID(), name, type };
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

    body().replaceChildren(node);
    drawCats();
    bindDateFields(node);

    node.querySelector('#qa-cat-chips').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      if (chip.dataset.new) {
        openCatEditor(null);
        return;
      }
      if (chip.dataset.id === state.categoryId) {
        openCatEditor(categories.find((c) => c.id === state.categoryId) || null);
        return;
      }
      state.categoryId = chip.dataset.id;
      closeCatEditor();
      drawCats();
    });
    node.querySelector('#qa-cat-save').addEventListener('click', saveCat);
    node.querySelector('#qa-cat-cancel').addEventListener('click', closeCatEditor);
    node.querySelector('#qa-cat-name').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveCat();
      } else if (e.key === 'Escape') {
        closeCatEditor();
      }
    });
    node.querySelector('#qa-acc-chips').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      state.account = chip.dataset.account;
      for (const c of node.querySelectorAll('#qa-acc-chips .chip')) c.classList.toggle('active', c === chip);
    });
    node.querySelector('#qa-cancel').addEventListener('click', finishCancel);
    node.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (closing) return;
      const amountRaw = node.querySelector('#qa-amount').value;
      const error = amountErrorForTransaction(amountRaw);
      if (error) {
        toast(error);
        node.querySelector('#qa-amount').focus();
        return;
      }
      if (!state.categoryId) {
        toast('Pick a category');
        return;
      }
      const date = node.querySelector('#qa-date').value;
      if (!date) {
        toast('Pick a date');
        return;
      }
      await add('transactions', {
        id: crypto.randomUUID(),
        createdAt: Date.now(),
        type,
        amount: Number(String(amountRaw).trim()),
        categoryId: state.categoryId,
        account: state.account,
        date,
        note: node.querySelector('#qa-note').value.trim(),
      });
      finishSaved();
    });
  }

  // ---------- Payable / Receivable: same fields and validation as openDebtForm ----------
  async function renderDebtForm(kind, token) {
    setView('Quick Add', true);
    const meta = KIND_META[kind];
    const reminderSettings = await getReminderSettings();
    if (!stillCurrent(token)) return;

    const node = el(`
      <form class="qa-form" novalidate aria-label="New ${meta.label.toLowerCase()}">
        <div class="field">
          <label class="field-label caps-sm" for="qa-debt-person">Person</label>
          <input type="text" id="qa-debt-person" maxlength="60" placeholder="Name" autocomplete="off" required>
        </div>

        <div class="field">
          <label class="field-label caps-sm" for="qa-debt-amount">Amount (PKR)</label>
          <input type="number" id="qa-debt-amount" inputmode="numeric" min="1" step="1" placeholder="0" required>
        </div>

        <div class="field">
          <label class="field-label caps-sm" for="qa-debt-date">Date</label>
          ${dateFieldHTML({ id: 'qa-debt-date', value: todayStr() })}
        </div>

        <div class="field">
          <label class="field-label caps-sm" for="qa-debt-due">Due date (optional)</label>
          ${dateFieldHTML({ id: 'qa-debt-due', value: '', optional: true })}
        </div>

        <div class="field">
          <label class="field-label caps-sm" for="qa-debt-note">Description (optional)</label>
          <textarea id="qa-debt-note" maxlength="200" placeholder="What is it for?"></textarea>
        </div>

        <label class="switch-row">
          <span>
            <span class="switch-title">Reminder</span>
            <span class="list-sub">${esc(timeLabel(reminderSettings.time))}</span>
          </span>
          <input type="checkbox" id="qa-debt-reminder" checked>
        </label>

        <div class="sheet-actions">
          <button type="button" class="btn btn-ghost btn-block" id="qa-cancel">Cancel</button>
          <button type="submit" class="btn ${meta.txType === 'income' ? 'btn-income' : 'btn-expense'} btn-block" id="qa-save">Save</button>
        </div>
      </form>
    `);

    body().replaceChildren(node);
    bindDateFields(node);
    node.querySelector('#qa-debt-person').focus({ preventScroll: true });
    node.querySelector('#qa-cancel').addEventListener('click', finishCancel);
    node.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (closing) return;
      const person = node.querySelector('#qa-debt-person').value.trim();
      const amount = node.querySelector('#qa-debt-amount').value.trim();
      const date = node.querySelector('#qa-debt-date').value;
      const dueDate = node.querySelector('#qa-debt-due').value;
      const note = node.querySelector('#qa-debt-note').value.trim();
      const reminder = node.querySelector('#qa-debt-reminder').checked;
      const error = validateDebtInput({ person, amount });
      if (error) {
        toast(error);
        return;
      }
      if (!date) {
        toast('Pick a date');
        return;
      }
      await createDebt({ kind, person, amount: Number(amount), date, dueDate, note, reminder });
      finishSaved();
    });
  }

  // ---------- Record Payment: open receivables/payables, then settlement form ----------
  async function renderPaymentList(token) {
    setView('Record Payment', false);
    const debts = (await listDebts())
      .filter((record) => debtInfo(record).remaining > 0)
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'receivable' ? -1 : 1;
        return String(b.date || '').localeCompare(String(a.date || ''));
      });
    if (!stillCurrent(token)) return;

    const rows = (kind) => debts.filter((record) => record.kind === kind).map((record) => {
      const info = debtInfo(record);
      return `
        <button type="button" class="qa-pay-row" data-debt-id="${esc(record.id)}">
          <span class="qa-pay-name">${esc(record.person || '—')}</span>
          <span class="qa-pay-amt ${record.kind}">${esc(formatNumber(info.remaining))}</span>
        </button>`;
    }).join('');

    const listHTML = debts.length === 0
      ? '<div class="empty-state"><strong>Nothing outstanding</strong></div>'
      : `
        ${debts.some((r) => r.kind === 'receivable') ? `<div class="caps-sm qa-group-head">Receivables</div>${rows('receivable')}` : ''}
        ${debts.some((r) => r.kind === 'payable') ? `<div class="caps-sm qa-group-head">Payables</div>${rows('payable')}` : ''}`;

    const node = el(`
      <div class="qa-payment-list">
        ${listHTML}
        <div class="sheet-actions">
          <button type="button" class="btn btn-ghost btn-block" id="qa-cancel">Cancel</button>
        </div>
      </div>
    `);
    body().replaceChildren(node);
    node.querySelector('#qa-cancel').addEventListener('click', finishCancel);
    node.addEventListener('click', (e) => {
      const row = e.target.closest('[data-debt-id]');
      if (!row) return;
      const record = debts.find((r) => r.id === row.dataset.debtId);
      if (record) renderSettlementForm(record);
    });
  }

  async function renderSettlementForm(record) {
    const token = ++renderToken;
    const meta = KIND_META[record.kind];
    setView(meta.action, false);
    const info = debtInfo(record);
    const accounts = withUsed(await listAccounts(), await getAll('transactions'));
    if (!stillCurrent(token)) return;
    let account = accounts[0] || 'Cash';
    let saving = false;

    const node = el(`
      <form class="qa-form" novalidate aria-label="${esc(meta.action)}">
        <p class="muted qa-sub">${esc(record.person)} · remaining Rs ${esc(formatNumber(info.remaining))}</p>

        <div class="field">
          <label class="field-label caps-sm" for="qa-settle-amount">Amount (PKR)</label>
          <input type="number" id="qa-settle-amount" inputmode="numeric" min="1" step="1" value="${info.remaining}" required>
        </div>

        <div class="field">
          <span class="field-label caps-sm">Account</span>
          <div class="chips" id="qa-settle-accounts">${accountChips(accounts, account)}</div>
        </div>

        <div class="field">
          <label class="field-label caps-sm" for="qa-settle-date">Date</label>
          ${dateFieldHTML({ id: 'qa-settle-date', value: todayStr() })}
        </div>

        <div class="field">
          <label class="field-label caps-sm" for="qa-settle-note">Note (optional)</label>
          <input type="text" id="qa-settle-note" maxlength="120" placeholder="Reference or remark" autocomplete="off">
        </div>

        <div class="sheet-actions">
          <button type="button" class="btn btn-ghost btn-block" id="qa-cancel">Cancel</button>
          <button type="submit" class="btn ${record.kind === 'payable' ? 'btn-expense' : 'btn-income'} btn-block" id="qa-save">Save</button>
        </div>
      </form>
    `);

    body().replaceChildren(node);
    bindDateFields(node);
    const amountInput = node.querySelector('#qa-settle-amount');
    amountInput.focus({ preventScroll: true });
    amountInput.select();
    node.querySelector('#qa-settle-accounts').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      account = chip.dataset.account;
      for (const c of node.querySelectorAll('#qa-settle-accounts .chip')) c.classList.toggle('active', c === chip);
    });
    node.querySelector('#qa-cancel').addEventListener('click', () => {
      if (closing) return;
      renderPaymentList(++renderToken);
    });
    node.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (saving || closing) return;
      const raw = node.querySelector('#qa-settle-amount').value.trim();
      const error = paymentError(record, raw);
      if (error) {
        toast(error);
        return;
      }
      const date = node.querySelector('#qa-settle-date').value;
      if (!date) {
        toast('Pick a date');
        return;
      }
      const note = node.querySelector('#qa-settle-note').value.trim();
      saving = true;
      const button = node.querySelector('#qa-save');
      button.disabled = true;
      try {
        await recordSettlement(record.id, { amount: Number(raw), account, date, note });
        finishSaved();
      } catch (err) {
        saving = false;
        button.disabled = false;
        toast(err.message || 'Could not save');
      }
    });
  }

  root.querySelector('.qa-tabs').addEventListener('click', (e) => {
    const button = e.target.closest('[data-qa-tab]');
    if (!button || closing) return;
    const next = button.dataset.qaTab;
    if (next === activeTab) return;
    setActiveTab(next);
    renderBody();
  });

  openSheet(root, {
    onDismiss: () => {
      if (closing) return;
      closing = true;
      if (mode === 'widget' && onClose) onClose();
    },
    className: 'qa-sheet',
    backdropClassName: 'qa-backdrop',
  });
  await renderBody();
}
