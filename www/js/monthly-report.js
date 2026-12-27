// Pure helpers for the automatic monthly PDF. The due moment is 9:00 PM on
// the last day of each month (local time). A saved month is identified by a
// data signature, so the same data is never saved twice and late edits update
// that month's exact Report-YYYY-MM.pdf file instead of adding a duplicate.

import { formatDateFull } from './format.js';

export const REPORT_HOUR = 21;
export const REPORT_MINUTE = 0;
const MONTH_RE = /^(\d{4})-(\d{2})$/;

const pad = (n) => String(n).padStart(2, '0');

export function monthKeyOf(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export function previousMonthKey(monthKey) {
  const match = MONTH_RE.exec(String(monthKey || ''));
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  return month === 1 ? `${year - 1}-12` : `${year}-${pad(month - 1)}`;
}

export function lastDayOfMonth(monthKey) {
  const match = MONTH_RE.exec(String(monthKey || ''));
  if (!match) return 0;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return new Date(year, month, 0).getDate();
}

export function monthRange(monthKey) {
  const last = lastDayOfMonth(monthKey);
  if (!last) return { from: '', to: '' };
  return { from: `${monthKey}-01`, to: `${monthKey}-${pad(last)}` };
}

export function autoReportFileName(monthKey) {
  return `Report-${monthKey}.pdf`;
}

export function dueDateTime(monthKey) {
  const last = lastDayOfMonth(monthKey);
  if (!last) return null;
  const match = MONTH_RE.exec(String(monthKey));
  return new Date(Number(match[1]), Number(match[2]) - 1, last,
    REPORT_HOUR, REPORT_MINUTE, 0, 0);
}

export function isReportDue(monthKey, now = new Date()) {
  const due = dueDateTime(monthKey);
  return Boolean(due) && now.getTime() >= due.getTime();
}

// The newest month whose last-day evening has already passed. Before 9:00 PM
// on the last day that is still the previous month; after it, this month.
export function latestDueMonth(now = new Date()) {
  const current = monthKeyOf(now);
  if (isReportDue(current, now)) return current;
  return previousMonthKey(current);
}

function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// Stable fingerprint of everything that can change that month's PDF: the
// month's transactions, their category names, the account list and the brand.
export function reportSignature(monthKey, state = {}) {
  const range = monthRange(monthKey);
  const txs = (state.transactions || [])
    .filter((t) => t && t.date >= range.from && t.date <= range.to)
    .map((t) => [
      t.id || '', t.createdAt || 0, t.type || '', t.amount || 0, t.account || '',
      t.toAccount || '', t.categoryId || '', t.date || '', t.note || '',
      t.debtId || '', t.settlementId || '',
    ])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const categories = Array.isArray(state.categories) ? state.categories : [];
  const usedIds = [...new Set(txs.map((row) => row[6]).filter(Boolean))].sort();
  const usedCategories = usedIds.map((id) => {
    const found = categories.find((c) => c && c.id === id);
    return [id, found ? found.name : ''];
  });
  const payload = JSON.stringify({
    month: monthKey,
    appName: state.appName || '',
    accounts: Array.isArray(state.accounts) ? state.accounts : [],
    transactions: txs,
    categories: usedCategories,
  });
  return `${hashString(payload)}-${payload.length}`;
}

// Months that need a PDF now: the newest due month when missing or changed,
// plus any previously auto-saved month whose data changed because of a late
// entry or edit. Future months and disabled settings are ignored.
export function pendingReportMonths(settings, state = {}, now = new Date()) {
  if (!settings || settings.enabled === false) return [];
  const signatures = (settings && settings.signatures) || {};
  const latest = latestDueMonth(now);
  const months = new Set([latest, ...Object.keys(signatures)]);
  const result = [];
  for (const month of [...months].sort()) {
    if (!MONTH_RE.test(month)) continue;
    if (!isReportDue(month, now)) continue;
    const signature = reportSignature(month, state);
    if (signatures[month] !== signature) {
      result.push({ month, updated: Boolean(signatures[month]) });
    }
  }
  return result;
}

export function lastAutoReportLabel(settings) {
  const ts = Number(settings && settings.lastSavedAt);
  if (!ts || !Number.isFinite(ts)) return 'Never';
  const d = new Date(ts);
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return formatDateFull(date);
}
