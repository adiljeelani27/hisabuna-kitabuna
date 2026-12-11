// Reminder scheduling. The Android app registers a small native plugin
// ("Reminders") that talks to AlarmManager, so a due-date reminder still fires
// when the app is closed. In a plain browser (tests, desktop preview) every
// function here is a safe no-op.

import { getSetting, setSetting } from './db.js';
import { reminderPlan, debtInfo } from './debts.js';
import { listDebts } from './debt-store.js';

const KEY = 'reminders';
export const REMINDER_DEFAULTS = { enabled: true, time: '09:00', payables: true, receivables: true };

export function remindersPlugin() {
  const cap = typeof window !== 'undefined' ? window.Capacitor : null;
  return cap && cap.Plugins && cap.Plugins.Reminders ? cap.Plugins.Reminders : null;
}

export function remindersSupported() {
  return Boolean(remindersPlugin());
}

export async function getReminderSettings() {
  const stored = await getSetting(KEY, null);
  const merged = { ...REMINDER_DEFAULTS, ...(stored || {}) };
  if (!/^\d{2}:\d{2}$/.test(String(merged.time))) merged.time = REMINDER_DEFAULTS.time;
  return merged;
}

export async function saveReminderSettings(patch) {
  const next = { ...(await getReminderSettings()), ...patch };
  await setSetting(KEY, next);
  return next;
}

// Schedules the next 8 days for every open record and returns how many alarms
// were set. Rebuilding from scratch is what keeps dates, amounts and settled
// records in sync (and prevents duplicates).
let queue = Promise.resolve();
export function reconcileReminders() {
  queue = queue.then(runReconcile, runReconcile);
  return queue;
}

async function runReconcile() {
  const plugin = remindersPlugin();
  if (!plugin) return { scheduled: 0, supported: false };
  const settings = await getReminderSettings();
  try {
    await plugin.cancelAll();
  } catch {
    return { scheduled: 0, supported: true, error: 'cancel failed' };
  }
  if (!settings.enabled) return { scheduled: 0, supported: true };

  const debts = await listDebts();
  let scheduled = 0;
  for (const record of debts) {
    if (!record.dueDate || record.reminder === false) continue;
    if (record.kind === 'payable' && !settings.payables) continue;
    if (record.kind === 'receivable' && !settings.receivables) continue;
    if (debtInfo(record).remaining <= 0) continue;
    for (const item of reminderPlan(record, settings.time)) {
      try {
        await plugin.schedule(item);
        scheduled += 1;
      } catch {
        // one bad alarm must not stop the rest
      }
    }
  }
  return { scheduled, supported: true };
}

export async function notificationPermission() {
  const plugin = remindersPlugin();
  if (!plugin) return 'unavailable';
  try {
    const result = await plugin.permissionState();
    return result.display || 'prompt';
  } catch {
    return 'unknown';
  }
}

export async function askNotificationPermission() {
  const plugin = remindersPlugin();
  if (!plugin) return 'unavailable';
  try {
    const result = await plugin.requestPermission();
    return result.display || 'unknown';
  } catch {
    return 'denied';
  }
}

// One test notification a minute from now, independent of any record.
export async function sendTestReminder() {
  const plugin = remindersPlugin();
  if (!plugin) throw new Error('Notifications only work in the Android app');
  await plugin.cancel({ key: 'cashbook-test' });
  await plugin.schedule({
    key: 'cashbook-test',
    notificationId: 20160901,
    recordId: '',
    at: Date.now() + 60 * 1000,
    title: 'Hisabuna Kitabuna',
    body: 'Test reminder: notifications are working.',
  });
}

// The record id that opened the app, if the user tapped a notification.
export async function launchRecordId() {
  const plugin = remindersPlugin();
  if (!plugin) return null;
  try {
    const result = await plugin.getLaunchRecord();
    return result && result.recordId ? result.recordId : null;
  } catch {
    return null;
  }
}

export async function onReminderTap(handler) {
  const plugin = remindersPlugin();
  if (!plugin || !plugin.addListener) return;
  plugin.addListener('notificationTap', (data) => {
    if (data && data.recordId) handler(data.recordId);
  });
}
