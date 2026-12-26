// Dashboard: balance block, period tabs, history list and the account bubble.

import { summarize, filterPeriod, sortTransactions, displayCategoryName, barWidths } from '../calc.js';
import { formatNumber, formatDateShort, periodLabel } from '../format.js';
import { esc, periodTabsHTML, confirmSheet, toast } from '../ui.js';
import { del } from '../db.js';
import { removeSettlement } from '../debt-store.js';
import { openTransactionSheet, openCategoryAssign } from './transaction.js';
import { openTransferSheet } from './transfer.js';
import { openAccountsSheet } from './accounts.js';

const TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
const HOLD_MS = 500;

// One transaction can be revealed at a time. `suppress` swallows the click
// that follows a long press so the edit sheet does not open by accident.
let pressTimer = null;
let pressStart = null;
let activeRow = null;
let docListener = null;
const suppress = { id: null, at: 0 };

function deactivateRow() {
  if (activeRow) activeRow.classList.remove('long-pressed');
  activeRow = null;
  if (docListener) {
    document.removeEventListener('pointerdown', docListener, true);
    docListener = null;
  }
}

function activateRow(row) {
  deactivateRow();
  activeRow = row;
  row.classList.add('long-pressed');
  suppress.id = row.dataset.id;
  suppress.at = Date.now();
  // Chrome drops a console error if vibrate runs without a real tap, so only
  // buzz when the user has actually interacted with the page.
  if (navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(15);
  // Any press outside the delete button closes the revealed action.
  docListener = (e) => {
    if (e.target.closest('[data-delete]')) return;
    deactivateRow();
  };
  document.addEventListener('pointerdown', docListener, true);
}

// Deleting a settlement transaction must also take it off the liability
// record, otherwise the debt would still look partly paid.
async function deleteTransaction(tx, categories = []) {
  const name = displayCategoryName(tx, categories);
  const transfer = tx.type === 'transfer';
  const detail = transfer
    ? `Transfer · Rs ${formatNumber(tx.amount)} from ${tx.account} to ${tx.toAccount} on ${formatDateShort(tx.date)} will be removed and both balances updated.`
    : `${name} · Rs ${formatNumber(tx.amount)} on ${formatDateShort(tx.date)} will be removed${tx.debtId ? ', and its liability record will be updated.' : '.'}`;
  const ok = await confirmSheet({
    title: transfer ? 'Delete transfer?' : 'Delete transaction?',
    message: detail,
    confirmText: 'Delete',
  });
  if (!ok) return;
  if (tx.debtId && tx.settlementId) {
    try {
      await removeSettlement(tx.debtId, tx.settlementId);
    } catch {
      await del('transactions', tx.id);
    }
  } else {
    await del('transactions', tx.id);
  }
  toast(transfer ? 'Transfer deleted' : 'Transaction deleted');
  document.dispatchEvent(new Event('cashbook:data-changed'));
}

export function renderDashboard(root, state) {
  deactivateRow();
  const rows = sortTransactions(filterPeriod(state.transactions, state.period), state.sortTx, {
    accounts: state.accounts,
    categories: state.categories,
  });
  const sum = summarize(rows);
  const widths = barWidths(sum);
  const warning = sum.spentPct !== null && sum.spentPct >= 95;
  const netLabel = sum.net > 0 ? `+${formatNumber(sum.net)}` : formatNumber(sum.net);
  const byId = new Map(state.transactions.map((t) => [t.id, t]));

  // Same content drawn twice: cream text clipped to the dark segment and ink
  // text clipped to the lime segment, so digits stay readable at any split.
  const content = `
    <div class="balance-top">
      <div class="pct">${sum.spentPct === null ? '' : `Spent ${sum.spentPct}%`}</div>
      <div class="pct">${sum.leftPct === null ? '' : `Left ${sum.leftPct}%`}</div>
    </div>
    <div class="balance-numberwrap">
      <div class="balance-number"><span class="rs">Rs</span>${esc(formatNumber(sum.balance))}</div>
    </div>
    <div class="balance-bottom">
      <div class="bl-left">
        <span class="caps-sm">Out</span>
        <span class="amount">Rs ${esc(formatNumber(sum.out))}</span>
      </div>
      <div class="bl-right">
        <span class="caps-sm">In</span>
        <span class="amount">Rs ${esc(formatNumber(sum.in))}</span>
      </div>
    </div>`;

  root.innerHTML = `
    <div class="row-between balance-head">
      <span class="caps">Balance</span>
      <span class="caps" id="period-label">${esc(periodLabel(state.period))}</span>
    </div>

    <div class="balance-block${warning ? ' danger' : ''}" style="--spent: ${widths.spent}%">
      <div class="balance-seg dark"></div>
      <div class="balance-seg lime"></div>
      <div class="balance-layer cream">${content}</div>
      <div class="balance-layer ink" aria-hidden="true">${content}</div>
      <button class="balance-hit" aria-label="Accounts breakdown"></button>
    </div>

    <nav class="tabs" aria-label="Period">
      ${periodTabsHTML(state.period)}
    </nav>

    <div class="row-between history-head">
      <span class="caps">History</span>
      <span class="caps">Net ${esc(netLabel)}</span>
    </div>

    ${rows.length === 0
      ? `<div class="empty-state"><strong>Nothing here yet</strong></div>`
      : `<ul class="tx-list">
          ${rows.map((t) => {
            const transfer = t.type === 'transfer';
            const name = displayCategoryName(t, state.categories);
            const uncategorized = !transfer && name === 'Uncategorized';
            const sub = transfer
              ? `${esc(t.account)} → ${esc(t.toAccount)} · ${esc(formatDateShort(t.date))}`
              : `${esc(t.account)} · ${uncategorized
                ? '<span class="link" data-assign="1">Add category</span>'
                : esc(formatDateShort(t.date))}`;
            const amount = transfer
              ? `Rs ${esc(formatNumber(t.amount))}`
              : `${t.type === 'income' ? '+' : '-'}${esc(formatNumber(t.amount))}`;
            return `
              <li class="tx-row" data-id="${esc(t.id)}">
                <div class="tx-main">
                  <div class="tx-name">${esc(name)}</div>
                  <div class="tx-sub">${sub}</div>
                </div>
                <div class="tx-divider"></div>
                <div class="tx-amount ${t.type}">${amount}</div>
                <button type="button" class="tx-quick-delete" data-delete="1" aria-label="Delete ${transfer ? 'transfer' : 'transaction'}" tabindex="-1">${TRASH}</button>
              </li>`;
          }).join('')}
        </ul>`}
  `;

  root.onpointerdown = (e) => {
    const row = e.target.closest('.tx-row');
    if (!row || e.target.closest('[data-delete]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pressStart = { x: e.clientX, y: e.clientY };
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      pressTimer = null;
      activateRow(row);
    }, HOLD_MS);
  };

  root.onpointermove = (e) => {
    if (!pressTimer || !pressStart) return;
    if (Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > 10) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  };

  const endPress = () => {
    clearTimeout(pressTimer);
    pressTimer = null;
    pressStart = null;
  };
  root.onpointerup = endPress;
  root.onpointercancel = endPress;
  root.onpointerleave = endPress;
  root.oncontextmenu = (e) => {
    if (e.target.closest('.tx-row')) e.preventDefault();
  };

  root.onclick = (e) => {
    const tab = e.target.closest('.tab');
    if (tab) {
      state.period = tab.dataset.period;
      renderDashboard(root, state);
      return;
    }
    if (e.target.closest('.balance-hit')) {
      openAccountsSheet(state.transactions, state.accounts, { readOnly: true });
      return;
    }
    const deleteButton = e.target.closest('[data-delete]');
    const row = e.target.closest('.tx-row');
    if (deleteButton && row) {
      e.stopPropagation();
      const tx = byId.get(row.dataset.id);
      deactivateRow();
      if (tx) deleteTransaction(tx, state.categories);
      return;
    }
    if (!row) return;
    const tx = byId.get(row.dataset.id);
    if (!tx) return;
    // The long press itself must not open the edit sheet.
    if (row.dataset.id === suppress.id && Date.now() - suppress.at < 700) {
      suppress.id = null;
      return;
    }
    const assign = e.target.closest('[data-assign]');
    if (assign) {
      e.stopPropagation();
      openCategoryAssign(tx);
      return;
    }
    if (tx.type === 'transfer') openTransferSheet({ tx });
    else openTransactionSheet({ tx });
  };
}
