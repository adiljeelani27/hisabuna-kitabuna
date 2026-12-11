// Liabilities & Receivables dashboard. Completely separate from the main
// cashbook: outstanding debts never appear on the dashboard or in the
// balance. Only recorded payments create transactions (and move accounts).

import {
  KIND_META, debtInfo, statusLabel, summarizeDebts, sortDebts, filterDebts,
  dueLabel, daysFromToday, isOverdue, overdueDays, paymentError, validateDebtInput, todayStr,
} from '../debts.js';
import {
  listDebts, getDebt, createDebt, updateDebt, recordSettlement,
  removeSettlement, deleteDebt,
} from '../debt-store.js';
import { formatNumber, formatDateShort } from '../format.js';
import { esc, el, openSheet, closeSheet, toast, confirmSheet, todayStr as uiToday } from '../ui.js';
import { listAccounts, withUsed } from '../accounts.js';
import { getReminderSettings } from '../reminders.js';

const FILTERS = [
  ['all', 'All'],
  ['partial', 'Partial'],
  ['settled', 'Completed'],
  ['due-today', 'Due today'],
  ['overdue', 'Overdue'],
];

const TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';

function emitChanged() {
  document.dispatchEvent(new Event('cashbook:data-changed'));
}

// 09:00 -> 9:00 AM, used in the reminder rows.
function timeLabel(value) {
  const [h, m] = String(value || '09:00').split(':').map(Number);
  const hour = Number.isFinite(h) ? h : 9;
  const minute = Number.isFinite(m) ? m : 0;
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
}

function accountChipsHTML(accounts, selected) {
  return accounts.map((a) =>
    `<button type="button" class="chip ${a === selected ? 'active' : ''}" data-account="${esc(a)}">${esc(a)}</button>`).join('');
}

function statusTag(record, info) {
  const cls = info.status === 'settled' ? 'settled' : info.status === 'partial' ? 'partial' : 'open';
  return `<span class="status ${cls}">${esc(statusLabel(record.kind, info.status))}</span>`;
}

// Second line of a record row: the due date plus a day-count chip. Three days
// or fewer (including today and overdue) fills the chip red; a settled record
// keeps only the date, since its countdown no longer matters.
function dueState(record, info, today) {
  if (!record.dueDate) return { text: 'No due date', chip: '' };
  const days = daysFromToday(record.dueDate, today);
  if (days === null) return { text: 'No due date', chip: '' };
  const text = `Due ${formatDateShort(record.dueDate)}`;
  if (info.settled) return { text, chip: '' };
  const label = days === 0 ? 'Today'
    : days > 0 ? `${days} day${days === 1 ? '' : 's'}`
      : `${-days} day${days === -1 ? '' : 's'} late`;
  const soon = days <= 3 ? ' soon' : '';
  return { text, chip: `<span class="due-chip${soon}">${esc(label)}</span>` };
}

