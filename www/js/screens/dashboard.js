// Dashboard: balance block, period tabs, history list and the account bubble.

import { summarize, filterPeriod, sortNewestFirst, splitAmount, resolveCategoryName } from '../calc.js';
import { formatNumber, formatDateShort, periodLabel } from '../format.js';
import { esc, periodTabsHTML } from '../ui.js';
import { openTransactionSheet, openCategoryAssign } from './transaction.js';
import { openAccountsSheet } from './accounts.js';

export function renderDashboard(root, state) {
  const rows = sortNewestFirst(filterPeriod(state.transactions, state.period));
  const sum = summarize(rows);
  const split = splitAmount(sum.balance);
  const netLabel = sum.net > 0 ? `+${formatNumber(sum.net)}` : formatNumber(sum.net);
  const byId = new Map(state.transactions.map((t) => [t.id, t]));

  root.innerHTML = `
    <div class="row-between balance-head">
      <span class="caps">Balance</span>
      <span class="caps" id="period-label">${esc(periodLabel(state.period))}</span>
    </div>

    <div class="balance-block">
      <div class="balance-half dark">
        <div class="pct">${sum.spentPct === null ? '' : `Spent ${sum.spentPct}%`}</div>
        <div class="balance-foot">
          <span class="caps-sm">Out</span>
          <span class="amount">Rs ${esc(formatNumber(sum.out))}</span>
        </div>
      </div>
      <div class="balance-half lime">
        <div class="pct">${sum.leftPct === null ? '' : `Left ${sum.leftPct}%`}</div>
        <div class="balance-foot">
          <span class="caps-sm">In</span>
          <span class="amount">Rs ${esc(formatNumber(sum.in))}</span>
        </div>
      </div>
      <div class="balance-num-row">
        <div class="balance-num head"><span class="rs">Rs</span>${esc(split.head)}</div>
        <div class="balance-num tail">${esc(split.tail)}</div>
      </div>
      <button class="fab" id="fab-accounts" aria-label="Account breakdown"><span>&#9678;</span></button>
    </div>

    <nav class="tabs" aria-label="Period">
      ${periodTabsHTML(state.period)}
    </nav>

    <div class="row-between history-head">
      <span class="caps">History</span>
      <span class="caps">Net ${esc(netLabel)}</span>
    </div>

    ${rows.length === 0
      ? `<div class="empty-state"><strong>Nothing here yet</strong>Tap + INCOME or - EXPENSE to add your first transaction.</div>`
      : `<ul class="tx-list">
          ${rows.map((t) => {
            const name = resolveCategoryName(t.categoryId, state.categories);
            const uncategorized = name === 'Uncategorized';
            return `
              <li class="tx-row" data-id="${esc(t.id)}">
                <div class="tx-main">
                  <div class="tx-name">${esc(name)}</div>
                  <div class="tx-sub">${esc(t.account)} · ${uncategorized
                    ? '<span class="link" data-assign="1">Add category</span>'
                    : esc(formatDateShort(t.date))}</div>
                </div>
                <div class="tx-divider"></div>
                <div class="tx-amount ${t.type}">${t.type === 'income' ? '+' : '-'}${esc(formatNumber(t.amount))}</div>
              </li>`;
          }).join('')}
        </ul>`}
  `;

  root.onclick = (e) => {
    const tab = e.target.closest('.tab');
    if (tab) {
      state.period = tab.dataset.period;
      renderDashboard(root, state);
      return;
    }
    if (e.target.closest('#fab-accounts')) {
      openAccountsSheet(state.transactions);
      return;
    }
    const assign = e.target.closest('[data-assign]');
    const row = e.target.closest('.tx-row');
    if (!row) return;
    const tx = byId.get(row.dataset.id);
    if (!tx) return;
    if (assign) {
      e.stopPropagation();
      openCategoryAssign(tx);
      return;
    }
    openTransactionSheet({ tx });
  };
}
