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
}

export function setThemeChoice(choice) {
  localStorage.setItem(KEY, choice);
  applyTheme(choice);
}

media.addEventListener('change', () => {
  if (getThemeChoice() === 'system') applyTheme();
});
