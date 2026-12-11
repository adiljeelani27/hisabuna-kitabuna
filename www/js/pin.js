// PIN lock: only a salted PBKDF2 hash is ever stored, never the PIN itself.

import { getSetting, setSetting, del } from './db.js';
import { $ } from './ui.js';
import { setStatusBarIcons, syncStatusBar } from './theme.js';

const ITERATIONS = 150000;
const LENGTH = 4;

function toB64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

function fromB64(text) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

async function derive(pin, saltB64) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations: ITERATIONS },
    key,
    256,
  );
  return toB64(new Uint8Array(bits));
}

export async function hasPin() {
  return Boolean(await getSetting('pinHash'));
}

export async function setPin(pin) {
  const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await derive(pin, salt);
  await setSetting('pinSalt', salt);
  await setSetting('pinHash', hash);
}

export async function verifyPin(pin) {
  const salt = await getSetting('pinSalt');
  const hash = await getSetting('pinHash');
  if (!hash || !salt) return true;
  return (await derive(pin, salt)) === hash;
}

export async function removePin() {
  await del('settings', 'pinHash');
  await del('settings', 'pinSalt');
}

// Shows the lock overlay and resolves the entered PIN (or null on Cancel).
export function promptPin({ sub = 'Enter your PIN', error = '', allowCancel = false } = {}) {
  return new Promise((resolve) => {
    const lock = $('#lock');
    const dots = $('#pin-dots');
    const err = $('#lock-error');
    const subEl = $('#lock-sub');
    const keypad = $('#keypad');

    subEl.textContent = sub;
    err.textContent = error;
    let digits = '';
    let settled = false;

    const draw = () => {
      dots.innerHTML = Array.from({ length: LENGTH },
        (_, i) => `<span class="pin-dot ${i < digits.length ? 'filled' : ''}"></span>`).join('');
    };

    const cleanup = () => {
      lock.hidden = true;
      keypad.onclick = null;
      document.removeEventListener('keydown', onKey);
      digits = '';
      syncStatusBar();
    };

    const finish = (value) => {
      settled = true;
      cleanup();
      resolve(value);
    };

    const press = (key) => {
      if (settled) return;
      if (key === 'cancel') {
        if (allowCancel) finish(null);
        return;
      }
      if (key === 'back') digits = digits.slice(0, -1);
      else if (/^\d$/.test(key) && digits.length < LENGTH) digits += key;
      err.textContent = '';
      draw();
      if (digits.length === LENGTH) {
        const value = digits;
        setTimeout(() => { if (!settled) finish(value); }, 120);
      }
    };

    const onKey = (e) => {
      if (e.key === 'Backspace') press('back');
      else if (e.key === 'Escape' && allowCancel) press('cancel');
      else if (/^\d$/.test(e.key)) press(e.key);
    };

    keypad.onclick = (e) => {
      const key = e.target.closest('.key');
      if (key) press(key.dataset.key);
    };
    document.addEventListener('keydown', onKey);

    draw();
    lock.hidden = false;
    setStatusBarIcons(true);
  });
}
