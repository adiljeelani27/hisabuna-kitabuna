// Settings: theme, PIN lock, backup/restore and about.

import { esc, toast, confirmSheet, el, openSheet, closeSheet } from '../ui.js';
import { getThemeChoice, setThemeChoice } from '../theme.js';
import { hasPin, setPin, verifyPin, removePin, promptPin } from '../pin.js';
import { setSetting } from '../db.js';
import { APP_NAME, DEFAULT_CASHBOOK_NAME, DEFAULT_DEBTS_NAME } from '../brand.js';
import { exportBackup, restoreBackupFile, pickFile } from '../backup.js';
import { openAccountsSheet } from './accounts.js';
import {
  getReminderSettings, saveReminderSettings, reconcileReminders,
  remindersSupported, notificationPermission, askNotificationPermission, sendTestReminder,
} from '../reminders.js';
import {
  getCheckinSettings, saveCheckinSettings, reconcileCheckin, checkinSupported,
  getCheckinStatus, markCheckinSaved, formatCheckinTime,
} from '../checkin.js';

export async function renderSettings(root, state) {
  const pinOn = await hasPin();
  const theme = getThemeChoice();
  const reminder = await getReminderSettings();
  const supported = remindersSupported();
  const permission = supported ? await notificationPermission() : 'unavailable';
  const permissionText = permission === 'granted' ? 'Allowed'
    : permission === 'denied' ? 'Blocked · open Android app settings'
    : permission === 'unavailable' ? 'Available in the Android app only'
    : 'Not asked yet';

  const checkin = await getCheckinSettings();
  const checkinOn = checkinSupported();
  const checkinStatus = checkinOn
    ? await getCheckinStatus()
    : { saved: false, savedAt: 0 };
  const checkinSavedAt = checkinStatus.saved && checkinStatus.savedAt
    ? new Date(checkinStatus.savedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : '';
  const checkinStatusText = !checkinOn ? 'Available in the Android app only'
    : checkinStatus.saved ? `Saved today${checkinSavedAt ? ` at ${checkinSavedAt}` : ''}`
    : !checkin.enabled ? 'Off'
    : 'Not confirmed yet';

  root.innerHTML = `
    <h1 class="page-title">Settings</h1>
    <p class="page-sub">Appearance, security and your data.</p>

    <div class="caps-sm" style="margin:18px 0 8px">Names</div>
    <ul class="list">
      <li class="list-row">
        <div class="grow">
          <div class="list-title">Cashbook</div>
        </div>
        <button class="btn btn-ghost" style="height:40px;padding:0 16px" id="name-cashbook">Change</button>
      </li>
      <li class="list-row">
        <div class="grow">
          <div class="list-title">Liabilities &amp; Receivables</div>
        </div>
        <button class="btn btn-ghost" style="height:40px;padding:0 16px" id="name-debts">Change</button>
      </li>
    </ul>

    <div class="caps-sm" style="margin:26px 0 8px">Theme</div>
    <div class="chips" id="theme-chips">
      ${['system', 'light', 'dark'].map((t) =>
        `<button class="chip ${theme === t ? 'active' : ''}" data-theme="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}
    </div>

    <div class="caps-sm" style="margin:26px 0 8px">Money</div>
    <ul class="list">
      <li class="list-row">
        <div class="grow">
          <div class="list-title">Accounts</div>
          <div class="list-sub">Cash is the default · add your own bank or wallet names</div>
        </div>
        <button class="btn btn-ghost" style="height:40px;padding:0 16px" id="accounts-manage">Manage</button>
      </li>
    </ul>

    <div class="caps-sm" style="margin:26px 0 8px">Reminders</div>
    <ul class="list">
      <li class="list-row">
        <div class="grow">
          <div class="list-title">Due-date reminders</div>
          <div class="list-sub">${esc(permissionText)}</div>
        </div>
        ${supported ? `<input type="time" class="time-input" id="reminder-time" value="${esc(reminder.time)}">` : ''}
      </li>
      <li class="list-row">
        <div class="grow">
          <div class="list-title">Payables</div>
          <div class="list-sub">Remind me to pay</div>
        </div>
        <input type="checkbox" class="switch-check" id="rem-payables" ${reminder.payables ? 'checked' : ''} ${supported ? '' : 'disabled'}>
      </li>
      <li class="list-row">
        <div class="grow">
          <div class="list-title">Receivables</div>
          <div class="list-sub">Remind me to collect</div>
        </div>
        <input type="checkbox" class="switch-check" id="rem-receivables" ${reminder.receivables ? 'checked' : ''} ${supported ? '' : 'disabled'}>
      </li>
      ${supported ? `
      <li class="list-row">
        <div class="grow">
          <div class="list-title">Notification permission</div>
          <div class="list-sub">Needed for reminders when the app is closed</div>
        </div>
        <button class="btn btn-ghost" style="height:40px;padding:0 16px" id="reminder-permission" ${permission === 'granted' ? 'disabled' : ''}>${permission === 'granted' ? 'Allowed' : 'Allow'}</button>
        <button class="btn btn-ghost" style="height:40px;padding:0 16px" id="reminder-test">Test</button>
      </li>` : ''}
    </ul>
    <p class="list-sub" style="margin:8px 0 0">Reminders fire at the time above on the due date, then daily while overdue. Android may delay them in battery saver.</p>

    <div class="caps-sm" style="margin:26px 0 8px">Daily check-in</div>
    <ul class="list">
      <li class="list-row">
        <div class="grow">
          <div class="list-title">Daily check-in</div>
          <div class="list-sub">Ask me if today's transactions are saved</div>
        </div>
        ${checkinOn ? `<input type="time" class="time-input" id="checkin-time" value="${esc(checkin.time)}">` : ''}
        <input type="checkbox" class="switch-check" id="checkin-enabled" ${checkin.enabled ? 'checked' : ''} ${checkinOn ? '' : 'disabled'}>
      </li>
      <li class="list-row">
        <div class="grow">
          <div class="list-title">Today</div>
          <div class="list-sub">${esc(checkinStatusText)}</div>
        </div>
        ${checkinOn && checkin.enabled && !checkinStatus.saved ? '<button class="btn btn-ghost" style="height:40px;padding:0 16px" id="checkin-mark">Mark saved</button>' : ''}
      </li>
    </ul>
    <p class="list-sub" style="margin:8px 0 0">${checkinOn
      ? checkin.enabled
        ? `A reminder at ${esc(formatCheckinTime(checkin.time))}, then hourly up to 3 times, until you tap Yes, saved. Android may delay it in battery saver.`
        : `Daily check-in is off. Saved time: ${esc(formatCheckinTime(checkin.time))}.`
      : 'Available in the Android app only.'}</p>

    <div class="caps-sm" style="margin:26px 0 8px">Security</div>
    <ul class="list">
      <li class="list-row">
        <div class="grow">
          <div class="list-title">PIN lock</div>
          <div class="list-sub">${pinOn ? 'On · asked at start and after background' : 'Off'}</div>
        </div>
        <button class="btn btn-ghost" style="height:40px;padding:0 16px" id="pin-action">${pinOn ? 'Change' : 'Set PIN'}</button>
        ${pinOn ? '<button class="btn btn-ghost" style="height:40px;padding:0 16px" id="pin-remove">Remove</button>' : ''}
      </li>
    </ul>

    <div class="caps-sm" style="margin:26px 0 8px">Data</div>
    <ul class="list">
      <li class="list-row">
        <div class="grow">
          <div class="list-title">Backup</div>
          <div class="list-sub">Save all transactions, categories and settings as a JSON file</div>
        </div>
        <button class="btn btn-ghost" style="height:40px;padding:0 16px" id="backup-export">Export</button>
      </li>
      <li class="list-row">
        <div class="grow">
          <div class="list-title">Restore</div>
          <div class="list-sub">Replace everything with a backup file</div>
        </div>
        <button class="btn btn-ghost" style="height:40px;padding:0 16px" id="backup-restore">Restore</button>
      </li>
    </ul>

    <div class="caps-sm" style="margin:26px 0 8px">About</div>
    <ul class="list">
      <li class="list-row">
        <div class="grow">
          <div class="list-title">${esc(APP_NAME)} 1.0</div>
          <div class="list-sub">Fully offline · PKR · ${esc(state.transactions.length)} transactions${state.debts?.length ? ` · ${esc(state.debts.length)} debt records` : ''} stored on this device</div>
        </div>
      </li>
    </ul>
  `;

  root.querySelector('#theme-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    setThemeChoice(chip.dataset.theme);
    for (const c of root.querySelectorAll('#theme-chips .chip')) c.classList.toggle('active', c === chip);
  });

  root.querySelector('#accounts-manage').addEventListener('click', () => {
    openAccountsSheet(state.transactions, state.accounts);
  });

  // One rename sheet for both sections; the official app name is untouched.
  const openNameSheet = ({ key, title, hint, defaultValue }) => {
    const current = state[key] || defaultValue;
    const node = el(`
      <form>
        <div class="sheet-handle"></div>
        <h2 class="sheet-title">${esc(title)}</h2>
        <p class="muted" style="margin-top:-10px">${esc(hint)}</p>
        <div class="field">
          <input type="text" id="name-input" maxlength="30" value="${esc(current)}" autocomplete="off">
        </div>
        <div class="sheet-actions">
          <button type="button" class="btn btn-ghost btn-block" id="name-reset">Default</button>
          <button type="submit" class="btn btn-income btn-block">Save</button>
        </div>
      </form>
    `);
    openSheet(node);
    const input = node.querySelector('#name-input');
    input.focus({ preventScroll: true });
    input.select();
    node.querySelector('#name-reset').addEventListener('click', () => {
      input.value = defaultValue;
      input.focus({ preventScroll: true });
    });
    node.addEventListener('submit', async (e) => {
      e.preventDefault();
      const value = input.value.trim() || defaultValue;
      await setSetting(key, value);
      state[key] = value;
      closeSheet();
      toast('Name updated');
      // Re-render the header, drawer and this screen with the new name.
      document.dispatchEvent(new Event('cashbook:data-changed'));
    });
  };

  root.querySelector('#name-cashbook').addEventListener('click', () => openNameSheet({
    key: 'appName',
    title: 'Cashbook name',
    hint: 'Shown in the header and on PDF/Excel reports.',
    defaultValue: DEFAULT_CASHBOOK_NAME,
  }));

  root.querySelector('#name-debts').addEventListener('click', () => openNameSheet({
    key: 'debtsName',
    title: 'Liabilities & Receivables name',
    hint: 'Shown in the header and in the menu.',
    defaultValue: DEFAULT_DEBTS_NAME,
  }));

  const saveAndSync = async (patch, message) => {
    await saveReminderSettings(patch);
    reconcileReminders().catch(() => {});
    toast(message);
  };

  root.querySelector('#reminder-time')?.addEventListener('change', (e) => {
    if (!e.target.value) return;
    saveAndSync({ time: e.target.value }, `Reminders at ${e.target.value}`);
  });

  root.querySelector('#rem-payables')?.addEventListener('change', (e) => {
    saveAndSync({ payables: e.target.checked }, e.target.checked ? 'Payable reminders on' : 'Payable reminders off');
  });

  root.querySelector('#rem-receivables')?.addEventListener('change', (e) => {
    saveAndSync({ receivables: e.target.checked }, e.target.checked ? 'Receivable reminders on' : 'Receivable reminders off');
  });

  root.querySelector('#reminder-permission')?.addEventListener('click', async () => {
    const result = await askNotificationPermission();
    toast(result === 'granted' ? 'Notifications allowed' : 'Permission not granted');
    renderSettings(root, state);
  });

  root.querySelector('#reminder-test')?.addEventListener('click', async () => {
    try {
      await sendTestReminder();
      toast('Test reminder in 1 minute');
    } catch (err) {
      toast(err.message || 'Could not schedule');
    }
  });

  root.querySelector('#checkin-enabled')?.addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    await saveCheckinSettings({ enabled });
    await reconcileCheckin();
    toast(enabled ? 'Daily check-in on' : 'Daily check-in off');
    renderSettings(root, state);
  });

  root.querySelector('#checkin-time')?.addEventListener('change', async (e) => {
    if (!e.target.value) return;
    const time = e.target.value;
    await saveCheckinSettings({ time });
    await reconcileCheckin();
    toast(`Check-in at ${formatCheckinTime(time)}`);
    renderSettings(root, state);
  });

  root.querySelector('#checkin-mark')?.addEventListener('click', async () => {
    try {
      await markCheckinSaved();
      toast('Marked saved for today');
      renderSettings(root, state);
    } catch (err) {
      toast(err.message || 'Could not mark saved');
    }
  });

  const askNewPin = async () => {
    const first = await promptPin({ sub: 'Choose a 4-digit PIN', allowCancel: true });
    if (first === null) return false;
    const second = await promptPin({ sub: 'Confirm your PIN', allowCancel: true });
    if (second === null) return false;
    if (first !== second) {
      toast('PINs did not match');
      return false;
    }
    await setPin(first);
    toast('PIN set');
    return true;
  };

  root.querySelector('#pin-action').addEventListener('click', async () => {
    if (pinOn) {
      const current = await promptPin({ sub: 'Enter current PIN', allowCancel: true });
      if (current === null) return;
      if (!(await verifyPin(current))) {
        toast('Wrong PIN');
        return;
      }
    }
    if (await askNewPin()) renderSettings(root, state);
  });

  root.querySelector('#pin-remove')?.addEventListener('click', async () => {
    const current = await promptPin({ sub: 'Enter current PIN', allowCancel: true });
    if (current === null) return;
    if (!(await verifyPin(current))) {
      toast('Wrong PIN');
      return;
    }
    await removePin();
    toast('PIN removed');
    renderSettings(root, state);
  });

  root.querySelector('#backup-export').addEventListener('click', async () => {
    try {
      await exportBackup();
    } catch (err) {
      toast(err.message || 'Backup failed');
    }
  });

  root.querySelector('#backup-restore').addEventListener('click', async () => {
    const file = await pickFile();
    if (!file) return;
    const ok = await confirmSheet({
      title: 'Restore this backup?',
      message: 'Everything on this phone will be replaced by the backup.',
      confirmText: 'Restore',
      danger: false,
    });
    if (!ok) return;
    try {
      const result = await restoreBackupFile(file);
      toast(`Restored ${result.transactions} transactions${result.debts ? ` · ${result.debts} debts` : ''}`);
      document.dispatchEvent(new Event('cashbook:data-changed'));
      renderSettings(root, state);
    } catch (err) {
      toast(err.message || 'Restore failed');
    }
  });
}
