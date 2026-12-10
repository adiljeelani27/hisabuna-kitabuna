// Search and filter sheet, opened from the right header icon.

import { resolveCategoryName, sortNewestFirst } from '../calc.js';
import { withUsed } from '../accounts.js';
import { formatNumber, formatDateShort } from '../format.js';
import { esc, el, openSheet } from '../ui.js';
import { openTransactionSheet } from './transaction.js';

export function openSearchSheet(state) {
  const filters = { text: '', type: 'all', categoryId: 'all', account: 'all' };
  const accountOptions = withUsed(state.accounts || [], state.transactions);
  const node = el(`
    <div>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">Search &amp; filter</h2>

      <div class="field">
        <input type="search" id="q" placeholder="Search category, note, account..." autocomplete="off">
      </div>

      <div class="field">
        <span class="field-label caps-sm">Type</span>
        <div class="chips" id="type-chips">
          <button type="button" class="chip active" data-type="all">All</button>
          <button type="button" class="chip" data-type="income">Income</button>
          <button type="button" class="chip" data-type="expense">Expense</button>
        </div>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="f-cat">Category</label>
        <select id="f-cat">
          <option value="all">All categories</option>
          ${state.categories.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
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
      <ul class="tx-list" id="results"></ul>
    </div>
  `);
  openSheet(node);

  let current = [];
  const draw = () => {
    const rows = sortNewestFirst(state.transactions).filter((t) => {
      if (filters.type !== 'all' && t.type !== filters.type) return false;
      if (filters.categoryId !== 'all' && t.categoryId !== filters.categoryId) return false;
      if (filters.account !== 'all' && t.account !== filters.account) return false;
      if (filters.text) {
        const name = resolveCategoryName(t.categoryId, state.categories).toLowerCase();
        const hay = `${name} ${t.note || ''} ${t.account}`.toLowerCase();
        if (!hay.includes(filters.text.toLowerCase())) return false;
      }
      return true;
    });
    current = rows;
    node.querySelector('#result-count').textContent = String(rows.length);
    node.querySelector('#results').innerHTML = rows.length === 0
      ? '<li class="empty-state">No matching transactions.</li>'
      : rows.map((t) => {
        const name = resolveCategoryName(t.categoryId, state.categories);
        return `
          <li class="tx-row" data-id="${esc(t.id)}">
            <div class="tx-main">
              <div class="tx-name">${esc(name)}</div>
              <div class="tx-sub">${esc(t.account)} · ${esc(formatDateShort(t.date))}${t.note ? ` · ${esc(t.note)}` : ''}</div>
            </div>
            <div class="tx-divider"></div>
            <div class="tx-amount ${t.type}">${t.type === 'income' ? '+' : '-'}${esc(formatNumber(t.amount))}</div>
          </li>`;
      }).join('');
  };

  node.querySelector('#q').addEventListener('input', (e) => { filters.text = e.target.value.trim(); draw(); });
  node.querySelector('#type-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    filters.type = chip.dataset.type;
    for (const c of node.querySelectorAll('#type-chips .chip')) c.classList.toggle('active', c === chip);
    draw();
  });
  node.querySelector('#f-cat').addEventListener('change', (e) => { filters.categoryId = e.target.value; draw(); });
  node.querySelector('#f-acc').addEventListener('change', (e) => { filters.account = e.target.value; draw(); });
  node.querySelector('#results').addEventListener('click', (e) => {
    const row = e.target.closest('.tx-row');
    if (!row) return;
    const tx = current.find((t) => t.id === row.dataset.id);
    if (tx) openTransactionSheet({ tx });
  });

  draw();
}
