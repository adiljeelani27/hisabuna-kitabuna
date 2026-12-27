// App shell: data loading, screen router, drawer, sheets, PIN lock, back button.

import { init, getAll, listCategories, getSetting, setSetting } from './db.js';
import { listAccounts } from './accounts.js';
import { listDebts } from './debt-store.js';
import { reconcileReminders, launchRecordId, onReminderTap } from './reminders.js';
import {
  reconcileCheckin, launchCheckinDate, onCheckinTap, openCheckinPrompt, getCheckinStatus,
} from './checkin.js';
import { $, closeSheet, el, esc, toast } from './ui.js';
import { applyTheme } from './theme.js';
import { APP_NAME, DEFAULT_CASHBOOK_NAME, DEFAULT_DEBTS_NAME, sectionName } from './brand.js';
import { renderDashboard } from './screens/dashboard.js';
import { renderCategories } from './screens/categories.js';
import { renderReports } from './screens/reports.js';
import { renderSettings } from './screens/settings.js';
import { openSearchSheet } from './screens/search.js';
import { openTxSortSheet, openDebtSortSheet, DEFAULT_TX_SORT, DEFAULT_DEBT_SORT } from './screens/sort.js';
import { openTransactionSheet } from './screens/transaction.js';
import { openAccountsSheet } from './screens/accounts.js';
import { renderDebts, openDebtDetail, prepareDebtFromNotification, fitCardAmounts } from './screens/debts.js';
import { openQuickAdd } from './quick-add.js';
import { openTransferSheet } from './screens/transfer.js';
import { quickAddLaunchMode, closeQuickAddWidget } from './widget.js';
import {
  runAutoMonthlyReport, reconcileAutoReport, monthlyReportLaunchMode, finishMonthlyReportActivity,
} from './auto-report.js';
import { hasPin, promptPin, verifyPin } from './pin.js';

const state = {
  transactions: [],
  categories: [],
  accounts: ['Cash'],
  debts: [],
  appName: DEFAULT_CASHBOOK_NAME,
  debtsName: DEFAULT_DEBTS_NAME,
  period: 'all',
  screen: 'dashboard',
  sortTx: DEFAULT_TX_SORT,
  sortDebts: DEFAULT_DEBT_SORT,
};

const screens = {
  dashboard: $('#screen-dashboard'),
  categories: $('#screen-categories'),
  reports: $('#screen-reports'),
  settings: $('#screen-settings'),
  debts: $('#screen-debts'),
};

async function loadData() {
  state.transactions = await getAll('transactions');
  state.categories = await listCategories();
  state.accounts = await listAccounts();
  state.debts = await listDebts();
  state.appName = await getSetting('appName', DEFAULT_CASHBOOK_NAME);
  state.debtsName = await getSetting('debtsName', DEFAULT_DEBTS_NAME);
}

// The header shows the active section's name; the official app name stays
// fixed (document title and drawer brand) no matter how sections are named.
function applyBrand() {
  const title = $('#header-title');
  const text = $('#header-title-text');
  const name = sectionName(state);
  text.textContent = name;
  if (state.screen === 'debts') {
    fitDebtsTitle(title, text, name);
  } else {
    // Cashbook keeps its length steps; long names shrink so they never
    // collide with the two header icons.
    title.classList.remove('header-title-wrap');
    title.style.fontSize = name.length > 20 ? '17px' : name.length > 14 ? '22px' : name.length > 10 ? '26px' : '';
  }
  $('#drawer-brand').textContent = APP_NAME;
  $('#drawer-cashbook').textContent = state.appName || DEFAULT_CASHBOOK_NAME;
  $('#drawer-debts').textContent = state.debtsName;
  document.title = APP_NAME;
}

// The L&R section name is usually longer than the cashbook one, yet it should
// look as big and bold. Use the largest size up to the cashbook cap (26px)
// that fits on one line; if even 22px does not fit, wrap at 22px instead of
// dropping to a thin 17px line. Very long custom names stay on one line.
function fitDebtsTitle(title, text, name) {
  title.classList.remove('header-title-wrap');
  if (name.length > 30) {
    title.style.fontSize = '16px';
    return;
  }
  if (!text.clientWidth) {
    title.classList.toggle('header-title-wrap', name.length > 20);
    title.style.fontSize = '22px';
    return;
  }
  let size = 26;
  title.style.fontSize = `${size}px`;
  while (size > 22 && text.scrollWidth > text.clientWidth + 1) {
    size -= 1;
    title.style.fontSize = `${size}px`;
  }
  if (text.scrollWidth > text.clientWidth + 1) {
    title.classList.add('header-title-wrap');
  }
}

