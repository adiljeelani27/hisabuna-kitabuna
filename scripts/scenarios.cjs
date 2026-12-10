// Scenarios used by scripts/cdp.cjs
const scenarios = {
  // App loads and the dashboard renders.
  smoke: {
    colorScheme: 'light',
    async run({ evaluate }) {
      await new Promise((r) => setTimeout(r, 500));
      return {
        dashboardLength: await evaluate("document.querySelector('#screen-dashboard').innerHTML.length"),
        screenText: await evaluate("document.querySelector('#screen-dashboard').innerText.slice(0, 120)"),
      };
    },
  },

  // Full user flow: add, edit, delete, search, navigate, exports, persistence.
  flow: {
    colorScheme: 'light',
    async run({ evaluate, send, sleep }) {
      const results = {};

      const addTx = (kind, amount, category) => evaluate(`(async () => {
        document.querySelector('#btn-${kind}').click();
        await new Promise(r => setTimeout(r, 300));
        document.querySelector('#tx-amount').value = '${amount}';
        [...document.querySelectorAll('#cat-chips .chip')].find(c => c.textContent === '${category}').click();
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 400));
        return document.querySelectorAll('.tx-row').length;
      })()`);

      results.rowsAfterIncome = await addTx('income', 12000, 'Salary');
      results.rowsAfterExpense = await addTx('expense', 11500, 'Groceries');

      results.summary = await evaluate(`(() => ({
        head: document.querySelector('.balance-num.head').innerText.trim(),
        tail: document.querySelector('.balance-num.tail').innerText.trim(),
        spent: document.querySelector('.balance-half.dark .pct').innerText.trim(),
        left: document.querySelector('.balance-half.lime .pct').innerText.trim(),
        out: document.querySelector('.balance-half.dark .amount').innerText.trim(),
        in: document.querySelector('.balance-half.lime .amount').innerText.trim(),
        net: document.querySelector('.history-head .caps:last-child').innerText.trim(),
        firstRow: document.querySelector('.tx-row .tx-name').innerText.trim(),
      }))()`);

      // edit the newest row (the expense) and change its amount
      results.afterEdit = await evaluate(`(async () => {
        document.querySelector('.tx-row').click();
        await new Promise(r => setTimeout(r, 300));
        document.querySelector('#tx-amount').value = '3500';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 400));
        return {
          head: document.querySelector('.balance-num.head').innerText.trim(),
          tail: document.querySelector('.balance-num.tail').innerText.trim(),
          spent: document.querySelector('.balance-half.dark .pct').innerText.trim(),
          left: document.querySelector('.balance-half.lime .pct').innerText.trim(),
        };
      })()`);

      // search and filter sheet
      results.search = await evaluate(`(async () => {
        document.querySelector('#btn-search').click();
        await new Promise(r => setTimeout(r, 200));
        const count = document.querySelector('#result-count').innerText;
        document.querySelector('#q').value = 'groceries';
        document.querySelector('#q').dispatchEvent(new Event('input', { bubbles: true }));
        const filtered = document.querySelector('#result-count').innerText;
        document.querySelector('#sheet-backdrop').hidden = true;
        return { count, filtered };
      })()`);

      // navigate through every screen
      results.nav = await evaluate(`(async () => {
        const open = async (screen) => {
          document.querySelector('#btn-menu').click();
          await new Promise(r => setTimeout(r, 100));
          document.querySelector('[data-nav="' + screen + '"]').click();
          await new Promise(r => setTimeout(r, 250));
          const node = document.querySelector('#screen-' + screen);
          return node.hidden ? 'hidden!' : node.innerText.slice(0, 80).replace(/\\n/g, ' | ');
        };
        const rep = await open('reports');
        const cat = await open('categories');
        const set = await open('settings');
        await open('dashboard');
        return { reports: rep, categories: cat, settings: set };
      })()`);

      // exports: patch createObjectURL to capture the generated blobs
      results.exports = await evaluate(`(async () => {
        const saved = [];
        const orig = URL.createObjectURL;
        URL.createObjectURL = (blob) => { saved.push(blob); return orig(blob); };
        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 100));
        document.querySelector('[data-nav="reports"]').click();
        await new Promise(r => setTimeout(r, 300));
        document.querySelector('#export-pdf').click();
        for (let i = 0; i < 40 && saved.length < 1; i++) await new Promise(r => setTimeout(r, 100));
        const pdfToast = document.querySelector('#toast').innerText;
        document.querySelector('#export-xlsx').click();
        for (let i = 0; i < 60 && saved.length < 2; i++) await new Promise(r => setTimeout(r, 100));
        const xlsxToast = document.querySelector('#toast').innerText;
        URL.createObjectURL = orig;
        return { pdfToast, xlsxToast, blobs: saved.map(b => ({ type: b.type, size: b.size })) };
      })()`);

      // persistence: reload and read the same numbers from IndexedDB
      await send('Page.reload');
      await sleep(1500);
      results.afterReload = await evaluate(`(() => ({
        head: document.querySelector('.balance-num.head')?.innerText.trim(),
        tail: document.querySelector('.balance-num.tail')?.innerText.trim(),
        rows: document.querySelectorAll('.tx-row').length,
      }))()`);

      return results;
    },
  },

  // Dark theme screenshot with data.
  dark: {
    colorScheme: 'dark',
    async run({ evaluate }) {
      await evaluate(`(async () => {
        document.querySelector('#btn-income').click();
        await new Promise(r => setTimeout(r, 300));
        document.querySelector('#tx-amount').value = '5000';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 400));
        document.querySelector('#btn-expense').click();
        await new Promise(r => setTimeout(r, 300));
        document.querySelector('#tx-amount').value = '1800';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 400));
        return document.documentElement.dataset.theme;
      })()`);
      return { theme: await evaluate('document.documentElement.dataset.theme') };
    },
  },

  // PIN hashing and backup validation, exercised in the real browser.
  pinBackup: {
    colorScheme: 'light',
    async run({ evaluate }) {
      return await evaluate(`(async () => {
        const pin = await import('./js/pin.js');
        const backup = await import('./js/backup.js');
        await pin.setPin('4821');
        const good = await pin.verifyPin('4821');
        const bad = await pin.verifyPin('0000');
        const has = await pin.hasPin();
        await pin.removePin();
        const afterRemove = await pin.hasPin();

        const payload = {
          app: 'cashbook', version: 1,
          data: {
            transactions: [{ id: 'x1', type: 'income', amount: 100, date: '2026-12-01', account: 'Cash', categoryId: 'c1' }],
            categories: [{ id: 'c1', name: 'Test' }],
            settings: [],
          },
        };
        let validOk = false;
        try { backup.validateBackup(payload); validOk = true; } catch (e) { validOk = e.message; }
        const badPayload = { app: 'cashbook', version: 1, data: { transactions: [{ id: 'x1', type: 'income', amount: -5, date: 'nope', account: 'Cash' }], categories: [], settings: [] } };
        let invalidMsg = '';
        try { backup.validateBackup(badPayload); invalidMsg = 'ACCEPTED?!'; } catch (e) { invalidMsg = e.message; }

        return { good, bad, has, afterRemove, validOk, invalidMsg };
      })()`);
    },
  },
};

module.exports = { scenarios };
