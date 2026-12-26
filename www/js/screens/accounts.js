// Accounts sheet: all-time balance per account, plus managing the account
// names. Cash is the default and always first; every other name is the user's.

import { byAccount, leftByAccount } from '../calc.js';
import { formatRs } from '../format.js';
import { esc, el, openSheet, toast, confirmSheet, inputSheet } from '../ui.js';
import { listAccounts, withUsed, saveAccounts, renameAccount, removeAccount } from '../accounts.js';

const PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>';
const TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';

function emitChanged() {
  document.dispatchEvent(new Event('cashbook:data-changed'));
}

export function openAccountsSheet(transactions, accounts, { readOnly = false } = {}) {
  let txs = transactions;
  let configured = accounts.slice();

  const node = el(`
    <div>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">Accounts</h2>
      <p class="muted" style="margin-top:-10px" id="acc-total"></p>
      <ul class="list" id="acc-list"></ul>
      ${readOnly ? '' : `
      <div class="field" style="margin-top:18px">
        <label class="field-label caps-sm" for="acc-name">Add account</label>
        <div class="inline-row">
          <input type="text" id="acc-name" maxlength="24" placeholder="e.g. HBL, Meezan, Wallet" autocomplete="off">
          <button type="button" class="btn btn-income" id="acc-add">Add</button>
        </div>
      </div>`}
    </div>
  `);

  const draw = () => {
    const names = withUsed(configured, txs);
    const balances = byAccount(txs, names);
    const left = leftByAccount(txs, names);
    const total = Object.values(balances).reduce((a, b) => a + b, 0);
    node.querySelector('#acc-total').textContent = `All-time balance · ${formatRs(total)}`;
    node.querySelector('#acc-list').innerHTML = names.map((name) => {
      const info = left[name] || { left: 0, lastIncome: 0, spentSince: 0, hasIncome: false };
      const over = info.left < 0;
      const leftLine = info.hasIncome
        ? `
          <span class="acc-left-pill ${over ? 'over' : 'left'}">${over
            ? `Over by ${esc(formatRs(-info.left))}`
            : `Left ${esc(formatRs(info.left))}`}</span>
          <span class="acc-left-meta">Last income ${esc(formatRs(info.lastIncome))} · Spent ${esc(formatRs(info.spentSince))}</span>`
        : '<span class="acc-left-meta">No income yet</span>';
      return `
      <li class="list-row acc-row" data-name="${esc(name)}">
        <div class="acc-head">
          <div class="grow">
            <div class="list-title">${esc(name)}${name === 'Cash' ? '<span class="tag">Default</span>' : ''}</div>
          </div>
          <span class="list-amount">${esc(formatRs(balances[name] || 0))}</span>
          ${!readOnly && name !== 'Cash' ? `
            <button class="icon-btn" data-act="rename" aria-label="Rename account">${PENCIL}</button>
            <button class="icon-btn" data-act="delete" aria-label="Delete account">${TRASH}</button>` : ''}
        </div>
        <div class="acc-left">${leftLine}</div>
      </li>`;
    }).join('');
  };

  const reopen = async () => {
    configured = await listAccounts();
    openAccountsSheet(txs, configured);
  };

  if (!readOnly) {
    node.querySelector('#acc-add').addEventListener('click', async () => {
      const input = node.querySelector('#acc-name');
      const name = input.value.trim();
      if (!name) {
        toast('Enter an account name');
        return;
      }
      if (withUsed(configured, txs).some((n) => n.toLowerCase() === name.toLowerCase())) {
        toast('That account already exists');
        return;
      }
      configured = await saveAccounts([...configured, name]);
      input.value = '';
      draw();
      emitChanged();
      toast('Account added');
    });

    node.querySelector('#acc-name').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        node.querySelector('#acc-add').click();
      }
    });

    node.querySelector('#acc-list').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]');
      const row = e.target.closest('.list-row');
      if (!btn || !row) return;
      const name = row.dataset.name;

      if (btn.dataset.act === 'rename') {
        const next = await inputSheet({
          title: 'Rename account',
          label: 'Account name',
          value: name,
          confirmText: 'Rename',
          maxlength: 24,
          validate: (text) => (withUsed(configured, txs).some((n) => n !== name && n.toLowerCase() === text.toLowerCase())
            ? 'That account already exists' : null),
        });
        if (next === null) {
          reopen();
          return;
        }
        if (next === name) {
          reopen();
          return;
        }
        configured = await renameAccount(name, next, txs);
        emitChanged();
        await reopen();
        toast('Account renamed');
        return;
      }

      if (btn.dataset.act === 'delete') {
        const used = txs.filter((t) => t.account === name || t.toAccount === name).length;
        const ok = await confirmSheet({
          title: `Delete "${name}"?`,
          message: used > 0
            ? `${used} transaction${used === 1 ? '' : 's'} will move to Cash.`
            : 'This account is not used yet.',
          confirmText: 'Delete',
        });
        if (!ok) {
          reopen();
          return;
        }
        configured = await removeAccount(name, txs);
        emitChanged();
        await reopen();
        toast('Account deleted');
      }
    });
  }

  openSheet(node);
  draw();
}