export function renderDebts(root, state) {
  const ui = state.debtsUi || (state.debtsUi = { kind: 'all', status: 'all', query: '', searchOpen: false });
  if (!['all', 'payable', 'receivable'].includes(ui.kind)) ui.kind = 'all';
  const today = todayStr();
  const records = state.debts || [];
  const summary = summarizeDebts(records);
  const sideLabel = ui.kind === 'all' ? 'records' : KIND_META[ui.kind].plural.toLowerCase();
  const rows = sortDebts(filterDebts(records, { kind: ui.kind, status: ui.status, query: ui.query, today }));

  const card = (kind) => {
    const m = KIND_META[kind];
    const s = summary[kind];
    const state = s.openCount === 0 ? 'Nothing outstanding' : `${s.openCount} pending`;
    return `
      <button class="debt-card ${kind}" data-card="${kind}">
        <span class="caps-sm">${esc(m.plural)}</span>
        <span class="amount"><span class="rs">Rs</span>${esc(formatNumber(s.outstanding))}</span>
        <span class="sub">${state}</span>
      </button>`;
  };

  root.innerHTML = `
    <h1 class="page-title">Money owed</h1>

    <div class="debt-summary">
      ${card('payable')}
      ${card('receivable')}
    </div>

    <nav class="tabs debt-tabs" aria-label="Ledger side">
      ${[
        ['all', 'All', summary.payable.openCount + summary.receivable.openCount],
        ['payable', KIND_META.payable.plural, summary.payable.openCount],
        ['receivable', KIND_META.receivable.plural, summary.receivable.openCount],
      ].map(([kind, label, count]) =>
        `<button class="tab ${ui.kind === kind ? 'active' : ''}" data-kind="${kind}">${label}${count ? ` (${count})` : ''}</button>`).join('')}
    </nav>

    <div class="debt-toolbar">
      <button type="button" class="icon-btn debt-search-toggle" id="debt-search-toggle"
        aria-label="Search ${esc(sideLabel)}" aria-expanded="${ui.searchOpen || ui.query ? 'true' : 'false'}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      </button>
      <div class="debt-filter-scroll">
        <div class="debt-filter" role="tablist" aria-label="Status filter">
          ${FILTERS.map(([key, label]) =>
            `<button class="chip ${ui.status === key ? 'active' : ''}" data-filter="${key}">${label}</button>`).join('')}
        </div>
      </div>
    </div>

    ${ui.searchOpen || ui.query ? `
    <div class="debt-search-row">
      <input type="search" id="debt-search" class="debt-search" placeholder="Search ${esc(sideLabel)} by name" value="${esc(ui.query)}" autocomplete="off">
      <button type="button" class="icon-btn debt-search-close" id="debt-search-close" aria-label="Close search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </div>` : ''}

    ${rows.length === 0
      ? `<div class="empty-state"><strong>Nothing here</strong>${
          ui.query || ui.status !== 'all'
            ? 'No record matches this filter.'
            : `Add a ${ui.kind === 'all' ? 'payable or receivable' : ui.kind} to start tracking.`}</div>`
      : `<ul class="debt-list">
          ${rows.map((record) => {
            const info = debtInfo(record);
            const due = dueState(record, info, today);
            const sub = info.paid > 0 && info.remaining > 0
              ? `Rs ${formatNumber(info.paid)} paid · ${due.text}`
              : due.text;
            const moneyLabel = info.remaining === 0
              ? 'settled'
              : ui.kind === 'all' ? (record.kind === 'payable' ? 'payable' : 'receivable') : 'remaining';
            return `
              <li class="debt-row" data-debt-id="${esc(record.id)}">
                <div class="debt-main">
                  <div class="debt-name">${esc(record.person)} ${statusTag(record, info)}</div>
                  <div class="debt-meta"><span class="debt-due-text">${esc(sub)}</span>${due.chip}</div>
                </div>
                <div class="debt-money">
                  <div class="rem ${info.remaining === 0 ? 'settled' : ''}">Rs ${esc(formatNumber(info.remaining === 0 ? info.amount : info.remaining))}</div>
                  <div class="of ${info.remaining === 0 ? '' : ui.kind === 'all' ? record.kind : ''}">${moneyLabel}</div>
                </div>
              </li>`;
          }).join('')}
        </ul>`}

    <div class="action-bar debt-add-bar">
      <button class="btn btn-expense" id="debt-add-payable">- Payable</button>
      <button class="btn btn-income" id="debt-add-receivable">+ Receivable</button>
    </div>
  `;

  root.querySelectorAll('[data-card]').forEach((button) => {
    button.addEventListener('click', () => {
      ui.kind = button.dataset.card;
      ui.status = 'all';
      renderDebts(root, state);
    });
  });

  root.querySelectorAll('[data-kind]').forEach((button) => {
    button.addEventListener('click', () => {
      ui.kind = button.dataset.kind;
      ui.status = 'all';
      renderDebts(root, state);
    });
  });

  root.querySelectorAll('[data-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      ui.status = button.dataset.filter;
      renderDebts(root, state);
    });
  });

  const search = root.querySelector('#debt-search');
  search?.addEventListener('input', () => {
    ui.query = search.value;
    renderDebts(root, state);
    const next = root.querySelector('#debt-search');
    next.focus({ preventScroll: true });
    next.setSelectionRange(next.value.length, next.value.length);
  });

  root.querySelector('#debt-search-toggle').addEventListener('click', () => {
    ui.searchOpen = true;
    renderDebts(root, state);
    root.querySelector('#debt-search')?.focus({ preventScroll: true });
  });

  root.querySelector('#debt-search-close')?.addEventListener('click', () => {
    ui.query = '';
    ui.searchOpen = false;
    renderDebts(root, state);
  });

  // Keep the selected status chip visible in the single-line scroller.
  root.querySelector('.debt-filter .chip.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const filterScroll = root.querySelector('.debt-filter-scroll');
  const updateFilterFade = () => {
    if (!filterScroll) return;
    const atEnd = filterScroll.scrollLeft + filterScroll.clientWidth >= filterScroll.scrollWidth - 2;
    filterScroll.classList.toggle('at-end', atEnd);
  };
  filterScroll?.addEventListener('scroll', updateFilterFade, { passive: true });
  updateFilterFade();

  root.querySelector('#debt-add-payable').addEventListener('click', () => openDebtForm({ kind: 'payable', state }));
  root.querySelector('#debt-add-receivable').addEventListener('click', () => openDebtForm({ kind: 'receivable', state }));

  root.querySelectorAll('[data-debt-id]').forEach((row) => {
    row.addEventListener('click', () => openDebtDetail(row.dataset.debtId, state));
  });
}

// Add / edit form. `record` present means editing.
export async function openDebtForm({ kind = 'payable', record = null, state }) {
  const meta = KIND_META[record ? record.kind : kind];
  const editing = Boolean(record);
  const info = record ? debtInfo(record) : null;
  const reminderSettings = await getReminderSettings();
  const node = el(`
    <form novalidate>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">${editing ? `Edit ${meta.label.toLowerCase()}` : `New ${meta.label.toLowerCase()}`}</h2>
      <div class="type-banner ${meta.txType === 'income' ? 'income' : 'expense'}" style="height:66px;font-size:22px">
        <span class="type-sign">${meta.txType === 'income' ? '+' : '−'}</span>
        <span class="type-word">${esc(meta.label)}</span>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="debt-person">Person</label>
        <input type="text" id="debt-person" maxlength="60" placeholder="Name" value="${record ? esc(record.person) : ''}" autocomplete="off" required>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="debt-amount">Amount (PKR)</label>
        <input type="number" id="debt-amount" inputmode="numeric" min="1" step="1" placeholder="0" value="${record ? record.amount : ''}" required>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="debt-date">Date</label>
        <input type="date" id="debt-date" value="${esc(record ? record.date : uiToday())}" required>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="debt-due">Due date (optional)</label>
        <input type="date" id="debt-due" value="${esc(record?.dueDate || '')}">
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="debt-note">Description (optional)</label>
        <textarea id="debt-note" maxlength="200" placeholder="What is it for?">${record ? esc(record.note || '') : ''}</textarea>
      </div>

      <label class="switch-row">
        <span>
          <span class="switch-title">Reminder</span>
          <span class="list-sub">${esc(timeLabel(reminderSettings.time))} on the due date, then daily while overdue</span>
        </span>
        <input type="checkbox" id="debt-reminder" ${!record || record.reminder !== false ? 'checked' : ''}>
      </label>

      ${editing && info.paid > 0
        ? `<p class="muted" style="margin-top:12px">Rs ${esc(formatNumber(info.paid))} already settled. The amount cannot go below that.</p>`
        : ''}

      <div class="sheet-actions">
        <button type="button" class="btn btn-ghost btn-block" id="debt-cancel">Cancel</button>
        <button type="submit" class="btn ${meta.txType === 'income' ? 'btn-income' : 'btn-expense'} btn-block">${editing ? 'Save' : 'Add'}</button>
      </div>
    </form>
  `);

  openSheet(node);
  node.querySelector('#debt-person').focus({ preventScroll: true });
  node.querySelector('#debt-cancel').addEventListener('click', () => {
    closeSheet();
    if (editing) openDebtDetail(record.id, state);
  });

  node.addEventListener('submit', async (e) => {
    e.preventDefault();
    const person = node.querySelector('#debt-person').value.trim();
    const amount = node.querySelector('#debt-amount').value.trim();
    const date = node.querySelector('#debt-date').value;
    const dueDate = node.querySelector('#debt-due').value;
    const note = node.querySelector('#debt-note').value.trim();
    const reminder = node.querySelector('#debt-reminder').checked;
    const error = validateDebtInput({ person, amount });
    if (error) {
      toast(error);
      return;
    }
    if (!date) {
      toast('Pick a date');
      return;
    }
    const payload = { person, amount: Number(amount), date, dueDate, note, reminder };
    try {
      let saved;
      if (editing) {
        saved = await updateDebt(record.id, payload);
      } else {
        saved = await createDebt({ ...payload, kind });
      }
      closeSheet();
      emitChanged();
      toast(editing ? 'Record updated' : `${meta.label} added`);
      openDebtDetail(saved.id, state);
    } catch (err) {
      toast(err.message || 'Could not save');
    }
  });
}

// Detail: status, three amounts, due date, settlement history and actions.
export async function openDebtDetail(id, state, preset = null) {
  const record = preset || await getDebt(id);
  if (!record) {
    toast('That record no longer exists');
    return;
  }
  const info = debtInfo(record);
  const meta = KIND_META[record.kind];
  const overdue = isOverdue(record);
  const reminderSettings = await getReminderSettings();
  const today = todayStr();
  const payments = (record.payments || []).slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const node = el(`
    <div>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">${esc(record.person)}</h2>
      <div class="debt-detail-head">
        ${statusTag(record, info)}
        <span class="debt-due ${overdue ? 'overdue' : ''}">${record.dueDate
          ? `${esc(formatDateShort(record.dueDate))} · ${esc(dueLabel(record, today))}`
          : 'No due date'}</span>
      </div>

      <div class="debt-stats">
        <div class="box">
          <span class="caps-sm">Original</span>
          <span class="value">Rs ${esc(formatNumber(info.amount))}</span>
        </div>
        <div class="box">
          <span class="caps-sm">${record.kind === 'payable' ? 'Paid' : 'Received'}</span>
          <span class="value">Rs ${esc(formatNumber(info.paid))}</span>
        </div>
        <div class="box">
          <span class="caps-sm">Remaining</span>
          <span class="value ${info.remaining === 0 ? 'done' : ''}">Rs ${esc(formatNumber(info.remaining))}</span>
        </div>
      </div>

      ${record.note ? `<p class="debt-note">${esc(record.note)}</p>` : ''}
      ${overdue ? `<p class="debt-note overdue-note">${overdueDays(record, today)} day${overdueDays(record, today) === 1 ? '' : 's'} overdue.</p>` : ''}

      <div class="debt-actions">
        ${info.remaining > 0
          ? `<button class="btn ${record.kind === 'payable' ? 'btn-expense' : 'btn-income'} btn-block" id="debt-settle">${esc(meta.action)}</button>`
          : `<div class="debt-done">Fully settled. Its payment history stays below.</div>`}
        <div class="debt-action-row">
          <button class="btn btn-ghost btn-block" id="debt-edit">Edit</button>
          <button class="btn btn-ghost btn-block" id="debt-delete">Delete</button>
        </div>
      </div>

      <label class="switch-row">
        <span>
          <span class="switch-title">Reminder</span>
          <span class="list-sub">${record.dueDate
            ? `${esc(dueLabel(record, today))} · ${esc(timeLabel(reminderSettings.time))}`
            : 'Add a due date to schedule a reminder'}</span>
        </span>
        <input type="checkbox" id="debt-reminder-toggle" ${record.reminder !== false ? 'checked' : ''} ${record.dueDate ? '' : 'disabled'}>
      </label>

      <div class="caps-sm" style="margin:22px 0 4px">Settlement history</div>
      ${payments.length === 0
        ? '<p class="muted" style="margin:6px 0 0">No payments yet.</p>'
        : `<ul class="settle-list">
            ${payments.map((p) => `
              <li class="settle-row" data-settle="${esc(p.id)}">
                <div class="grow">
                  <div class="list-title">Rs ${esc(formatNumber(p.amount))} · ${esc(p.account)}</div>
                  <div class="list-sub">${esc(formatDateShort(p.date))}${p.note ? ` · ${esc(p.note)}` : ''}</div>
                </div>
                <button class="icon-btn settle-del" data-del-settle="${esc(p.id)}" aria-label="Remove payment">${TRASH}</button>
              </li>`).join('')}
          </ul>`}
    </div>
  `);

  openSheet(node);

  const reopen = async (next = null) => openDebtDetail(record.id, state, next);

  node.querySelector('#debt-settle')?.addEventListener('click', () => {
    openSettleSheet(record, state);
  });

  node.querySelector('#debt-edit').addEventListener('click', () => {
    openDebtForm({ record, state });
  });

  node.querySelector('#debt-delete').addEventListener('click', async () => {
    const txs = payments.length;
    const ok = await confirmSheet({
      title: `Delete "${record.person}"?`,
      message: txs > 0
        ? `${txs} payment${txs === 1 ? '' : 's'} will be removed too, with ${txs === 1 ? 'its' : 'their'} account transaction${txs === 1 ? '' : 's'}.`
        : 'This record has no payments.',
      confirmText: 'Delete',
    });
    if (!ok) {
      reopen();
      return;
    }
    await deleteDebt(record.id);
    closeSheet();
    emitChanged();
    toast('Record deleted');
  });

  node.querySelector('#debt-reminder-toggle').addEventListener('change', async (e) => {
    const reminder = e.target.checked;
    try {
      const saved = await updateDebt(record.id, { reminder });
      emitChanged();
      toast(reminder ? 'Reminder on' : 'Reminder off');
      reopen(saved);
    } catch (err) {
      toast(err.message || 'Could not update');
    }
  });

  node.querySelectorAll('[data-del-settle]').forEach((button) => {
    button.addEventListener('click', async (e) => {
      e.stopPropagation();
      const settlementId = button.dataset.delSettle;
      const payment = (record.payments || []).find((p) => p.id === settlementId);
      if (!payment) return;
      const ok = await confirmSheet({
        title: 'Remove this payment?',
        message: `Rs ${formatNumber(payment.amount)} on ${formatDateShort(payment.date)} will be removed from ${payment.account} and from the history.`,
        confirmText: 'Remove',
      });
      if (!ok) {
        reopen();
        return;
      }
      try {
        const saved = await removeSettlement(record.id, settlementId);
        emitChanged();
        toast('Payment removed');
        reopen(saved);
      } catch (err) {
        toast(err.message || 'Could not remove');
      }
    });
  });
}

// Record payment / received. Partial and full settlements both use this.
export async function openSettleSheet(record, state) {
  const info = debtInfo(record);
  const meta = KIND_META[record.kind];
  const accounts = withUsed(state.accounts || await listAccounts(), state.transactions || []);
  let account = accounts[0] || 'Cash';
  let saving = false;

  const node = el(`
    <form novalidate>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">${esc(meta.action)}</h2>
      <p class="muted" style="margin-top:-10px">${esc(record.person)} · remaining Rs ${esc(formatNumber(info.remaining))}</p>

      <div class="field">
        <label class="field-label caps-sm" for="settle-amount">Amount (PKR)</label>
        <input type="number" id="settle-amount" inputmode="numeric" min="1" step="1" value="${info.remaining}" required>
      </div>

      <div class="field">
        <span class="field-label caps-sm">Account</span>
        <div class="chips" id="settle-accounts">${accountChipsHTML(accounts, account)}</div>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="settle-date">Date</label>
        <input type="date" id="settle-date" value="${uiToday()}" required>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="settle-note">Note (optional)</label>
        <input type="text" id="settle-note" maxlength="120" placeholder="Reference or remark" autocomplete="off">
      </div>

      <p class="muted">${record.kind === 'payable'
        ? `This deducts the amount from the selected account.`
        : 'This adds the amount to the selected account.'}</p>

      <div class="sheet-actions">
        <button type="button" class="btn btn-ghost btn-block" id="settle-cancel">Cancel</button>
        <button type="submit" class="btn ${record.kind === 'payable' ? 'btn-expense' : 'btn-income'} btn-block" id="settle-save">Save</button>
      </div>
    </form>
  `);

  openSheet(node);
  node.querySelector('#settle-amount').focus({ preventScroll: true });
  node.querySelector('#settle-amount').select();

  node.querySelector('#settle-cancel').addEventListener('click', () => openDebtDetail(record.id, state));

  node.querySelector('#settle-accounts').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    account = chip.dataset.account;
    for (const c of node.querySelectorAll('#settle-accounts .chip')) c.classList.toggle('active', c === chip);
  });

  node.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saving) return;
    const raw = node.querySelector('#settle-amount').value.trim();
    const error = paymentError(record, raw);
    if (error) {
      toast(error);
      return;
    }
    const date = node.querySelector('#settle-date').value;
    if (!date) {
      toast('Pick a date');
      return;
    }
    const note = node.querySelector('#settle-note').value.trim();
    saving = true;
    const button = node.querySelector('#settle-save');
    button.disabled = true;
    try {
      const result = await recordSettlement(record.id, { amount: Number(raw), account, date, note });
      closeSheet();
      emitChanged();
      toast(record.kind === 'payable' ? 'Payment recorded' : 'Collection recorded');
      openDebtDetail(record.id, state, result.record);
    } catch (err) {
      saving = false;
      button.disabled = false;
      toast(err.message || 'Could not save');
    }
  });
}

// Used by a notification tap: load fresh data and pick out the record. The
// caller navigates to the ledger and opens the detail sheet.
export async function prepareDebtFromNotification(recordId, state) {
  state.debts = await listDebts();
  const record = state.debts.find((r) => r.id === recordId);
  if (!record) return null;
  state.debtsUi = { kind: record.kind, status: 'all', query: '' };
  return record;
}
