// Automatic monthly PDF. Runs on Android through the "MonthlyReport" plugin:
// the native alarm wakes a hidden AutoReportActivity on the last evening of
// each month, and normal app openings catch up any due or late month. In a
// plain browser the plugin is absent, so automatic saving is skipped.

import { getSetting, setSetting, getAll, listCategories } from './db.js';
import { listAccounts } from './accounts.js';
import { DEFAULT_CASHBOOK_NAME } from './brand.js';
import { exportPDF } from './export/pdf.js';
import { saveToFiles, EXPORT_FOLDER } from './export/save.js';
import {
  autoReportFileName, monthRange, pendingReportMonths, reportSignature,
} from './monthly-report.js';

const KEY = 'autoMonthlyReport';

export const AUTO_REPORT_DEFAULTS = {
  enabled: true,
  lastSavedAt: 0,
  lastFile: '',
  lastMonth: '',
  signatures: {},
};

export function monthlyReportPlugin() {
  const cap = typeof window !== 'undefined' ? window.Capacitor : null;
  return cap && cap.Plugins && cap.Plugins.MonthlyReport ? cap.Plugins.MonthlyReport : null;
}

export function autoReportSupported() {
  return Boolean(monthlyReportPlugin());
}

export async function getAutoReportSettings() {
  const stored = await getSetting(KEY, null);
  const merged = { ...AUTO_REPORT_DEFAULTS, ...(stored || {}) };
  merged.enabled = merged.enabled !== false;
  if (!merged.signatures || typeof merged.signatures !== 'object' || Array.isArray(merged.signatures)) {
    merged.signatures = {};
  }
  merged.lastSavedAt = Number(merged.lastSavedAt) || 0;
  merged.lastFile = typeof merged.lastFile === 'string' ? merged.lastFile : '';
  merged.lastMonth = typeof merged.lastMonth === 'string' ? merged.lastMonth : '';
  return merged;
}

export async function saveAutoReportSettings(patch) {
  const next = { ...(await getAutoReportSettings()), ...patch };
  await setSetting(KEY, next);
  return next;
}

// Rebuilds the native alarm on boot/settings changes. Safe to call often; the
// native side cancels the old alarm before arming the next month's due date.
export async function reconcileAutoReport() {
  const plugin = monthlyReportPlugin();
  if (!plugin || !plugin.configure) return { supported: false };
  const settings = await getAutoReportSettings();
  try {
    const result = await plugin.configure({ enabled: settings.enabled });
    return {
      supported: true,
      enabled: settings.enabled,
      nextAt: (result && result.nextAt) || 0,
    };
  } catch {
    return { supported: true, enabled: settings.enabled, error: 'configure failed' };
  }
}

export async function monthlyReportLaunchMode() {
  const plugin = monthlyReportPlugin();
  if (!plugin || !plugin.getLaunchMode) return 'app';
  try {
    const result = await plugin.getLaunchMode();
    return result && result.mode === 'scheduled' ? 'scheduled' : 'app';
  } catch {
    return 'app';
  }
}

export async function finishMonthlyReportActivity() {
  const plugin = monthlyReportPlugin();
  if (!plugin || !plugin.finish) return;
  try {
    await plugin.finish();
  } catch {
    // Activity may already be finishing.
  }
}

async function loadReportState() {
  const [transactions, categories, accounts, appName] = await Promise.all([
    getAll('transactions'),
    listCategories(),
    listAccounts(),
    getSetting('appName', DEFAULT_CASHBOOK_NAME),
  ]);
  return { transactions, categories, accounts, appName };
}

// Saves every due/changed month as Documents/Hisabuna Kitabuna/Report-YYYY-MM.pdf
// using the existing PDF builder and overwrite support, records what was saved
// and posts the native notification after each file.
export async function runAutoMonthlyReport(options = {}) {
  const plugin = monthlyReportPlugin();
  if (!plugin && !options.saver) return { ran: false, reason: 'unsupported', saved: [] };

  const settings = await getAutoReportSettings();
  if (!settings.enabled && options.force !== true) {
    return { ran: false, reason: 'off', saved: [] };
  }
  const now = options.now instanceof Date ? options.now
    : options.now ? new Date(options.now) : new Date();
  const state = options.state || await loadReportState();
  const pending = pendingReportMonths(settings, state, now);
  if (pending.length === 0) return { ran: false, reason: 'up-to-date', saved: [] };

  const saver = options.saver || saveToFiles;
  const signatures = { ...(settings.signatures || {}) };
  let lastSavedAt = settings.lastSavedAt || 0;
  let lastFile = settings.lastFile || '';
  let lastMonth = settings.lastMonth || '';
  const saved = [];

  for (const item of pending) {
    const file = await exportPDF(state, monthRange(item.month));
    const fileName = autoReportFileName(item.month);
    const result = await saver({
      fileName,
      blob: file.blob,
      folder: EXPORT_FOLDER,
      overwrite: true,
    });
    signatures[item.month] = reportSignature(item.month, state);
    lastSavedAt = Date.now();
    lastFile = fileName;
    lastMonth = item.month;
    await setSetting(KEY, { ...settings, signatures, lastSavedAt, lastFile, lastMonth });
    saved.push({
      month: item.month,
      fileName,
      updated: item.updated,
      where: result && result.where,
    });
    if (options.notify !== false && plugin && plugin.notifySaved) {
      try {
        await plugin.notifySaved({
          fileName,
          month: item.month,
          updated: Boolean(item.updated),
        });
      } catch {
        // The file is saved; a missing notification must not undo that.
      }
    }
  }
  return { ran: true, saved };
}
