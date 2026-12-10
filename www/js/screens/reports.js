// Reports: totals for the selected period, the 6-month comparison and exports.

import { summarize, filterPeriod, monthlyComparison } from '../calc.js';
import { formatNumber, periodLabel } from '../format.js';
import { esc, toast, periodTabsHTML } from '../ui.js';
import { exportPDF } from '../export/pdf.js';
import { exportExcel } from '../export/excel.js';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function renderReports(root, state) {
  const rows = filterPeriod(state.transactions, state.period);
  const sum = summarize(rows);
  const months = monthlyComparison(state.transactions, new Date(), 6);
  const max = Math.max(1, ...months.map((m) => Math.max(m.in, m.out)));

  root.innerHTML = `
    <h1 class="page-title">Reports</h1>
    <p class="page-sub">${esc(periodLabel(state.period))} · 6-month comparison</p>

    <nav class="tabs" aria-label="Period" style="padding-top:0">
      ${periodTabsHTML(state.period)}
    </nav>

    <div class="summary-grid" style="margin-top:20px">
      <div class="summary-card"><div class="caps-sm">In</div><div class="value income">${esc(formatNumber(sum.in))}</div></div>
      <div class="summary-card"><div class="caps-sm">Out</div><div class="value expense">${esc(formatNumber(sum.out))}</div></div>
      <div class="summary-card"><div class="caps-sm">Net</div><div class="value">${esc(formatNumber(sum.net))}</div></div>
      <div class="summary-card"><div class="caps-sm">Balance</div><div class="value">${esc(formatNumber(sum.balance))}</div></div>
    </div>

    <div class="history-head row-between">
      <span class="caps">Last 6 months</span>
      <span class="caps">In / Out</span>
    </div>

    <div class="chart">
      ${months.map((m) => `
        <div class="chart-col">
          <div class="chart-bars">
            <div class="chart-bar in" style="height:${Math.round((m.in / max) * 100)}%" title="In ${formatNumber(m.in)}"></div>
            <div class="chart-bar out" style="height:${Math.round((m.out / max) * 100)}%" title="Out ${formatNumber(m.out)}"></div>
          </div>
          <div class="chart-label">${MONTH_NAMES[m.month]}</div>
        </div>`).join('')}
    </div>
    <div class="legend">
      <span><span class="dot" style="background:var(--green)"></span>Income</span>
      <span><span class="dot" style="background:var(--red)"></span>Expense</span>
    </div>

    <ul class="list" style="margin-top:18px">
      ${months.map((m) => `
        <li class="list-row">
          <span class="grow list-title">${MONTH_NAMES[m.month]} ${m.year}</span>
          <span class="list-amount income">+${esc(formatNumber(m.in))}</span>
          <span class="list-amount expense">-${esc(formatNumber(m.out))}</span>
        </li>`).join('')}
    </ul>

    <div class="row-between history-head" style="margin-top:26px">
      <span class="caps">Export</span>
      <span class="caps">Always light</span>
    </div>
    <div style="display:flex;gap:12px;margin-top:14px">
      <button class="btn btn-ghost btn-block" id="export-pdf">PDF</button>
      <button class="btn btn-ghost btn-block" id="export-xlsx">Excel</button>
    </div>
  `;

  root.onclick = async (e) => {
    const tab = e.target.closest('.tab');
    if (tab) {
      state.period = tab.dataset.period;
      renderReports(root, state);
      return;
    }
    const btn = e.target.closest('#export-pdf, #export-xlsx');
    if (!btn) return;
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      if (btn.id === 'export-pdf') await exportPDF(state);
      else await exportExcel(state);
    } catch (err) {
      toast(err.message || 'Export failed');
    } finally {
      btn.disabled = false;
    }
  };
}
