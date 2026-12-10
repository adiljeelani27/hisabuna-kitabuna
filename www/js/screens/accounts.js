// Account breakdown sheet: all-time balance per account (independent of the
// selected period, as decided in the project brief).

import { byAccount } from '../calc.js';
import { formatRs } from '../format.js';
import { esc, el, openSheet } from '../ui.js';

export function openAccountsSheet(transactions) {
  const balances = byAccount(transactions);
  const total = Object.values(balances).reduce((a, b) => a + b, 0);
  const node = el(`
    <div>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">Accounts</h2>
      <p class="muted" style="margin-top:-10px">All-time balance · ${esc(formatRs(total))}</p>
      <ul class="list">
        ${Object.entries(balances).map(([name, value]) => `
          <li class="list-row">
            <span class="grow list-title">${esc(name)}</span>
            <span class="list-amount">${esc(formatRs(value))}</span>
          </li>`).join('')}
      </ul>
    </div>
  `);
  openSheet(node);
}
