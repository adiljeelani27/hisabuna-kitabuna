// Excel export with real cell styles and live formulas (ExcelJS, not SheetJS).

import { loadScript } from '../ui.js';
import { reportRows, reportFileName } from './data.js';
import { formatDateRange } from '../format.js';
import { filterRange, byAccount } from '../calc.js';

const CREAM = 'FFFAEED8';
const LIME = 'FFE5F489';
const DARK = 'FF3E3A32';
const INK = 'FF1E1B16';
const GREEN = 'FF1E7A41';
const RED = 'FFBB3A28';

const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const font = (opts = {}) => ({ name: 'Calibri', size: 11, color: { argb: INK }, ...opts });
const border = {
  bottom: { style: 'thin', color: { argb: 'FF9A9180' } },
};

export async function exportExcel(state, { from, to }) {
  await loadScript('vendor/exceljs.min.js');
  const ExcelJS = window.ExcelJS;
  const scoped = filterRange(state.transactions, from, to);
  const rows = reportRows(scoped, state.categories);

  const wb = new ExcelJS.Workbook();
  wb.creator = state.appName || 'Cashbook';
  wb.created = new Date();

  // ---------- Transactions sheet ----------
  const ws = wb.addWorksheet('Transactions', { views: [{ state: 'frozen', ySplit: 4 }] });
  ws.columns = [
    { width: 13 }, { width: 10 }, { width: 20 }, { width: 12 },
    { width: 30 }, { width: 13 }, { width: 13 },
  ];

  ws.mergeCells('A1:G1');
  const title = ws.getCell('A1');
  title.value = state.appName || 'CASHBOOK';
  title.font = font({ size: 20, bold: true });
  title.fill = fill(CREAM);
  title.alignment = { vertical: 'middle' };
  ws.getRow(1).height = 34;

  ws.mergeCells('A2:G2');
  const sub = ws.getCell('A2');
  sub.value = `Transactions · ${formatDateRange(from, to)} · PKR`;
  sub.font = font({ size: 10, color: { argb: 'FF6E6656' } });
  sub.fill = fill(CREAM);

  const headers = ['Date', 'Type', 'Category', 'Account', 'Note', 'In (PKR)', 'Out (PKR)'];
  const headerRow = ws.getRow(4);
  headers.forEach((text, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = text;
    cell.font = font({ bold: true, color: { argb: 'FFF3E9D3' } });
    cell.fill = fill(DARK);
    cell.border = border;
    cell.alignment = { vertical: 'middle' };
  });
  headerRow.height = 22;

  const typeLabel = (type) => type === 'income' ? 'Income' : type === 'transfer' ? 'Transfer' : 'Expense';
  rows.forEach((r, i) => {
    const row = ws.getRow(5 + i);
    row.values = [r.date, typeLabel(r.type), r.category, r.account, r.note, r.in || null, r.out || null];
    row.getCell(6).numFmt = '#,##0';
    row.getCell(7).numFmt = '#,##0';
    row.getCell(6).font = font({ color: { argb: GREEN } });
    row.getCell(7).font = font({ color: { argb: RED } });
    for (let c = 1; c <= 7; c++) row.getCell(c).border = border;
  });

  const first = 5;
  const last = Math.max(first, 4 + rows.length);
  const totalRow = ws.getRow(last + 1);
  totalRow.getCell(1).value = 'TOTAL';
  totalRow.getCell(6).value = { formula: `SUM(F${first}:F${last})` };
  totalRow.getCell(7).value = { formula: `SUM(G${first}:G${last})` };
  totalRow.getCell(6).numFmt = '#,##0';
  totalRow.getCell(7).numFmt = '#,##0';
  for (let c = 1; c <= 7; c++) {
    totalRow.getCell(c).fill = fill(LIME);
    totalRow.getCell(c).font = font({ bold: true });
    totalRow.getCell(c).border = border;
  }
  totalRow.height = 20;

  // small summary block under the table, also formulas
  const sumRow = totalRow.number + 2;
  ws.getCell(`E${sumRow}`).value = 'Net';
  ws.getCell(`E${sumRow}`).font = font({ bold: true });
  ws.getCell(`F${sumRow}`).value = { formula: `F${totalRow.number}-G${totalRow.number}` };
  ws.getCell(`F${sumRow}`).numFmt = '#,##0';
  ws.getCell(`F${sumRow}`).font = font({ bold: true });

  // ---------- Transfers sheet, source of the transfer balance formulas ----------
  const transfers = rows.filter((r) => r.type === 'transfer');
  const tr = wb.addWorksheet('Transfers', { views: [{ state: 'frozen', ySplit: 4 }] });
  tr.columns = [{ width: 13 }, { width: 18 }, { width: 18 }, { width: 16 }, { width: 30 }];
  tr.mergeCells('A1:E1');
  const trTitle = tr.getCell('A1');
  trTitle.value = 'TRANSFERS';
  trTitle.font = font({ size: 14, bold: true });
  trTitle.fill = fill(CREAM);
  tr.mergeCells('A2:E2');
  const trSub = tr.getCell('A2');
  trSub.value = `Account transfers · ${formatDateRange(from, to)} · PKR`;
  trSub.font = font({ size: 10, color: { argb: 'FF6E6656' } });
  trSub.fill = fill(CREAM);
  ['Date', 'From', 'To', 'Amount (PKR)', 'Note'].forEach((text, i) => {
    const cell = tr.getRow(4).getCell(i + 1);
    cell.value = text;
    cell.font = font({ bold: true, color: { argb: 'FFF3E9D3' } });
    cell.fill = fill(DARK);
    cell.border = border;
    cell.alignment = { vertical: 'middle' };
  });
  tr.getRow(4).height = 22;
  transfers.forEach((r, i) => {
    const row = tr.getRow(5 + i);
    row.values = [r.date, r.from, r.to, r.amount || null, r.note];
    row.getCell(4).numFmt = '#,##0';
    for (let c = 1; c <= 5; c++) row.getCell(c).border = border;
  });

  // ---------- Accounts sheet, live formulas over the Transactions sheet ----------
  const acc = wb.addWorksheet('Accounts');
  acc.columns = [{ width: 16 }, { width: 14 }, { width: 14 }, { width: 14 }];
  acc.mergeCells('A1:D1');
  const accTitle = acc.getCell('A1');
  accTitle.value = 'ACCOUNTS';
  accTitle.font = font({ size: 14, bold: true });
  accTitle.fill = fill(CREAM);

  ['Account', 'In', 'Out', 'Balance'].forEach((text, i) => {
    const cell = acc.getRow(3).getCell(i + 1);
    cell.value = text;
    cell.font = font({ bold: true, color: { argb: 'FFF3E9D3' } });
    cell.fill = fill(DARK);
  });

  const accountNames = Object.keys(byAccount(scoped, state.accounts || []));
  accountNames.forEach((name, i) => {
    const row = acc.getRow(4 + i);
    row.getCell(1).value = name;
    row.getCell(2).value = { formula: `SUMIF(Transactions!D:D,A${4 + i},Transactions!F:F)` };
    row.getCell(3).value = { formula: `SUMIF(Transactions!D:D,A${4 + i},Transactions!G:G)` };
    row.getCell(4).value = {
      formula: `B${4 + i}-C${4 + i}+SUMIF(Transfers!C:C,A${4 + i},Transfers!D:D)-SUMIF(Transfers!B:B,A${4 + i},Transfers!D:D)`,
    };
    for (let c = 2; c <= 4; c++) row.getCell(c).numFmt = '#,##0';
    row.getCell(4).font = font({ bold: true });
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return { blob, fileName: reportFileName('xlsx', from, to) };
}
