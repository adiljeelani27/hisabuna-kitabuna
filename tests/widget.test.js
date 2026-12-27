// Quick Add widget helper logic (native side is checked by the Android build
// and CDP fallback scenario).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WIDGET_STEPS, requestQuickAddWidget, quickAddLaunchMode, closeQuickAddWidget,
} from '../www/js/widget.js';

test('Quick Add is opened from the widget only, not the drawer menu', () => {
  const html = readFileSync(new URL('../www/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /data-quick-add/);
  assert.match(html, /data-transfer="1"/);
});

test('widget layout is a compact transparent square with a label below', () => {
  const layout = readFileSync(
    new URL('../android/app/src/main/res/layout/widget_quick_add.xml', import.meta.url), 'utf8');
  assert.match(layout, /android:background="@android:color\/transparent"/);
  assert.match(layout, /android:layout_width="44dp"/);
  assert.match(layout, /android:layout_height="44dp"/);
  assert.match(layout, /@drawable\/ic_widget_quick_add/);
  assert.doesNotMatch(layout, /widget_quick_add_bg/);
});

test('widget fallback steps name the launcher, app and Quick Add', () => {
  assert.equal(WIDGET_STEPS.length, 4);
  const text = WIDGET_STEPS.join(' ');
  assert.match(text, /home screen/i);
  assert.match(text, /Widgets/);
  assert.match(text, /Hisabuna Kitabuna/);
  assert.match(text, /Quick Add/);
});

test('requestQuickAddWidget uses pinning when supported', async () => {
  let pinCalls = 0;
  const plugin = {
    async isPinSupported() { return { supported: true }; },
    async requestPin() { pinCalls += 1; return { requested: true, supported: true }; },
  };
  assert.equal(await requestQuickAddWidget(plugin), 'requested');
  assert.equal(pinCalls, 1);
});

test('requestQuickAddWidget falls back without pin support or plugin', async () => {
  let pinCalls = 0;
  const noSupport = {
    async isPinSupported() { return { supported: false }; },
    async requestPin() { pinCalls += 1; return { requested: true }; },
  };
  assert.equal(await requestQuickAddWidget(noSupport), 'fallback');
  assert.equal(pinCalls, 0);

  const declined = {
    async isPinSupported() { return { supported: true }; },
    async requestPin() { return { requested: false, supported: true }; },
  };
  assert.equal(await requestQuickAddWidget(declined), 'fallback');

  const broken = { async requestPin() { throw new Error('nope'); } };
  assert.equal(await requestQuickAddWidget(broken), 'fallback');
  assert.equal(await requestQuickAddWidget(null), 'fallback');
});

test('launch mode and close talk to the native widget plugin', async () => {
  let closed = 0;
  const fake = {
    async getLaunchMode() { return { mode: 'widget' }; },
    async close() { closed += 1; },
  };
  globalThis.window = { Capacitor: { Plugins: { QuickAddWidget: fake } } };
  try {
    assert.equal(await quickAddLaunchMode(), 'widget');
    await closeQuickAddWidget();
    assert.equal(closed, 1);
    assert.equal(await requestQuickAddWidget(), 'fallback');
  } finally {
    delete globalThis.window;
  }
  assert.equal(await quickAddLaunchMode(), 'app');
});
