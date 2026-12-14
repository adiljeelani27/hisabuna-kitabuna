// Daily check-in: a once-a-day "are today's transactions saved?" reminder.
// The Android app owns the alarms through the "DailyCheckin" plugin, so the
// reminder still arrives when the app is closed. In a plain browser (tests,
// desktop preview) every function is a safe no-op.

import { getSetting, setSetting } from './db.js';
import { el, esc, openSheet, closeSheet, toast, todayStr } from './ui.js';
import { formatDateShort } from './format.js';

const KEY = 'dailyCheckin';
export const CHECKIN_DEFAULTS = { enabled: true, time: '18:00' };

export function checkinPlugin() {
  const cap = typeof window !== 'undefined' ? window.Capacitor : null;
  return cap && cap.Plugins && cap.Plugins.DailyCheckin ? cap.Plugins.DailyCheckin : null;
}

export function checkinSupported() {
  return Boolean(checkinPlugin());
}

// 18:00 -> 6:00 PM, used by Settings and the in-app prompt.
export function formatCheckinTime(time) {
  const match = /^(\d{2}):(\d{2})$/.exec(String(time));
  if (!match) return CHECKIN_DEFAULTS.time;
  const hour24 = Number(match[1]);
  const minute = match[2];
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${minute} ${suffix}`;
}

export async function getCheckinSettings() {
  const stored = await getSetting(KEY, null);
  const merged = { ...CHECKIN_DEFAULTS, ...(stored || {}) };
  if (!/^\d{2}:\d{2}$/.test(String(merged.time))) merged.time = CHECKIN_DEFAULTS.time;
  merged.enabled = merged.enabled !== false;
  return merged;
}

export async function saveCheckinSettings(patch) {
  const next = { ...(await getCheckinSettings()), ...patch };
  await setSetting(KEY, next);
  return next;
}

// Rebuilds the native alarm queue from the saved time. Safe to call on every
// refresh: the native side cancels the old slots first.
let queue = Promise.resolve();
export function reconcileCheckin() {
  queue = queue.then(runCheckinSync, runCheckinSync);
  return queue;
}

async function runCheckinSync() {
  const plugin = checkinPlugin();
  if (!plugin) return { scheduled: 0, supported: false };
  const settings = await getCheckinSettings();
  try {
    const result = await plugin.configure({ enabled: settings.enabled, time: settings.time });
    return { scheduled: (result && result.scheduled) || 0, supported: true };
  } catch {
    return { scheduled: 0, supported: true, error: 'configure failed' };
  }
}

export async function getCheckinStatus() {
  const plugin = checkinPlugin();
  if (!plugin) {
    return { supported: false, saved: false, savedDate: '', savedAt: 0, pending: 0 };
  }
  try {
    const result = await plugin.status();
    return {
      supported: true,
      saved: Boolean(result && result.saved),
      savedDate: (result && result.savedDate) || '',
      savedAt: (result && result.savedAt) || 0,
      pending: (result && result.pending) || 0,
    };
  } catch {
    return { supported: true, saved: false, savedDate: '', savedAt: 0, pending: 0 };
  }
}

export async function markCheckinSaved(date = todayStr()) {
  const plugin = checkinPlugin();
  if (!plugin) throw new Error('Daily check-in works in the Android app only');
  const result = await plugin.markSaved({ date });
  return {
    saved: Boolean(result && result.saved),
    savedDate: (result && result.savedDate) || date,
    savedAt: (result && result.savedAt) || Date.now(),
    pending: (result && result.pending) || 0,
  };
}

// The in-app version of the notification: same question, same answer button.
export async function openCheckinPrompt({ date = todayStr(), onSaved = null } = {}) {
  const plugin = checkinPlugin();
  if (!plugin) return false;
  const status = await getCheckinStatus();
  if (status.savedDate === date) {
    toast('Today is already marked saved');
    return false;
  }

  const node = el(`
    <div>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">Are today's transactions saved?</h2>
      <p class="muted" style="margin:0 0 4px">Daily check-in for ${esc(formatDateShort(date))}. Tap Yes, saved once today's entries are done.</p>
      <div class="sheet-actions">
        <button class="btn btn-ghost btn-block" data-act="later">Not yet</button>
        <button class="btn btn-income btn-block" data-act="saved">Yes, saved</button>
      </div>
    </div>
  `);
  node.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    closeSheet();
    if (act !== 'saved') return;
    try {
      await markCheckinSaved(date);
      toast('Marked saved for today');
      if (onSaved) onSaved();
    } catch (err) {
      toast(err.message || 'Could not mark saved');
    }
  });
  openSheet(node);
  return true;
}

// The date that opened the app from a check-in notification, if any.
export async function launchCheckinDate() {
  const plugin = checkinPlugin();
  if (!plugin) return null;
  try {
    const result = await plugin.getLaunchCheckin();
    return result && result.date ? result.date : null;
  } catch {
    return null;
  }
}

export async function onCheckinTap(handler) {
  const plugin = checkinPlugin();
  if (!plugin || !plugin.addListener) return;
  plugin.addListener('checkinTap', (data) => {
    if (data && data.date) handler(data.date);
  });
}
