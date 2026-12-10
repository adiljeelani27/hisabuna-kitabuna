// App shell: data loading, screen router, drawer, sheets, PIN lock, back button.

import { init, getAll, listCategories } from './db.js';
import { $, closeSheet } from './ui.js';
import { applyTheme } from './theme.js';
import { renderDashboard } from './screens/dashboard.js';
import { renderCategories } from './screens/categories.js';
import { renderReports } from './screens/reports.js';
import { renderSettings } from './screens/settings.js';
import { openSearchSheet } from './screens/search.js';
import { openTransactionSheet } from './screens/transaction.js';
import { hasPin, promptPin, verifyPin } from './pin.js';

const state = {
  transactions: [],
  categories: [],
  period: 'all',
  screen: 'dashboard',
};

const screens = {
  dashboard: $('#screen-dashboard'),
  categories: $('#screen-categories'),
  reports: $('#screen-reports'),
  settings: $('#screen-settings'),
};

async function loadData() {
  state.transactions = await getAll('transactions');
  state.categories = await listCategories();
}

function render() {
  for (const [name, node] of Object.entries(screens)) node.hidden = name !== state.screen;
  $('#action-bar').hidden = state.screen !== 'dashboard';
  if (state.screen === 'dashboard') renderDashboard(screens.dashboard, state);
  else if (state.screen === 'categories') renderCategories(screens.categories, state);
  else if (state.screen === 'reports') renderReports(screens.reports, state);
  else if (state.screen === 'settings') renderSettings(screens.settings, state);
}

async function refresh() {
  await loadData();
  render();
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
  if (await hasPin()) await lockApp();
  await refresh();

  $('#btn-menu').addEventListener('click', () => showDrawer(true));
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
    App.addListener('appStateChange', ({ isActive }) => { if (isActive) relock(); });
    App.addListener('backButton', ({ canGoBack }) => {
      if (!$('#sheet-backdrop').hidden) { closeSheet(); return; }
      if (!$('#drawer').hidden) { showDrawer(false); return; }
      if (state.screen !== 'dashboard') { showScreen('dashboard'); return; }
      if (!canGoBack) App.exitApp();
    });
  }
}

boot();
