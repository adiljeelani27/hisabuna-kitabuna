// Add / Edit / Delete Account Transfer sheet. Uses the same account chips,
// date field, note field and sheet layout as the transaction form.

import { add, put, del, getAll } from '../db.js';
import { esc, el, openSheet, closeSheet, toast, confirmSheet, todayStr } from '../ui.js';
import { listAccounts, withUsed } from '../accounts.js';
import { transferError, makeTransfer } from '../transfer.js';

function emitChanged() {
  document.dispatchEvent(new Event('cashbook:data-changed'));
}

function accountChips(accounts, selected) {
  return accounts.map((a) =>
    `<button type="button" class="chip ${a === selected ? 'active' : ''}" data-account="${esc(a)}">${esc(a)}</button>`).join('');
}

export async function openTransferSheet({ tx = null } = {}) {
  const accounts = withUsed(await listAccounts(), await getAll('transactions'));
  const isEdit = Boolean(tx);
  const state = {
    from: tx ? tx.account : (accounts[0] || 'Cash'),
    to: tx ? tx.toAccount : (accounts[1] || accounts[0] || 'Cash'),
    date: tx ? tx.date : todayStr(),
  };
  if (!accounts.includes(state.from)) accounts.push(state.from);
  if (!accounts.includes(state.to)) accounts.push(state.to);

  const node = el(`
    <form class="tx-form" novalidate aria-label="${isEdit ? 'Edit' : 'New'} transfer">
      <div class="sheet-handle"></div>

      <div class="type-banner transfer">
        <span class="type-sign">⇄</span>
        <span class="type-word">Transfer</span>
        ${isEdit ? '<span class="type-note">Editing</span>' : ''}
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="tr-amount">Amount (PKR)</label>
        <input id="tr-amount" type="number" inputmode="numeric" min="1" step="1" placeholder="0" value="${tx ? esc(tx.amount) : ''}" required>
      </div>

      <div class="field">
        <span class="field-label caps-sm">From account</span>
        <div class="chips" id="tr-from-chips">${accountChips(accounts, state.from)}</div>
      </div>

      <div class="field">
        <span class="field-label caps-sm">To account</span>
        <div class="chips" id="tr-to-chips">${accountChips(accounts, state.to)}</div>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="tr-date">Date</label>
        <input id="tr-date" type="date" value="${esc(state.date)}" required>
      </div>

      <div class="field">
        <label class="field-label caps-sm" for="tr-note">Note (optional)</label>
        <input id="tr-note" type="text" maxlength="120" placeholder="What was it for?" value="${tx ? esc(tx.note || '') : ''}">
      </div>

      ${accounts.length < 2 ? '<p class="muted" style="margin:0">Add another account in Accounts first.</p>' : ''}

      <div class="sheet-actions">
        ${isEdit ? '<button type="button" class="btn btn-danger btn-block" id="tr-delete">Delete</button>' : ''}
        <button type="button" class="btn btn-ghost btn-block" id="tr-cancel">Cancel</button>
        <button type="submit" class="btn btn-income btn-block" id="tr-save">Save</button>
      </div>
    </form>
  `);

  openSheet(node);
  node.querySelector('#tr-amount').focus({ preventScroll: true });

  node.querySelector('#tr-from-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.from = chip.dataset.account;
    for (const c of node.querySelectorAll('#tr-from-chips .chip')) c.classList.toggle('active', c === chip);
  });

  node.querySelector('#tr-to-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.to = chip.dataset.account;
    for (const c of node.querySelectorAll('#tr-to-chips .chip')) c.classList.toggle('active', c === chip);
  });

  node.querySelector('#tr-date').addEventListener('change', (e) => { state.date = e.target.value; });
  node.querySelector('#tr-cancel').addEventListener('click', () => closeSheet());

  if (isEdit) {
    node.querySelector('#tr-delete').addEventListener('click', async () => {
      const ok = await confirmSheet({
        title: 'Delete transfer?',
        message: `Rs ${tx.amount} from ${tx.account} to ${tx.toAccount} will be removed and both account balances updated.`,
        confirmText: 'Delete',
      });
      if (!ok) {
        openTransferSheet({ tx });
        return;
      }
      await del('transactions', tx.id);
      closeSheet();
      emitChanged();
      toast('Transfer deleted');
    });
  }

  node.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amountRaw = node.querySelector('#tr-amount').value.trim();
    const error = transferError({ from: state.from, to: state.to, amount: amountRaw, date: state.date });
    if (error) {
      toast(error);
      if (error.includes('amount')) node.querySelector('#tr-amount').focus();
      return;
    }
    const record = makeTransfer({
      from: state.from,
      to: state.to,
      amount: amountRaw,
      date: state.date,
      note: node.querySelector('#tr-note').value,
    });
    if (isEdit) {
      await put('transactions', { ...tx, ...record });
    } else {
      await add('transactions', { id: crypto.randomUUID(), createdAt: Date.now(), ...record });
    }
    closeSheet();
    emitChanged();
    toast(isEdit ? 'Transfer updated' : 'Transfer saved');
  });
}
