// Runs before first paint: applies the saved theme so there is no flash.
(function () {
  try {
    var saved = localStorage.getItem('cashbook-theme') || 'system';
    var dark = saved === 'dark' ||
      (saved === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
  // Hide the main app immediately when the home-screen widget opened this
  // (translucent) activity, so only the Quick Add sheet is ever painted.
  try {
    var cap = window.Capacitor;
    var qa = cap && cap.Plugins && cap.Plugins.QuickAddWidget;
    if (qa && qa.getLaunchMode) {
      qa.getLaunchMode().then(function (r) {
        if (r && r.mode === 'widget') document.documentElement.classList.add('quick-add-mode');
      }).catch(function () {});
    }
  } catch (e) { /* browser preview */ }
})();
