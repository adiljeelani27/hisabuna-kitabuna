// Reports: totals for the selected period, the 6-month comparison and exports.

import { summarize, filterPeriod, monthlyComparison } from '../calc.js';
import { formatNumber, periodLabel } from '../format.js';
import { esc, el, toast, periodTabsHTML, openSheet, closeSheet } from '../ui.js';
import { exportPDF } from '../export/pdf.js';
import { exportExcel } from '../export/excel.js';
import { defaultExportRange, rangeError } from '../export/data.js';
import { saveToFiles, shareFile, EXPORT_FOLDER } from '../export/save.js';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Asks for From/To dates using the system calendar pickers.
function openExportRangeSheet(kind, state) {
  return new Promise((resolve) => {
    const defaults = defaultExportRange(state.period, state.transactions);
    const node = el(`
      <form>
        <div class="sheet-handle"></div>
        <h2 class="sheet-title">Export ${kind === 'pdf' ? 'PDF' : 'Excel'}</h2>
        <div class="field">
          <label class="field-label caps-sm" for="export-from">From</label>
          <input id="export-from" type="date" value="${esc(defaults.from)}">
        </div>
        <div class="field">
          <label class="field-label caps-sm" for="export-to">To</label>
          <input id="export-to" type="date" value="${esc(defaults.to)}">
        </div>
        <p class="field-error" id="export-error" hidden></p>
        <div class="sheet-actions">
          <button type="button" class="btn btn-ghost btn-block" data-act="cancel">Cancel</button>
          <button type="submit" class="btn btn-income btn-block">Export</button>
        </div>
      </form>
    `);
    const finish = (result) => {
      closeSheet();
      resolve(result);
    };
    node.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="cancel"]')) finish(null);
    });
    node.addEventListener('submit', (e) => {
      e.preventDefault();
      const from = node.querySelector('#export-from').value;
      const to = node.querySelector('#export-to').value;
      const error = rangeError(from, to);
      const box = node.querySelector('#export-error');
      if (error) {
        box.textContent = error;
        box.hidden = false;
        return;
      }
      finish({ from, to });
    });
    openSheet(node, { onDismiss: () => resolve(null) });
  });
}

// After the file is generated: Share or Save to Files.
function openExportResultSheet(kind, file) {
  return new Promise((resolve) => {
    const node = el(`
      <div>
        <div class="sheet-handle"></div>
        <h2 class="sheet-title">${kind === 'pdf' ? 'PDF ready' : 'Excel ready'}</h2>
        <p class="muted" style="margin:0 0 4px">${esc(file.fileName)}</p>
        <div class="sheet-actions">
          <button type="button" class="btn btn-ghost btn-block" data-act="share">Share</button>
          <button type="button" class="btn btn-income btn-block" data-act="save">Save to Files</button>
        </div>
      </div>
    `);
    const finish = (result) => {
      closeSheet();
      resolve(result);
    };
    node.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act) finish(act);
    });
    openSheet(node, { onDismiss: () => resolve(null) });
  });
}

async function runExport(kind, state) {
  const range = await openExportRangeSheet(kind, state);
  if (!range) return;
  const file = kind === 'pdf' ? await exportPDF(state, range) : await exportExcel(state, range);
  const action = await openExportResultSheet(kind, file);
  if (!action) return;
  if (action === 'share') {
    try {
      await shareFile(file);
    } catch (err) {
      // Closing the Android share sheet without picking an app is not an error.
      if (!err || err.message !== 'Share canceled') throw err;
    }
    return;
  }
  const saved = await saveToFiles(file);
  toast(saved.where === 'files' ? `Saved to ${saved.folder || EXPORT_FOLDER}` : 'Saved to Downloads');
}

export function renderReports(root, state) {
  const rows = filterPeriod(state.transactions, state.period);
  const sum = summarize(rows);
  const months = monthlyComparison(state.transactions, new Date(), 6);
  const max = Math.max(1, ...months.map((m) => Math.max(m.in, m.out)));

  root.innerHTML = `
    <h1 class="page-title">Reports</h1>
    <p class="page-sub">${esc(periodLabel(state.period))}</p>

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
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    try {
      await runExport(btn.id === 'export-pdf' ? 'pdf' : 'xlsx', state);
    } catch (err) {
      toast(err.message || 'Export failed');
    } finally {
      btn.disabled = false;
    }
  };
}