// Section switcher: the header name opens a small dropdown with the two
// ledgers. Renaming lives in Settings, not here.
let sectionMenu = null;

function closeSectionMenu({ focusTitle = false } = {}) {
  if (!sectionMenu) return;
  sectionMenu.remove();
  sectionMenu = null;
  const title = $('#header-title');
  title.setAttribute('aria-expanded', 'false');
  document.removeEventListener('pointerdown', onSectionPointerDown, true);
  document.removeEventListener('keydown', onSectionKeyDown);
  window.removeEventListener('resize', closeSectionMenu);
  if (focusTitle) title.focus({ preventScroll: true });
}

function onSectionPointerDown(e) {
  if (!sectionMenu) return;
  if (sectionMenu.contains(e.target) || e.target.closest('#header-title')) return;
  closeSectionMenu();
}

function onSectionKeyDown(e) {
  if (!sectionMenu) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    closeSectionMenu({ focusTitle: true });
    return;
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const items = [...sectionMenu.querySelectorAll('.section-option')];
  const index = items.indexOf(document.activeElement);
  const next = e.key === 'ArrowDown'
    ? (index + 1) % items.length
    : (index - 1 + items.length) % items.length;
  items[next].focus();
}

function openSectionMenu() {
  if (sectionMenu) {
    closeSectionMenu();
    return;
  }
  const title = $('#header-title');
  const active = state.screen === 'debts' ? 'debts' : 'dashboard';
  const options = [
    { screen: 'dashboard', name: state.appName || DEFAULT_CASHBOOK_NAME, kind: 'Main ledger' },
    { screen: 'debts', name: state.debtsName || DEFAULT_DEBTS_NAME, kind: 'Debts & loans' },
  ];
  const menu = el(`
    <div class="section-menu" id="section-menu" role="menu" aria-label="Switch section">
      ${options.map((option) => `
        <button type="button" class="section-option ${active === option.screen ? 'active' : ''}"
          data-screen="${option.screen}" role="menuitemradio" aria-checked="${active === option.screen}">
          <span class="section-option-text">
            <span class="section-option-name">${esc(option.name)}</span>
            <span class="section-option-kind">${esc(option.kind)}</span>
          </span>
          <svg class="section-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>
        </button>`).join('')}
    </div>
  `);
  document.body.appendChild(menu);

  // centred under the header name, kept inside the viewport
  const rect = title.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const margin = 8;
  const left = Math.max(margin, Math.min(
    rect.left + rect.width / 2 - menuRect.width / 2,
    window.innerWidth - menuRect.width - margin,
  ));
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(rect.bottom + 8)}px`;

  sectionMenu = menu;
  title.setAttribute('aria-expanded', 'true');
  menu.querySelector('.section-option')?.focus({ preventScroll: true });
  menu.addEventListener('click', (e) => {
    const option = e.target.closest('[data-screen]');
    if (!option) return;
    const screen = option.dataset.screen;
    closeSectionMenu();
    showScreen(screen);
  });
  document.addEventListener('pointerdown', onSectionPointerDown, true);
  document.addEventListener('keydown', onSectionKeyDown);
  window.addEventListener('resize', closeSectionMenu);
}

function render() {
  applyBrand();
  for (const [name, node] of Object.entries(screens)) node.hidden = name !== state.screen;
  $('#action-bar').hidden = state.screen !== 'dashboard';
  $('#btn-sort').hidden = state.screen !== 'dashboard' && state.screen !== 'debts';
  if (state.screen === 'dashboard') renderDashboard(screens.dashboard, state);
  else if (state.screen === 'categories') renderCategories(screens.categories, state);
  else if (state.screen === 'reports') renderReports(screens.reports, state);
  else if (state.screen === 'settings') renderSettings(screens.settings, state);
  else if (state.screen === 'debts') renderDebts(screens.debts, state);
}

function dataSignature() {
  return JSON.stringify([
    state.transactions,
    state.categories,
    state.accounts,
    state.debts,
    state.appName,
    state.debtsName,
  ]);
}

// The home-screen widget runs in its own activity on the same IndexedDB. When
// this app comes back to the foreground it must pick up entries saved there
// instead of showing the in-memory state from before the widget opened.
let resumeSyncing = false;
async function syncDataOnResume() {
  if (resumeSyncing) return;
  resumeSyncing = true;
  const before = dataSignature();
  try {
    await loadData();
    if (dataSignature() !== before) render();
  } catch {
    // Keep the last rendered data if a sync read fails.
  } finally {
    resumeSyncing = false;
  }
}

async function refresh() {
  await loadData();
  render();
  // Keep due-date alarms in step with today's dates and outstanding amounts.
  reconcileReminders().catch(() => {});
  // Re-arm the daily check-in from the saved time (safe to call repeatedly).
  reconcileCheckin().catch(() => {});
  // Keep the automatic monthly report alarm armed/disabled to match Settings.
  reconcileAutoReport().catch(() => {});
}

function showScreen(name) {
  state.screen = name;
  $('#drawer').hidden = true;
  render();
}

function showDrawer(show) {
  $('#drawer').hidden = !show;
  // The ledger group always starts closed; tapping Dashboard reveals it.
  if (show) setLedgerGroup(false);
}

function setLedgerGroup(open) {
  $('#drawer-dashboard').setAttribute('aria-expanded', String(open));
  $('#drawer-ledgers').hidden = !open;
}

let locking = false;
// When the user last unlocked. Launch/resume events can arrive a moment after
// the PIN screen closes; a short grace stops them from opening it again.
let unlockedAt = 0;
const UNLOCK_GRACE_MS = 3000;

// Check-in taps are held until the app is actually visible and unlocked, so
// the question never appears behind the PIN screen.
let pendingCheckinDate = null;

async function showCheckinIfNeeded(date) {
  if (!date) return;
  if (locking || document.visibilityState !== 'visible' || !$('#lock').hidden) {
    pendingCheckinDate = date;
    return;
  }
  const status = await getCheckinStatus();
  if (status.savedDate === date) return;
  await openCheckinPrompt({
    date,
    onSaved: () => { document.dispatchEvent(new Event('cashbook:data-changed')); },
  });
}

function queueCheckin(date) {
  showCheckinIfNeeded(date).catch(() => {});
}

function flushPendingCheckin() {
  if (!pendingCheckinDate) return;
  const date = pendingCheckinDate;
  pendingCheckinDate = null;
  showCheckinIfNeeded(date).catch(() => {});
}

async function lockApp() {
  // Claim the lock before awaiting, so overlapping visibility/app events
  // cannot stack a second PIN screen on top of the first.
  if (locking) return;
  locking = true;
  try {
    if (!(await hasPin())) return;
    let error = '';
    while (true) {
      const pin = await promptPin({ sub: 'Enter your PIN', error, allowCancel: true });
      if (pin === null) {
        // Cancel on the open/lock screen must leave the app, never unlock it.
        // In a browser preview there is nowhere to go, so stay locked.
        const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
        if (App && App.exitApp) {
          App.exitApp();
          return;
        }
        error = 'Enter your PIN to continue';
        continue;
      }
      if (await verifyPin(pin)) { unlockedAt = Date.now(); break; }
      error = 'Wrong PIN, try again';
    }
  } finally {
    locking = false;
  }
  flushPendingCheckin();
}

async function boot() {
  applyTheme();
  // Hidden host opened by the monthly alarm: generate the due report, re-arm
  // the next month and finish without showing the app.
  const autoMode = await monthlyReportLaunchMode();
  if (autoMode === 'scheduled') {
    document.documentElement.classList.add('auto-report-mode');
    await init();
    try {
      await runAutoMonthlyReport();
      await reconcileAutoReport();
    } catch {
      // Next app open catches up if the file could not be saved.
    }
    await finishMonthlyReportActivity();
    document.documentElement.dataset.ready = '1';
    return;
  }
  const launchMode = await quickAddLaunchMode();
  if (launchMode === 'widget') {
    document.documentElement.classList.add('quick-add-mode');
    await init();
    const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (App && App.addListener) {
      App.addListener('backButton', () => {
        closeSheet();
        closeQuickAddWidget();
      });
    }
    await openQuickAdd({
      mode: 'widget',
      onClose: () => { closeQuickAddWidget(); },
    });
    document.documentElement.dataset.ready = '1';
    return;
  }
  await init();
  // brand before the lock so the PIN screen shows the right name
  state.appName = await getSetting('appName', DEFAULT_CASHBOOK_NAME);
  state.debtsName = await getSetting('debtsName', DEFAULT_DEBTS_NAME);
  applyBrand();
  if (await hasPin()) await lockApp();
  await refresh();
  // Catch up any report missed while the phone was off or the app was closed.
  runAutoMonthlyReport()
    .then((result) => {
      if (result && result.ran && state.screen === 'settings') render();
    })
    .catch(() => {});

  const openFromNotification = async (recordId) => {
    const record = await prepareDebtFromNotification(recordId, state);
    if (!record) {
      toast('That record no longer exists');
      return;
    }
    showScreen('debts');
    openDebtDetail(record.id, state);
  };
  onReminderTap((recordId) => { openFromNotification(recordId).catch(() => {}); });
  launchRecordId()
    .then((recordId) => { if (recordId) openFromNotification(recordId).catch(() => {}); })
    .catch(() => {});

  // The daily check-in asks the same question in-app when its notification is
  // tapped; wait until the PIN screen is done before showing the sheet.
  onCheckinTap((date) => queueCheckin(date));
  launchCheckinDate()
    .then((date) => { if (date) queueCheckin(date); })
    .catch(() => {});

  $('#btn-menu').addEventListener('click', () => showDrawer(true));
  // Dashboard is a group: tapping it shows the two ledgers (saved names), and
  // either one navigates. It never leaves the drawer unless a ledger is picked.
  $('#drawer-dashboard').addEventListener('click', () => {
    const open = $('#drawer-dashboard').getAttribute('aria-expanded') === 'true';
    setLedgerGroup(!open);
  });
  $('#header-title').addEventListener('click', openSectionMenu);
  $('#header-title').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openSectionMenu();
    }
  });
  $('#btn-sort').addEventListener('click', () => {
    if (state.screen === 'dashboard') {
      openTxSortSheet(state, (sort) => {
        state.sortTx = sort;
        render();
      });
    } else if (state.screen === 'debts') {
      openDebtSortSheet(state, (sort) => {
        state.sortDebts = sort;
        render();
      });
    }
  });
  $('#btn-income').addEventListener('click', () => {
    if (state.screen !== 'dashboard') showScreen('dashboard');
    openTransactionSheet({ type: 'income' });
  });
  $('#btn-expense').addEventListener('click', () => {
    if (state.screen !== 'dashboard') showScreen('dashboard');
    openTransactionSheet({ type: 'expense' });
  });

  $('#drawer').addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      if (nav.dataset.nav === 'search') openSearchSheet(state);
      else showScreen(nav.dataset.nav);
      showDrawer(false);
      return;
    }
    if (e.target.closest('[data-transfer]')) {
      showDrawer(false);
      openTransferSheet();
      return;
    }
    if (e.target.closest('[data-accounts]')) {
      openAccountsSheet(state.transactions, state.accounts);
      showDrawer(false);
      return;
    }
    if (!e.target.closest('.drawer-panel')) showDrawer(false);
  });

  document.addEventListener('cashbook:data-changed', refresh);

  // The L&R header size is measured against the available width, so a rotation
  // or split-screen resize must re-fit it.
  let brandFrame = 0;
  window.addEventListener('resize', () => {
    if (brandFrame) return;
    brandFrame = requestAnimationFrame(() => {
      brandFrame = 0;
      applyBrand();
      if (state.screen === 'debts') fitCardAmounts(screens.debts);
    });
  });

  // Relock only after a real trip to the background. The launch/resume events
  // can arrive late and would otherwise cover a just-unlocked app with the PIN
  // screen again while the user is typing.
  let wasBackgrounded = false;
  const relockIfNeeded = () => {
    if (!wasBackgrounded) return;
    wasBackgrounded = false;
    if (Date.now() - unlockedAt < UNLOCK_GRACE_MS) return;
    lockApp();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') wasBackgrounded = true;
    else {
      relockIfNeeded();
      flushPendingCheckin();
      syncDataOnResume();
    }
  });
  const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (App) {
    App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) { wasBackgrounded = true; return; }
      relockIfNeeded();
      flushPendingCheckin();
      syncDataOnResume();
      reconcileReminders().catch(() => {});
      reconcileCheckin().catch(() => {});
      reconcileAutoReport().catch(() => {});
      // Catch up a late entry or month-end that happened while the app was away,
      // then refresh the status if Settings is the visible screen.
      runAutoMonthlyReport()
        .then(() => {
          if (state.screen === 'settings') render();
        })
        .catch(() => {
          if (state.screen === 'settings') render();
        });
    });
    App.addListener('backButton', ({ canGoBack }) => {
      if (sectionMenu) { closeSectionMenu(); return; }
      if (!$('#sheet-backdrop').hidden) { closeSheet(); return; }
      if (!$('#drawer').hidden) { showDrawer(false); return; }
      if (state.screen !== 'dashboard') { showScreen('dashboard'); return; }
      if (!canGoBack) App.exitApp();
    });
  }
  document.documentElement.dataset.ready = '1';
}

boot();
