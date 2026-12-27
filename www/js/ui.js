// Tiny DOM helpers shared by every screen.

export const $ = (sel, root = document) => root.querySelector(sel);

export const PERIOD_TABS = [['all', 'All'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']];

export function periodTabsHTML(active) {
  return PERIOD_TABS.map(([key, label]) =>
    `<button class="tab ${active === key ? 'active' : ''}" data-period="${key}">${label}</button>`).join('');
}

export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Builds an element from a template string.
export function el(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html.trim();
  return tpl.content.firstElementChild;
}

let toastTimer = null;
export function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 2200);
}

// One sheet at a time, rendered into #sheet. `onDismiss` lets a sheet settle
// its promise when the user taps the empty backdrop instead of a button.
let dismissHandler = null;

export function openSheet(content, { onDismiss = null, className = '', backdropClassName = '' } = {}) {
  const backdrop = $('#sheet-backdrop');
  const sheet = $('#sheet');
  backdrop.className = backdropClassName ? `sheet-backdrop ${backdropClassName}` : 'sheet-backdrop';
  sheet.className = className ? `sheet ${className}` : 'sheet';
  sheet.replaceChildren(content);
  backdrop.hidden = false;
  dismissHandler = onDismiss;
  document.body.style.overflow = 'hidden';
  return sheet;
}

export function closeSheet() {
  const backdrop = $('#sheet-backdrop');
  backdrop.hidden = true;
  backdrop.className = 'sheet-backdrop';
  const sheet = $('#sheet');
  sheet.className = 'sheet';
  sheet.replaceChildren();
  dismissHandler = null;
  document.body.style.overflow = '';
}

// A tap on the dimmed backdrop (but not on the sheet itself) closes the sheet.
function dismissSheet() {
  const handler = dismissHandler;
  closeSheet();
  if (handler) handler();
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const backdrop = $('#sheet-backdrop');
    if (!backdrop || backdrop.hidden || e.target !== backdrop) return;
    dismissSheet();
  });
}

// Loads the big UMD vendor scripts only when a screen actually needs them.
const scripts = new Map();
export function loadScript(src) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Could not load ${src}`));
      document.head.appendChild(s);
    }));
  }
  return scripts.get(src);
}

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Simple confirm dialog using the sheet.
export function confirmSheet({ title, message, confirmText = 'Delete', danger = true }) {
  return new Promise((resolve) => {
    const node = el(`
      <div>
        <div class="sheet-handle"></div>
        <h2 class="sheet-title">${esc(title)}</h2>
        ${message ? `<p class="muted" style="margin:0 0 4px">${esc(message)}</p>` : ''}
        <div class="sheet-actions">
          <button class="btn btn-ghost btn-block" data-act="cancel">Cancel</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-income'} btn-block" data-act="ok">${esc(confirmText)}</button>
        </div>
      </div>
    `);
    node.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      closeSheet();
      resolve(act === 'ok');
    });
    openSheet(node, { onDismiss: () => resolve(false) });
  });
}

// Asks for one line of text in a sheet. Resolves to the trimmed text, or null
// when cancelled. `validate` returns an error message (or null).
export function inputSheet({ title, label = 'Name', value = '', placeholder = '', confirmText = 'Save', maxlength = 40, validate = null }) {
  return new Promise((resolve) => {
    const node = el(`
      <form>
        <div class="sheet-handle"></div>
        <h2 class="sheet-title">${esc(title)}</h2>
        <div class="field">
          <label class="field-label caps-sm" for="input-sheet-value">${esc(label)}</label>
          <input id="input-sheet-value" type="text" maxlength="${maxlength}" placeholder="${esc(placeholder)}" value="${esc(value)}" autocomplete="off">
        </div>
        <div class="sheet-actions">
          <button type="button" class="btn btn-ghost btn-block" data-act="cancel">Cancel</button>
          <button type="submit" class="btn btn-income btn-block">${esc(confirmText)}</button>
        </div>
      </form>
    `);
    const finish = (result) => {
      closeSheet();
      resolve(result);
    };
    node.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="cancel"]')) finish(null);
    });
    node.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = node.querySelector('#input-sheet-value').value.trim();
      if (!text) {
        toast('Enter a name');
        return;
      }
      const error = validate ? validate(text) : null;
      if (error) {
        toast(error);
        return;
      }
      finish(text);
    });
    openSheet(node, { onDismiss: () => resolve(null) });
    const input = node.querySelector('#input-sheet-value');
    input.focus({ preventScroll: true });
    input.select();
  });
}
