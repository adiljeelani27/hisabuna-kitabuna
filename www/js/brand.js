// Naming rules. The official app name is fixed; the two section names are
// user settings and never change it.

export const APP_NAME = 'Hisabuna Kitabuna';
export const DEFAULT_CASHBOOK_NAME = 'Cashbook';
export const DEFAULT_DEBTS_NAME = 'Liabilities & Receivables';

// The name shown in the header for a screen. Everything in the cashbook
// section (dashboard, reports, categories, settings) uses the Cashbook name;
// the Liabilities & Receivables screen uses its own name.
export function sectionName(state, screen = state.screen) {
  if (screen === 'debts') return state.debtsName || DEFAULT_DEBTS_NAME;
  return state.appName || DEFAULT_CASHBOOK_NAME;
}
