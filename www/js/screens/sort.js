// Sort sheet shared by the cashbook history and the Liabilities & Receivables
// ledger. Picking a choice closes the sheet and the visible list redraws at once.

import { esc, el, openSheet, closeSheet } from '../ui.js';
import { withUsed } from '../accounts.js';

export const DEFAULT_TX_SORT = { key: 'date', dir: 'desc' };
export const DEFAULT_DEBT_SORT = { key: 'date', dir: 'desc' };

function sameSort(a, b) {
  if (!a || !b) return false;
  return a.key === b.key
    && (a.dir || '') === (b.dir || '')
    && (a.account || '') === (b.account || '');
}

function txGroups(state) {
  const accounts = withUsed(state.accounts || [], state.transactions || []);
  return [
    { label: 'Date & Time', choices: [
      { label: 'Newest First', sort: { key: 'date', dir: 'desc' } },
      { label: 'Oldest First', sort: { key: 'date', dir: 'asc' } },
    ] },
    { label: 'Amount', choices: [
      { label: 'Highest First', sort: { key: 'amount', dir: 'desc' } },
      { label: 'Lowest First', sort: { key: 'amount', dir: 'asc' } },
    ] },
    { label: 'Transaction Type', choices: [
      { label: 'Income First', sort: { key: 'type', dir: 'asc' } },
      { label: 'Expense First', sort: { key: 'type', dir: 'desc' } },
    ] },
    { label: 'Category', choices: [
      { label: 'A–Z', sort: { key: 'category', dir: 'asc' } },
      { label: 'Z–A', sort: { key: 'category', dir: 'desc' } },
    ] },
    { label: 'Account', choices: accounts.map((account) => ({
      label: `${account} First`,
      sort: { key: 'account', account },
    })) },
  ];
}

function debtGroups() {
  return [
    { label: 'Date & Time', choices: [
      { label: 'Newest First', sort: { key: 'date', dir: 'desc' } },
      { label: 'Oldest First', sort: { key: 'date', dir: 'asc' } },
    ] },
    { label: 'Amount', choices: [
      { label: 'Highest First', sort: { key: 'amount', dir: 'desc' } },
      { label: 'Lowest First', sort: { key: 'amount', dir: 'asc' } },
    ] },
    { label: 'Transaction Type', choices: [
      { label: 'Payables First', sort: { key: 'type', dir: 'asc' } },
      { label: 'Receivables First', sort: { key: 'type', dir: 'desc' } },
    ] },
    { label: 'Payment Status', choices: [
      { label: 'Pending First', sort: { key: 'status', dir: 'asc' } },
      { label: 'Paid First', sort: { key: 'status', dir: 'desc' } },
    ] },
    { label: 'Due Date', choices: [
      { label: 'Soonest First', sort: { key: 'due', dir: 'asc' } },
      { label: 'Latest First', sort: { key: 'due', dir: 'desc' } },
    ] },
    { label: 'Name', choices: [
      { label: 'A–Z', sort: { key: 'name', dir: 'asc' } },
      { label: 'Z–A', sort: { key: 'name', dir: 'desc' } },
    ] },
  ];
}

function openSheetFor(groups, current, onPick) {
  const node = el(`
    <div>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">Sort</h2>
      <div class="sort-groups">
        ${groups.map((group, groupIndex) => `
          <div class="sort-group">
            <div class="caps-sm sort-group-label">${esc(group.label)}</div>
            <div class="chips">
              ${group.choices.map((choice, choiceIndex) => `
                <button type="button" class="chip ${sameSort(current, choice.sort) ? 'active' : ''}"
                  data-group="${groupIndex}" data-choice="${choiceIndex}">${esc(choice.label)}</button>`).join('')}
            </div>
          </div>`).join('')}
      </div>
    </div>
  `);

  node.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-group][data-choice]');
    if (!chip) return;
    const choice = groups[Number(chip.dataset.group)].choices[Number(chip.dataset.choice)];
    closeSheet();
    onPick(choice.sort);
  });

  openSheet(node);
}

export function openTxSortSheet(state, onPick) {
  openSheetFor(txGroups(state), state.sortTx || DEFAULT_TX_SORT, onPick);
}

export function openDebtSortSheet(state, onPick) {
  openSheetFor(debtGroups(), state.sortDebts || DEFAULT_DEBT_SORT, onPick);
}
