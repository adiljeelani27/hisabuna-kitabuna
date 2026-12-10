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
        number: document.querySelector('.balance-layer.cream .balance-number').innerText.trim(),
        spent: document.querySelector('.balance-layer.cream .balance-top .pct:first-child').innerText.trim(),
        left: document.querySelector('.balance-layer.cream .balance-top .pct:last-child').innerText.trim(),
        out: document.querySelector('.balance-layer.cream .bl-left .amount').innerText.trim(),
        in: document.querySelector('.balance-layer.cream .bl-right .amount').innerText.trim(),
        net: document.querySelector('.history-head .caps:last-child').innerText.trim(),
        firstRow: document.querySelector('.tx-row .tx-name').innerText.trim(),
        barSpent: document.querySelector('.balance-block').style.getPropertyValue('--spent'),
      }))()`);

      // tapping the big balance digits opens the accounts sheet (Cash by default)
      results.accountsTap = await evaluate(`(async () => {
        document.querySelector('.balance-hit').click();
        await new Promise(r => setTimeout(r, 300));
        const title = document.querySelector('#sheet .sheet-title')?.innerText;
        const rows = [...document.querySelectorAll('#sheet #acc-list .list-row')].map((r) => r.dataset.name);
        const fabGone = !document.querySelector('.fab');
        const ui = await import('./js/ui.js');
        ui.closeSheet();
        return { title, rows, fabGone };
      })()`);

      // edit the newest row (the expense) and change its amount
      results.afterEdit = await evaluate(`(async () => {
        document.querySelector('.tx-row').click();
        await new Promise(r => setTimeout(r, 300));
        document.querySelector('#tx-amount').value = '3500';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 400));
        return {
          number: document.querySelector('.balance-layer.cream .balance-number').innerText.trim(),
          spent: document.querySelector('.balance-layer.cream .balance-top .pct:first-child').innerText.trim(),
          left: document.querySelector('.balance-layer.cream .balance-top .pct:last-child').innerText.trim(),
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
        number: document.querySelector('.balance-layer.cream .balance-number')?.innerText.trim(),
        rows: document.querySelectorAll('.tx-row').length,
      }))()`);

      return results;
    },
  },

  // The sheet opens straight in the type chosen on the dashboard, and
  // categories can be added or renamed (Other) right inside the sheet.
  categories: {
    colorScheme: 'light',
    async run({ evaluate }) {
      return await evaluate(`(async () => {
        const out = {};
        document.querySelector('#btn-expense').click();
        await new Promise(r => setTimeout(r, 300));
        const banner = document.querySelector('.type-banner');
        out.banner = banner.innerText.trim().replace(/\\s+/g, ' ');
        out.bannerExpense = banner.classList.contains('expense');
        out.hasTypeSeg = Boolean(document.querySelector('#type-seg'));

        document.querySelector('#cat-chips .chip.add').click();
        document.querySelector('#cat-name').value = 'Pocket Money';
        document.querySelector('#cat-save').click();
        await new Promise(r => setTimeout(r, 400));
        out.added = document.querySelector('#cat-chips .chip.active').innerText.trim();

        document.querySelector('#cat-chips .chip.active').click();
        document.querySelector('#cat-name').value = 'Snacks';
        document.querySelector('#cat-save').click();
        await new Promise(r => setTimeout(r, 400));
        out.renamed = document.querySelector('#cat-chips .chip.active').innerText.trim();

        const db = await import('./js/db.js');
        out.saved = (await db.listCategories()).map(c => c.name).includes('Snacks');

        document.querySelector('#tx-amount').value = '300';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 450));
        out.rowName = document.querySelector('.tx-row .tx-name').innerText.trim();
        out.rows = document.querySelectorAll('.tx-row').length;
        return out;
      })()`);
    },
  },

  // Cash is the default account; the user adds, selects, renames and removes
  // the rest, and transactions follow a rename.
  accounts: {
    colorScheme: 'light',
    async run({ evaluate }) {
      return await evaluate(`(async () => {
        const out = {};
        document.querySelector('#btn-expense').click();
        await new Promise(r => setTimeout(r, 300));
        out.defaultAccount = document.querySelector('#acc-chips .chip.active').innerText.trim();
        document.querySelector('#tx-amount').value = '700';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 450));

        document.querySelector('.balance-hit').click();
        await new Promise(r => setTimeout(r, 300));
        out.initialRows = [...document.querySelectorAll('#acc-list .list-row')].map(r => r.dataset.name);
        out.cashTag = document.querySelector('#acc-list .tag')?.innerText.trim();

        document.querySelector('#acc-name').value = 'HBL';
        document.querySelector('#acc-add').click();
        await new Promise(r => setTimeout(r, 350));
        out.afterAdd = [...document.querySelectorAll('#acc-list .list-row')].map(r => r.dataset.name);

        const ui = await import('./js/ui.js');
        ui.closeSheet();
        document.querySelector('#btn-income').click();
        await new Promise(r => setTimeout(r, 300));
        out.formAccounts = [...document.querySelectorAll('#acc-chips .chip')].map(c => c.innerText.trim());
        [...document.querySelectorAll('#acc-chips .chip')].find(c => c.innerText.trim() === 'HBL').click();
        document.querySelector('#tx-amount').value = '2000';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 450));

        document.querySelector('.balance-hit').click();
        await new Promise(r => setTimeout(r, 300));
        document.querySelector('#acc-list .list-row[data-name="HBL"] [data-act="rename"]').click();
        await new Promise(r => setTimeout(r, 300));
        document.querySelector('#input-sheet-value').value = 'Meezan';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 700));
        out.afterRename = [...document.querySelectorAll('#acc-list .list-row')].map(r => r.dataset.name);
        out.meezanBalance = document.querySelector('#acc-list .list-row[data-name="Meezan"] .list-amount')?.innerText.trim();
        out.oldNameLeft = [...document.querySelectorAll('.tx-sub')].some(n => n.innerText.includes('HBL'));
        ui.closeSheet();

        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 150));
        document.querySelector('[data-accounts]').click();
        await new Promise(r => setTimeout(r, 300));
        out.drawerOpened = document.querySelector('#sheet .sheet-title')?.innerText;
        ui.closeSheet();
        return out;
      })()`);
    },
  },

  // Generates the real PDF and Excel files and returns them as base64 so the
  // runner can save them under tests/out/ for inspection.
  exports: {
    colorScheme: 'light',
    async run({ evaluate }) {
      return await evaluate(`(async () => {
        for (const [kind, amount, cat] of [['income', 12000, 'Salary'], ['expense', 11500, 'Groceries'], ['expense', 3500, 'Food & Dining']]) {
          document.querySelector('#btn-' + kind).click();
          await new Promise(r => setTimeout(r, 300));
          document.querySelector('#tx-amount').value = String(amount);
          [...document.querySelectorAll('#cat-chips .chip')].find(c => c.textContent === cat).click();
          document.querySelector('#sheet form').requestSubmit();
          await new Promise(r => setTimeout(r, 400));
        }
        const saved = [];
        const orig = URL.createObjectURL;
        URL.createObjectURL = (blob) => { saved.push(blob); return orig(blob); };

        // custom app name must appear in the PDF header
        document.querySelector('#header-title').click();
        await new Promise(r => setTimeout(r, 200));
        document.querySelector('#name-input').value = 'HISAB TEST';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 300));
        const headerName = document.querySelector('#header-title').innerText;

        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 100));
        document.querySelector('[data-nav="reports"]').click();
        await new Promise(r => setTimeout(r, 300));
        document.querySelector('#export-pdf').click();
        for (let i = 0; i < 40 && saved.length < 1; i++) await new Promise(r => setTimeout(r, 100));
        document.querySelector('#export-xlsx').click();
        for (let i = 0; i < 60 && saved.length < 2; i++) await new Promise(r => setTimeout(r, 100));
        URL.createObjectURL = orig;
        const pdfText = await saved[0].text();
        const nameInPdf = pdfText.includes('HISAB TEST');
        // reset the name to the default
        const db = await import('./js/db.js');
        await db.setSetting('appName', 'Hisabuna Kitabuna');
        const toB64 = (blob) => new Promise((resolve) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result).split(',')[1]);
          fr.readAsDataURL(blob);
        });
        return {
          __files: [
            { name: 'report.pdf', base64: await toB64(saved[0]) },
            { name: 'report.xlsx', base64: await toB64(saved[1]) },
          ],
          sizes: saved.map(b => b.size),
          headerName,
          nameInPdf,
        };
      })()`);
    },
  },

  // Captures a screenshot of every sheet and screen into tests/screens/.
  screens: {
    colorScheme: 'light',
    async run({ evaluate, send }) {
      const files = [];
      const shoot = async (name) => {
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        files.push({ name: `${name}.png`, base64: shot.data });
      };
      const pause = (ms) => evaluate(`new Promise(r => setTimeout(r, ${ms}))`);

      await evaluate(`(async () => { for (const [kind, amount, cat] of [['income', 12000, 'Salary'], ['expense', 11500, 'Groceries'], ['expense', 2500, 'Food & Dining']]) {
        document.querySelector('#btn-' + kind).click();
        await new Promise(r => setTimeout(r, 250));
        document.querySelector('#tx-amount').value = String(amount);
        [...document.querySelectorAll('#cat-chips .chip')].find(c => c.textContent === cat).click();
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 350));
      } })()`);

      await evaluate("document.querySelector('#btn-expense').click()");
      await pause(300);
      await shoot('sheet-transaction');

      await evaluate("document.querySelector('#btn-search').click()");
      await pause(250);
      await shoot('sheet-search');

      await evaluate("document.querySelector('.balance-hit').click()");
      await pause(250);
      await shoot('sheet-accounts');
      await evaluate("(async () => { const ui = await import('./js/ui.js'); ui.closeSheet(); })()");

      for (const screen of ['categories', 'reports', 'settings']) {
        await evaluate(`(async () => {
          document.querySelector('#btn-menu').click();
          await new Promise(r => setTimeout(r, 80));
          document.querySelector('[data-nav="${screen}"]').click();
          await new Promise(r => setTimeout(r, 300));
        })()`);
        await shoot(`screen-${screen}`);
      }

      await evaluate(`(async () => {
        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 80));
        document.querySelector('[data-nav="dashboard"]').click();
        await new Promise(r => setTimeout(r, 200));
      })()`);

      return { __files: files, __dir: 'screens' };
    },
  },

  // The Content-Security-Policy must block every remote origin.
  offline: {
    colorScheme: 'light',
    async run({ evaluate }) {
      await new Promise((r) => setTimeout(r, 400));
      return await evaluate(`(async () => {
        const attempt = async (fn) => { try { await fn(); return 'ALLOWED'; } catch (e) { return 'BLOCKED'; } };
        return {
          fetchRemote: await attempt(() => fetch('https://example.com/x')),
          xhrRemote: await attempt(() => new Promise((res, rej) => {
            const x = new XMLHttpRequest(); x.open('GET', 'https://example.com/x'); x.onload = res; x.onerror = rej; x.send();
          })),
          wsRemote: await attempt(() => new Promise((res, rej) => { const w = new WebSocket('wss://example.com/'); w.onopen = res; w.onerror = rej; })),
          imgRemote: await attempt(() => new Promise((res, rej) => { const i = new Image(); i.onload = res; i.onerror = rej; i.src = 'https://example.com/x.png'; })),
        };
      })()`);
    },
  },

  // Shows the PIN lock screen (screenshot at the end).
  lock: {
    colorScheme: 'dark',
    async run({ evaluate, send, sleep }) {
      await evaluate(`(async () => { const pin = await import('./js/pin.js'); await pin.setPin('1234'); })()`);
      await send('Page.reload');
      await sleep(1500);
      await evaluate(`document.querySelector('.key[data-key="1"]').click(); document.querySelector('.key[data-key="2"]').click();`);
      await sleep(200);
      return {
        shown: await evaluate("!document.querySelector('#lock').hidden"),
        title: await evaluate("document.querySelector('#lock-title').innerText"),
        keySize: await evaluate("(() => { const r = document.querySelector('.key').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()"),
        keypadBottom: await evaluate("Math.round(window.innerHeight - document.querySelector('.keypad').getBoundingClientRect().bottom)"),
      };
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

  // Validation, Uncategorized quick-assign, PIN lock and theme switching.
  edge: {
    colorScheme: 'light',
    async run({ evaluate, send, sleep }) {
      const results = {};

      results.validation = await evaluate(`(async () => {
        const messages = [];
        document.querySelector('#btn-expense').click();
        await new Promise(r => setTimeout(r, 300));
        for (const value of ['', '0', '10.5', '-3']) {
          document.querySelector('#tx-amount').value = value;
          document.querySelector('#sheet form').requestSubmit();
          await new Promise(r => setTimeout(r, 150));
          messages.push(document.querySelector('#toast').innerText);
        }
        document.querySelector('#tx-amount').value = '250';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 400));
        return { messages, rows: document.querySelectorAll('.tx-row').length };
      })()`);

      results.uncategorized = await evaluate(`(async () => {
        const db = await import('./js/db.js');
        const [tx] = await db.getAll('transactions');
        await db.del('categories', tx.categoryId);
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await new Promise(r => setTimeout(r, 300));
        const row = document.querySelector('.tx-row');
        const before = row.querySelector('.tx-name').innerText;
        row.querySelector('[data-assign]').click();
        await new Promise(r => setTimeout(r, 200));
        document.querySelector('#assign-chips .chip').click();
        await new Promise(r => setTimeout(r, 300));
        const after = document.querySelector('.tx-row .tx-name').innerText;
        return { before, after };
      })()`);

      results.themeSwitch = await evaluate(`(async () => {
        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 100));
        document.querySelector('[data-nav="settings"]').click();
        await new Promise(r => setTimeout(r, 300));
        [...document.querySelectorAll('#theme-chips .chip')].find(c => c.dataset.theme === 'dark').click();
        const dark = document.documentElement.dataset.theme;
        [...document.querySelectorAll('#theme-chips .chip')].find(c => c.dataset.theme === 'system').click();
        const system = document.documentElement.dataset.theme;
        return { dark, system };
      })()`);

      // PIN: set it, reload, try a wrong PIN, then the right one.
      await evaluate(`(async () => {
        const pin = await import('./js/pin.js');
        await pin.setPin('1234');
        return true;
      })()`);
      await send('Page.reload');
      await sleep(1500);

      const press = (digits) => digits.split('').map((d) =>
        `document.querySelector('.key[data-key="${d}"]').click();`).join('');

      results.lockShown = await evaluate("!document.querySelector('#lock').hidden");
      await evaluate(press('0000'));
      await sleep(300);
      results.wrongPin = await evaluate("document.querySelector('#lock-error').innerText");
      await evaluate(press('1234'));
      await sleep(400);
      results.unlocked = await evaluate("document.querySelector('#lock').hidden");

      await evaluate(`(async () => { const pin = await import('./js/pin.js'); await pin.removePin(); })()`);
      await send('Page.reload');
      await sleep(1300);
      results.lockAfterRemove = await evaluate("!document.querySelector('#lock').hidden");

      return results;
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

        // full restore round-trip against the real IndexedDB
        const db = await import('./js/db.js');
        const snapshot = {
          app: 'cashbook', version: 1,
          data: {
            transactions: await db.getAll('transactions'),
            categories: await db.getAll('categories'),
            settings: (await db.getAll('settings')).filter(s => !s.key.startsWith('pin')),
          },
        };
        await db.add('transactions', { id: 'temp-1', type: 'expense', amount: 999, date: '2026-12-10', account: 'Bank', categoryId: 'none' });
        const beforeRestore = (await db.getAll('transactions')).length;
        const file = new File([JSON.stringify(snapshot)], 'backup.json', { type: 'application/json' });
        const restored = await backup.restoreBackupFile(file);
        const afterRestore = (await db.getAll('transactions')).length;
        document.dispatchEvent(new Event('cashbook:data-changed'));

        return { good, bad, has, afterRemove, validOk, invalidMsg, beforeRestore, afterRestore, restoredTx: restored.transactions };
      })()`);
    },
  },
};

module.exports = { scenarios };
