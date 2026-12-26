// Quick Add home-screen widget bridge. The Android app owns the 1x1 widget and
// the pin request; in a plain browser these helpers fall back to instructions.

export const WIDGET_STEPS = [
  'Touch and hold an empty spot on the home screen.',
  'Tap Widgets.',
  'Find Hisabuna Kitabuna.',
  'Drag Quick Add onto the home screen.',
];

export function widgetPlugin() {
  const cap = typeof window !== 'undefined' ? window.Capacitor : null;
  return cap && cap.Plugins && cap.Plugins.QuickAddWidget ? cap.Plugins.QuickAddWidget : null;
}

export function widgetSupported() {
  return Boolean(widgetPlugin());
}

// "requested" means the launcher's pin dialog is showing; "fallback" means
// this device cannot pin widgets (or we are in a browser) so show the steps.
export async function requestQuickAddWidget(plugin = widgetPlugin()) {
  if (!plugin || !plugin.requestPin) return 'fallback';
  try {
    if (plugin.isPinSupported) {
      const support = await plugin.isPinSupported();
      if (!support || !support.supported) return 'fallback';
    }
    const result = await plugin.requestPin();
    return result && result.requested ? 'requested' : 'fallback';
  } catch {
    return 'fallback';
  }
}

export async function quickAddLaunchMode() {
  const plugin = widgetPlugin();
  if (!plugin || !plugin.getLaunchMode) return 'app';
  try {
    const result = await plugin.getLaunchMode();
    return result && result.mode === 'widget' ? 'widget' : 'app';
  } catch {
    return 'app';
  }
}

export async function closeQuickAddWidget() {
  const plugin = widgetPlugin();
  if (!plugin || !plugin.close) return;
  try {
    await plugin.close();
  } catch {
    // Activity may already be finishing.
  }
}

export async function openWidgetStepsSheet() {
  const { el, openSheet, closeSheet } = await import('./ui.js');
  const node = el(`
    <div>
      <div class="sheet-handle"></div>
      <h2 class="sheet-title">Add Quick Add widget</h2>
      <ol class="widget-steps">
        ${WIDGET_STEPS.map((step) => `<li>${step}</li>`).join('')}
      </ol>
      <div class="sheet-actions">
        <button type="button" class="btn btn-income btn-block" id="widget-steps-done">Done</button>
      </div>
    </div>
  `);
  node.querySelector('#widget-steps-done').addEventListener('click', closeSheet);
  openSheet(node);
}
