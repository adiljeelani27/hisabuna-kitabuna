// Theme: System (default), Light or Dark. Persisted in localStorage so the
// boot script can apply it before the first paint.

const KEY = 'cashbook-theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');

export function getThemeChoice() {
  return localStorage.getItem(KEY) || 'system';
}

export function resolvedTheme(choice = getThemeChoice()) {
  if (choice === 'dark') return 'dark';
  if (choice === 'light') return 'light';
  return media.matches ? 'dark' : 'light';
}

export function applyTheme(choice = getThemeChoice()) {
  document.documentElement.setAttribute('data-theme', resolvedTheme(choice));
  syncStatusBar();
}

// Status bar icon colour follows the surface: dark icons on the light theme,
// light icons on the dark theme. While the PIN lock is open the surface is
// always cream, so pin.js forces dark icons and calls syncStatusBar on close.
export function setStatusBarIcons(darkIcons) {
  const sb = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.StatusBar;
  if (!sb) return;
  sb.setStyle({ style: darkIcons ? 'DARK' : 'LIGHT' }).catch(() => {});
}

export function syncStatusBar() {
  setStatusBarIcons(document.documentElement.getAttribute('data-theme') !== 'dark');
}

export function setThemeChoice(choice) {
  localStorage.setItem(KEY, choice);
  applyTheme(choice);
}

media.addEventListener('change', () => {
  if (getThemeChoice() === 'system') applyTheme();
});
