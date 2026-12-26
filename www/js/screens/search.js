// Search and filter sheet, opened from the right header icon. One box covers
// the cashbook transactions and the Liabilities & Receivables records.

import { displayCategoryName, sortTransactions } from '../calc.js';
import { withUsed } from '../accounts.js';
import { debtInfo, statusLabel, sortDebts, dueLabel, todayStr } from '../debts.js';
import { dueState } from '../debt-view.js';
import { formatNumber, formatDateShort } from '../format.js';
import { esc, el, openSheet } from '../ui.js';
import { openTransactionSheet } from './transaction.js';
import { openTransferSheet } from './transfer.js';
import { openDebtDetail } from './debts.js';

export function openSearchSheet(state) {
  const filters = { text: '', type: 'all', categoryId: 'all', account: 'all' };
  const accountOptions = withUsed(state.accounts || [], state.transactions);
  const node = el(`
    <div>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">Search &amp; filter</h2>

      <div class="field">
        <input type="search" id="q" placeholder="Search everything..." autocomplete="off">
      </div>

      <div class="field">
        <span class="field-label caps-sm">Show</span>
        <div class="chips" id="type-chips">
          <button type="button" class="chip active" data-type="all">All</button>
          <button type="button" class="chip" data-type="income">Income</button>
          <button type="button" class="chip" data-type="expense">Expense</button>
          <button type="button" class="chip" data-type="transfer">Transfer</button>
          <button type="button" class="chip" data-type="payable">Payable</button>
          <button type="button" class="chip" data-type="receivable">Receivable</button>
        </div>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="f-cat">Category</label>
        <select id="f-cat">
          <option value="all">All categories</option>
          ${['income', 'expense'].map((type) => {
            const list = state.categories.filter((c) => c.type === type);
            if (list.length === 0) return '';
            return `<optgroup label="${type === 'income' ? 'Income' : 'Expense'}">
              ${list.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
            </optgroup>`;
          }).join('')}
        </select>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="f-acc">Account</label>
        <select id="f-acc">
          <option value="all">All accounts</option>
          ${accountOptions.map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join('')}
        </select>
      </div>

      <div class="row-between history-head" style="padding-top:10px">
        <span class="caps">Results</span>
        <span class="caps" id="result-count">0</span>
      </div>
      <div id="search-results"></div>
    </div>
  `);
  openSheet(node);

  let currentTx = [];
  const draw = () => {
    const today = todayStr();
    const text = filters.text.toLowerCase();
    const txType = filters.type === 'all' || filters.type === 'income' || filters.type === 'expense' || filters.type === 'transfer';
    // Category and account belong to transactions, so a debt kind (or one of
    // those filters) narrows the list to the cashbook side.
    const debtType = (filters.type === 'all' || filters.type === 'payable' || filters.type === 'receivable')
      && filters.categoryId === 'all' && filters.account === 'all';

    currentTx = !txType ? [] : sortTransactions(state.transactions, state.sortTx, {
      accounts: state.accounts,
      categories: state.categories,
    }).filter((t) => {
      if (filters.type !== 'all' && t.type !== filters.type) return false;
      if (filters.categoryId !== 'all' && t.categoryId !== filters.categoryId) return false;
      if (filters.account !== 'all' && t.account !== filters.account && t.toAccount !== filters.account) return false;
      if (text) {
        const name = displayCategoryName(t, state.categories);
        const hay = `${name} ${t.note || ''} ${t.account} ${t.toAccount || ''} ${t.amount} ${t.date} ${formatDateShort(t.date)}`;
        if (!hay.toLowerCase().includes(text)) return false;
      }
      return true;
    });

    const debtRows = !debtType ? [] : sortDebts((state.debts || []).filter((record) => {
      if (filters.type !== 'all' && record.kind !== filters.type) return false;
      if (text) {
        const info = debtInfo(record);
        const hay = `${record.person} ${record.note || ''} ${record.kind}`
          + ` ${statusLabel(record.kind, info.status)} ${record.amount} ${info.remaining}`
          + ` ${record.date || ''} ${record.dueDate || ''} ${dueLabel(record, today)}`;
        if (!hay.toLowerCase().includes(text)) return false;
      }
      return true;
    }), state.sortDebts);

    const txHTML = currentTx.map((t) => {
      const transfer = t.type === 'transfer';
      const name = displayCategoryName(t, state.categories);
      const sub = transfer
        ? `${esc(t.account)} → ${esc(t.toAccount)} · ${esc(formatDateShort(t.date))}`
        : `${esc(t.account)} · ${esc(formatDateShort(t.date))}`;
      const amount = transfer
        ? `Rs ${esc(formatNumber(t.amount))}`
        : `${t.type === 'income' ? '+' : '-'}${esc(formatNumber(t.amount))}`;
      return `
        <li class="tx-row" data-id="${esc(t.id)}">
          <div class="tx-main">
            <div class="tx-name">${esc(name)}</div>
            <div class="tx-sub">${sub}${t.note ? ` · ${esc(t.note)}` : ''}</div>
          </div>
          <div class="tx-divider"></div>
          <div class="tx-amount ${t.type}">${amount}</div>
        </li>`;
    }).join('');

    const debtHTML = debtRows.map((record) => {
      const info = debtInfo(record);
      const due = dueState(record, info, today);
      const settled = info.status === 'settled';
      const partial = info.status === 'partial';
      const amount = settled ? info.amount : info.remaining;
      const sign = settled ? '' : record.kind === 'payable' ? '-' : '+';
      const tag = partial
        ? '<span class="status partial">Partial</span>'
        : settled
          ? `<span class="status settled">${record.kind === 'payable' ? 'Paid' : 'Received'}</span>`
          : '';
      return `
        <li class="debt-row" data-debt-id="${esc(record.id)}">
          <div class="debt-main">
            <div class="debt-name">${esc(record.person)}</div>
            <div class="debt-sub">
              <span class="debt-date">${record.date ? esc(formatDateShort(record.date)) : ''}</span>
              ${tag}
              ${due.chip}
            </div>
          </div>
          <div class="debt-amount ${settled ? 'settled' : record.kind}">${sign}${esc(formatNumber(amount))}</div>
        </li>`;
    }).join('');

    const groups = [];
    if (currentTx.length) {
      groups.push(`<div class="result-group-head"><span>Cashbook</span><span>${currentTx.length}</span></div>
        <ul class="tx-list">${txHTML}</ul>`);
    }
    if (debtRows.length) {
      groups.push(`<div class="result-group-head"><span>Liabilities &amp; Receivables</span><span>${debtRows.length}</span></div>
        <ul class="debt-list">${debtHTML}</ul>`);
    }
    node.querySelector('#result-count').textContent = String(currentTx.length + debtRows.length);
    node.querySelector('#search-results').innerHTML = groups.length
      ? groups.join('')
      : '<div class="empty-state">No matching records.</div>';
  };

  node.querySelector('#q').addEventListener('input', (e) => { filters.text = e.target.value.trim(); draw(); });
  node.querySelector('#type-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    filters.type = chip.dataset.type;
    // Category/account are cashbook filters; clear them when a debt kind is picked.
    if (filters.type === 'payable' || filters.type === 'receivable') {
      filters.categoryId = 'all';
      filters.account = 'all';
      node.querySelector('#f-cat').value = 'all';
      node.querySelector('#f-acc').value = 'all';
    }
    for (const c of node.querySelectorAll('#type-chips .chip')) c.classList.toggle('active', c === chip);
    draw();
  });
  node.querySelector('#f-cat').addEventListener('change', (e) => { filters.categoryId = e.target.value; draw(); });
  node.querySelector('#f-acc').addEventListener('change', (e) => { filters.account = e.target.value; draw(); });
  node.querySelector('#search-results').addEventListener('click', (e) => {
    const txRow = e.target.closest('.tx-row');
    if (txRow) {
      const tx = currentTx.find((t) => t.id === txRow.dataset.id);
      if (tx && tx.type === 'transfer') openTransferSheet({ tx });
      else if (tx) openTransactionSheet({ tx });
      return;
    }
    const debtRow = e.target.closest('.debt-row');
    if (debtRow) openDebtDetail(debtRow.dataset.debtId, state);
  });

  draw();
}
