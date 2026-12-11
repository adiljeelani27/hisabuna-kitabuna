// App shell: data loading, screen router, drawer, sheets, PIN lock, back button.

import { init, getAll, listCategories, getSetting, setSetting } from './db.js';
import { listAccounts } from './accounts.js';
import { listDebts } from './debt-store.js';
import { reconcileReminders, launchRecordId, onReminderTap } from './reminders.js';
import { $, closeSheet, el, openSheet, toast } from './ui.js';
import { applyTheme } from './theme.js';
import { renderDashboard } from './screens/dashboard.js';
import { renderCategories } from './screens/categories.js';
import { renderReports } from './screens/reports.js';
import { renderSettings } from './screens/settings.js';
import { openSearchSheet } from './screens/search.js';
import { openTransactionSheet } from './screens/transaction.js';
import { openAccountsSheet } from './screens/accounts.js';
import { renderDebts, openDebtDetail, prepareDebtFromNotification } from './screens/debts.js';
import { hasPin, promptPin, verifyPin } from './pin.js';

const DEFAULT_APP_NAME = 'Hisabuna Kitabuna';

const state = {
  transactions: [],
  categories: [],
  accounts: ['Cash'],
  debts: [],
  appName: DEFAULT_APP_NAME,
  period: 'all',
  screen: 'dashboard',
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
  state.appName = await getSetting('appName', DEFAULT_APP_NAME);
}

// The name in the header is a setting; the same name is used everywhere
// (drawer, lock screen, PDF and Excel header).
function applyBrand() {
  const title = $('#header-title');
  title.textContent = state.appName;
  // long names shrink so they never collide with the two header icons
  title.style.fontSize = state.appName.length > 14 ? '22px' : state.appName.length > 10 ? '26px' : '';
  $('#drawer-brand').textContent = state.appName;
  $('#lock-title').textContent = state.appName;
  document.title = state.appName;
}

// Clicking the header name opens a small editor. Empty resets to the default.
function openNameEditor() {
  const node = el(`
    <form>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">App name</h2>
      <p class="muted" style="margin-top:-10px">Shown on the main screen and on PDF/Excel reports.</p>
      <div class="field">
        <input type="text" id="name-input" maxlength="30" value="${state.appName.replaceAll('"', '&quot;')}">
      </div>
      <div class="sheet-actions">
        <button type="button" class="btn btn-ghost btn-block" id="name-reset">Default</button>
        <button type="submit" class="btn btn-income btn-block">Save</button>
      </div>
    </form>
  `);
  openSheet(node);
  node.querySelector('#name-input').focus({ preventScroll: true });
  node.querySelector('#name-reset').addEventListener('click', () => {
    node.querySelector('#name-input').value = DEFAULT_APP_NAME;
  });
  node.addEventListener('submit', async (e) => {
    e.preventDefault();
    const value = node.querySelector('#name-input').value.trim() || DEFAULT_APP_NAME;
    await setSetting('appName', value);
    state.appName = value;
    applyBrand();
    closeSheet();
    toast('Name updated');
  });
}

function render() {
  for (const [name, node] of Object.entries(screens)) node.hidden = name !== state.screen;
  $('#action-bar').hidden = state.screen !== 'dashboard';
  if (state.screen === 'dashboard') renderDashboard(screens.dashboard, state);
  else if (state.screen === 'categories') renderCategories(screens.categories, state);
  else if (state.screen === 'reports') renderReports(screens.reports, state);
  else if (state.screen === 'settings') renderSettings(screens.settings, state);
  else if (state.screen === 'debts') renderDebts(screens.debts, state);
}

async function refresh() {
  await loadData();
  applyBrand();
  render();
  // Keep due-date alarms in step with today's dates and outstanding amounts.
  reconcileReminders().catch(() => {});
}

function showScreen(name) {
  state.screen = name;
  $('#drawer').hidden = true;
  render();
}

function showDrawer(show) {
  $('#drawer').hidden = !show;
}

let locking = false;
async function lockApp() {
  if (locking || !(await hasPin())) return;
  locking = true;
  try {
    let error = '';
    while (true) {
      const pin = await promptPin({ sub: 'Enter your PIN', error });
      if (pin === null) break;
      if (await verifyPin(pin)) break;
      error = 'Wrong PIN, try again';
    }
  } finally {
    locking = false;
  }
}

async function boot() {
  applyTheme();
  await init();
  // brand before the lock so the PIN screen shows the right name
  state.appName = await getSetting('appName', DEFAULT_APP_NAME);
  applyBrand();
  if (await hasPin()) await lockApp();
  await refresh();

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

  $('#btn-menu').addEventListener('click', () => showDrawer(true));
  $('#header-title').addEventListener('click', openNameEditor);
  $('#btn-search').addEventListener('click', () => openSearchSheet(state));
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
    if (e.target.closest('[data-accounts]')) {
      openAccountsSheet(state.transactions, state.accounts);
      showDrawer(false);
      return;
    }
    if (!e.target.closest('.drawer-panel')) showDrawer(false);
  });

  document.addEventListener('cashbook:data-changed', refresh);

  // Relock after the app goes to the background.
  const relock = () => { lockApp(); };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') relock();
  });
  const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (App) {
    App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) return;
      relock();
      reconcileReminders().catch(() => {});
    });
    App.addListener('backButton', ({ canGoBack }) => {
      if (!$('#sheet-backdrop').hidden) { closeSheet(); return; }
      if (!$('#drawer').hidden) { showDrawer(false); return; }
      if (state.screen !== 'dashboard') { showScreen('dashboard'); return; }
      if (!canGoBack) App.exitApp();
    });
  }
}

boot();
