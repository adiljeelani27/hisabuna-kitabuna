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

  // The header name opens a two-option section menu; renaming lives in
  // Settings and the official app name stays independent.
  sections: {
    colorScheme: 'light',
    async run({ evaluate, send }) {
      const out = {};
      const files = [];

      // wait for boot to finish binding the header
      out.boot = await evaluate(`(async () => {
        for (let i = 0; i < 40; i++) {
          if (document.documentElement.dataset.ready === '1') return 'ready';
          await new Promise(r => setTimeout(r, 100));
        }
        return 'not-ready';
      })()`);

      out.menu = await evaluate(`(async () => {
        const title = document.querySelector('#header-title-text').innerText;
        document.querySelector('#header-title').click();
        await new Promise(r => setTimeout(r, 150));
        const menu = document.querySelector('#section-menu');
        if (!menu) throw new Error('section menu did not open');
        return {
          title,
          options: [...menu.querySelectorAll('.section-option')].map(o => ({
            name: o.querySelector('.section-option-name').innerText,
            kind: o.querySelector('.section-option-kind').innerText,
            active: o.classList.contains('active'),
          })),
          insideViewport: (() => {
            const r = menu.getBoundingClientRect();
            return r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight;
          })(),
        };
      })()`);

      const shot = await send('Page.captureScreenshot', { format: 'png' });
      files.push({ name: 'sections-menu.png', base64: shot.data });

      out.switch = await evaluate(`(async () => {
        document.querySelector('#section-menu [data-screen="debts"]').click();
        await new Promise(r => setTimeout(r, 300));
        return {
          debtsShown: !document.querySelector('#screen-debts').hidden,
          header: document.querySelector('#header-title-text').innerText,
          headerFont: getComputedStyle(document.querySelector('#header-title')).fontSize,
          headerClipped: (() => {
            const n = document.querySelector('#header-title-text');
            return n.scrollWidth > n.clientWidth + 1;
          })(),
          drawerLabel: document.querySelector('#drawer-debts').innerText,
        };
      })()`);

      out.back = await evaluate(`(async () => {
        document.querySelector('#header-title').click();
        await new Promise(r => setTimeout(r, 150));
        const menu = document.querySelector('#section-menu');
        if (!menu) throw new Error('section menu did not reopen');
        const optionCount = menu.querySelectorAll('.section-option').length;
        menu.querySelector('[data-screen="dashboard"]').click();
        await new Promise(r => setTimeout(r, 250));
        return {
          optionCount,
          dashboardShown: !document.querySelector('#screen-dashboard').hidden,
          header: document.querySelector('#header-title-text').innerText,
        };
      })()`);

      out.renamed = await evaluate(`(async () => {
        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 120));
        document.querySelector('[data-nav="settings"]').click();
        await new Promise(r => setTimeout(r, 250));
        const aboutBefore = [...document.querySelectorAll('#screen-settings .list-title')]
          .find(n => n.innerText.includes('1.0'))?.innerText;

        document.querySelector('#name-debts').click();
        await new Promise(r => setTimeout(r, 150));
        document.querySelector('#name-input').value = 'Udhaar Khata';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 350));

        document.querySelector('#name-cashbook').click();
        await new Promise(r => setTimeout(r, 150));
        document.querySelector('#name-input').value = 'Ghar Khata';
        document.querySelector('#sheet form').requestSubmit();
        await new Promise(r => setTimeout(r, 350));

        const aboutAfter = [...document.querySelectorAll('#screen-settings .list-title')]
          .find(n => n.innerText.includes('1.0'))?.innerText;
        const docTitle = document.title;
        const drawerBrand = document.querySelector('#drawer-brand').innerText;
        const drawerDebts = document.querySelector('#drawer-debts').innerText;

        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 120));
        document.querySelector('[data-nav="debts"]').click();
        await new Promise(r => setTimeout(r, 300));
        const debtsHeader = document.querySelector('#header-title-text').innerText;

        // restore the defaults so later scenarios start clean
        const db = await import('./js/db.js');
        await db.setSetting('appName', 'Cashbook');
        await db.setSetting('debtsName', 'Liabilities & Receivables');
        return { aboutBefore, aboutAfter, docTitle, drawerBrand, drawerDebts, debtsHeader };
      })()`);

      return { ...out, __files: files, __dir: 'screens' };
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
        danger: document.querySelector('.balance-block').classList.contains('danger'),
        numberColor: getComputedStyle(document.querySelector('.balance-layer.cream .balance-number')).color,
      }))()`);

      // tapping the empty backdrop above a sheet closes it
      results.backdropCloses = await evaluate(`(async () => {
        document.querySelector('#btn-expense').click();
        await new Promise(r => setTimeout(r, 300));
        const backdrop = document.querySelector('#sheet-backdrop');
        const opened = !backdrop.hidden;
        backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await new Promise(r => setTimeout(r, 150));
        return { opened, closed: backdrop.hidden };
      })()`);

      // a confirm sheet tapped away resolves as cancelled
      results.backdropConfirm = await evaluate(`(async () => {
        const ui = await import('./js/ui.js');
        const answer = ui.confirmSheet({ title: 'Test', message: 'Tap outside to close' });
        await new Promise(r => setTimeout(r, 150));
        document.querySelector('#sheet-backdrop').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return { answer: await answer, closed: document.querySelector('#sheet-backdrop').hidden };
      })()`);

      // tapping the big balance digits opens the read-only accounts sheet
      results.accountsTap = await evaluate(`(async () => {
        document.querySelector('.balance-hit').click();
        await new Promise(r => setTimeout(r, 300));
        const title = document.querySelector('#sheet .sheet-title')?.innerText;
        const rows = [...document.querySelectorAll('#sheet #acc-list .list-row')].map((r) => r.dataset.name);
        const total = document.querySelector('#sheet #acc-total')?.innerText;
        const editButtons = document.querySelectorAll('#sheet #acc-list [data-act]').length;
        const addField = Boolean(document.querySelector('#sheet #acc-name, #sheet #acc-add'));
        const fabGone = !document.querySelector('.fab');
        const left = [...document.querySelectorAll('#sheet #acc-list .list-row')].map((r) => ({
          name: r.dataset.name,
          pill: r.querySelector('.acc-left-pill')?.innerText.trim() || '',
          pillClass: r.querySelector('.acc-left-pill')?.className || '',
          meta: r.querySelector('.acc-left-meta')?.innerText.trim() || '',
        }));
        const ui = await import('./js/ui.js');
        ui.closeSheet();
        return { title, rows, total, editButtons, addField, fabGone, left };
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
          danger: document.querySelector('.balance-block').classList.contains('danger'),
        };
      })()`);

      // search and filter sheet (still reachable from the drawer)
      results.search = await evaluate(`(async () => {
        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 120));
        document.querySelector('[data-nav="search"]').click();
        await new Promise(r => setTimeout(r, 250));
        const count = document.querySelector('#result-count').innerText;
        document.querySelector('#q').value = 'groceries';
        document.querySelector('#q').dispatchEvent(new Event('input', { bubbles: true }));
        const filtered = document.querySelector('#result-count').innerText;
        const ui = await import('./js/ui.js');
        ui.closeSheet();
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
        const run = async (buttonId) => {
          document.querySelector(buttonId).click();
          for (let i = 0; i < 40 && !document.querySelector('#sheet #export-from'); i++) await new Promise(r => setTimeout(r, 100));
          document.querySelector('#sheet form').requestSubmit();
          for (let i = 0; i < 60 && !document.querySelector('#sheet [data-act="save"]'); i++) await new Promise(r => setTimeout(r, 100));
          document.querySelector('#sheet [data-act="save"]').click();
          for (let i = 0; i < 40 && !saved.length; i++) await new Promise(r => setTimeout(r, 100));
        };
        await run('#export-pdf');
        await new Promise(r => setTimeout(r, 250));
        const pdfToast = document.querySelector('#toast').innerText;
        const pdfCount = saved.length;
        await run('#export-xlsx');
        for (let i = 0; i < 40 && saved.length < pdfCount + 1; i++) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 250));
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

      // README screenshot: the main ledger shows its short default name.
      results.headerName = await evaluate(
        `document.querySelector('#header-title-text')?.innerText.trim()`);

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
  // the rest from Sidebar -> Accounts, and transactions follow a rename. The
  // balance-card sheet stays read-only but shows the same balances.
  accounts: {
    colorScheme: 'light',
    async run({ evaluate }) {
      return await evaluate(`(async () => {
        const out = {};
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const openManage = async () => {
          document.querySelector('#btn-menu').click();
          await wait(150);
          document.querySelector('[data-accounts]').click();
          await wait(300);
        };
        const rows = () => [...document.querySelectorAll('#acc-list .list-row')].map(r => r.dataset.name);
        const ui = await import('./js/ui.js');

        document.querySelector('#btn-expense').click();
        await wait(300);
        out.defaultAccount = document.querySelector('#acc-chips .chip.active').innerText.trim();
        document.querySelector('#tx-amount').value = '700';
        document.querySelector('#sheet form').requestSubmit();
        await wait(450);

        await openManage();
        out.initialRows = rows();
        out.cashTag = document.querySelector('#acc-list .tag')?.innerText.trim();
        out.manageAdd = Boolean(document.querySelector('#acc-add'));
        out.cashNoIncome = (() => {
          const row = document.querySelector('#acc-list .list-row[data-name="Cash"]');
          return {
            pills: row.querySelectorAll('.acc-left-pill').length,
            meta: row.querySelector('.acc-left-meta')?.innerText.trim() || '',
          };
        })();

        document.querySelector('#acc-name').value = 'HBL';
        document.querySelector('#acc-add').click();
        await wait(350);
        out.afterAdd = rows();
        ui.closeSheet();

        document.querySelector('#btn-income').click();
        await wait(300);
        out.formAccounts = [...document.querySelectorAll('#acc-chips .chip')].map(c => c.innerText.trim());
        [...document.querySelectorAll('#acc-chips .chip')].find(c => c.innerText.trim() === 'HBL').click();
        document.querySelector('#tx-amount').value = '2000';
        document.querySelector('#sheet form').requestSubmit();
        await wait(450);

        // The balance card opens a read-only copy of the same ledger.
        document.querySelector('.balance-hit').click();
        await wait(300);
        out.readOnly = {
          rows: rows(),
          balances: [...document.querySelectorAll('#acc-list .list-row')].map(r => ({
            name: r.dataset.name,
            amount: r.querySelector('.list-amount').innerText.trim(),
          })),
          left: [...document.querySelectorAll('#acc-list .list-row')].map(r => ({
            name: r.dataset.name,
            pill: r.querySelector('.acc-left-pill')?.innerText.trim() || '',
            pillClass: r.querySelector('.acc-left-pill')?.className || '',
            meta: r.querySelector('.acc-left-meta')?.innerText.trim() || '',
          })),
          total: document.querySelector('#acc-total').innerText.trim(),
          actions: document.querySelectorAll('#acc-list [data-act]').length,
          add: Boolean(document.querySelector('#acc-add, #acc-name')),
        };
        ui.closeSheet();

        await openManage();
        out.manageActions = document.querySelectorAll('#acc-list [data-act]').length;
        document.querySelector('#acc-list .list-row[data-name="HBL"] [data-act="rename"]').click();
        await wait(300);
        document.querySelector('#input-sheet-value').value = 'Meezan';
        document.querySelector('#sheet form').requestSubmit();
        await wait(700);
        out.afterRename = rows();
        out.meezanBalance = document.querySelector('#acc-list .list-row[data-name="Meezan"] .list-amount')?.innerText.trim();
        ui.closeSheet();
        out.oldNameLeft = [...document.querySelectorAll('.tx-sub')].some(n => n.innerText.includes('HBL'));

        document.querySelector('#btn-menu').click();
        await wait(150);
        document.querySelector('[data-accounts]').click();
        await wait(300);
        out.drawerOpened = document.querySelector('#sheet .sheet-title')?.innerText;
        ui.closeSheet();
        return out;
      })()`);
    },
  },

  // Derived per-account Left in the Accounts sheet: date/createdAt order,
  // overdrawn red pill, lime left pill, no-income-yet state, and unchanged
  // all-time balances. Leaves the sheet open for the screenshot.
  left: {
    colorScheme: 'light',
    async run({ evaluate }) {
      return await evaluate(`(async () => {
        const db = await import('./js/db.js');
        await db.setSetting('accounts', ['Cash', 'Bank', 'Wallet']);
        const tx = (type, amount, account, date, createdAt) => ({
          id: crypto.randomUUID(), type, amount, account, date, createdAt, note: '',
          categoryId: type === 'income' ? 'income-cat' : 'expense-cat',
        });
        const rows = [
          tx('expense', 14000, 'Cash', '2026-12-02', 2),
          tx('income', 12000, 'Cash', '2026-12-01', 1),
          tx('income', 5000, 'Bank', '2026-12-01', 1),
          tx('expense', 1500, 'Bank', '2026-12-01', 2),
          tx('expense', 300, 'Wallet', '2026-12-03', 1),
        ];
        for (const row of rows) await db.add('transactions', row);
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await new Promise(r => setTimeout(r, 500));
        document.querySelector('.balance-hit').click();
        await new Promise(r => setTimeout(r, 300));
        return [...document.querySelectorAll('#sheet #acc-list .list-row')].map((r) => {
          const pill = r.querySelector('.acc-left-pill');
          return {
            name: r.dataset.name,
            balance: r.querySelector('.list-amount').innerText.trim(),
            pill: pill?.innerText.trim() || '',
            pillClass: pill?.className || '',
            pillBg: pill ? getComputedStyle(pill).backgroundColor : '',
            meta: r.querySelector('.acc-left-meta')?.innerText.trim() || '',
          };
        });
      })()`);
    },
  },

  // Generates the real PDF and Excel files for a chosen date range, checks the
  // date sheet, Save to Files and Share (native stubs + browser fallback), and
  // returns the files as base64 so the runner can save them under tests/out/.
  exports: {
    colorScheme: 'light',
    async run({ evaluate }) {
      return await evaluate(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const pad = (n) => String(n).padStart(2, '0');
        const fmt = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
        const dayOffset = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return fmt(d); };
        const inRange = { from: dayOffset(-6), to: dayOffset(-1) };
        const rangeName = 'Cashbook-report-' + inRange.from + '_' + inRange.to;

        // Transactions on three different days so a range export can be checked.
        for (const [kind, amount, cat, date] of [
          ['income', 12000, 'Salary', dayOffset(-10)],
          ['expense', 11500, 'Groceries', dayOffset(-5)],
          ['expense', 3500, 'Food & Dining', dayOffset(0)],
        ]) {
          document.querySelector('#btn-' + kind).click();
          await wait(300);
          document.querySelector('#tx-amount').value = String(amount);
          [...document.querySelectorAll('#cat-chips .chip')].find(c => c.textContent === cat).click();
          const dateInput = document.querySelector('#tx-date');
          dateInput.value = date;
          dateInput.dispatchEvent(new Event('change', { bubbles: true }));
          document.querySelector('#sheet form').requestSubmit();
          await wait(400);
        }

        // custom Cashbook name (set in Settings) must appear in the PDF header
        document.querySelector('#btn-menu').click();
        await wait(120);
        document.querySelector('[data-nav="settings"]').click();
        await wait(250);
        const aboutName = [...document.querySelectorAll('#screen-settings .list-title')]
          .find(n => n.innerText.includes('1.0'))?.innerText;
        document.querySelector('#name-cashbook').click();
        await wait(200);
        document.querySelector('#name-input').value = 'HISAB TEST';
        document.querySelector('#sheet form').requestSubmit();
        await wait(400);
        const headerName = document.querySelector('#header-title-text').innerText;

        document.querySelector('#btn-menu').click();
        await wait(100);
        document.querySelector('[data-nav="reports"]').click();
        await wait(300);

        const saved = [];
        const orig = URL.createObjectURL;
        URL.createObjectURL = (blob) => { saved.push(blob); return orig(blob); };
        const waitForButton = async (act, tries = 80) => {
          for (let i = 0; i < tries && !document.querySelector('#sheet [data-act="' + act + '"]'); i++) await wait(100);
        };

        // --- date sheet: system date inputs, defaults, validation ---
        document.querySelector('#export-pdf').click();
        await wait(150);
        const sheetTitle = document.querySelector('#sheet .sheet-title')?.innerText;
        const fromInput = document.querySelector('#export-from');
        const toInput = document.querySelector('#export-to');
        const inputTypes = [fromInput?.type, toInput?.type];
        const defaultsAll = { from: fromInput?.value, to: toInput?.value };

        document.querySelector('#sheet [data-act="cancel"]').click();
        await wait(120);
        document.querySelector('.tab[data-period="month"]').click();
        await wait(120);
        document.querySelector('#export-pdf').click();
        await wait(150);
        const defaultsMonth = {
          from: document.querySelector('#export-from').value,
          to: document.querySelector('#export-to').value,
        };

        const form = document.querySelector('#sheet form');
        document.querySelector('#export-from').value = '';
        form.requestSubmit();
        await wait(80);
        const emptyError = document.querySelector('#export-error')?.innerText;
        const stayedOpen = !document.querySelector('#sheet-backdrop').hidden;
        document.querySelector('#export-from').value = inRange.to;
        document.querySelector('#export-to').value = inRange.from;
        form.requestSubmit();
        await wait(80);
        const orderError = document.querySelector('#export-error')?.innerText;

        // valid range -> PDF generated; the result sheet offers Share and Save
        const savedBeforeResult = saved.length;
        document.querySelector('#export-from').value = inRange.from;
        document.querySelector('#export-to').value = inRange.to;
        form.requestSubmit();
        await waitForButton('save');
        const savedBeforeAction = saved.length;
        const pdfResultTitle = document.querySelector('#sheet .sheet-title')?.innerText;
        const pdfResultActions = [...document.querySelectorAll('#sheet [data-act]')].map(b => ({
          act: b.dataset.act, text: b.innerText,
        }));
        const pdfResultFile = document.querySelector('#sheet p')?.innerText;

        // browser Share fallback: no Web Share API -> clear message
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true, writable: true });
        document.querySelector('#sheet [data-act="share"]').click();
        await wait(250);
        const shareFallbackToast = document.querySelector('#toast').innerText;
        delete navigator.share;

        // browser Save to Files fallback: normal download
        document.querySelector('#export-pdf').click();
        await wait(150);
        document.querySelector('#export-from').value = inRange.from;
        document.querySelector('#export-to').value = inRange.to;
        document.querySelector('#sheet form').requestSubmit();
        await waitForButton('save');
        document.querySelector('#sheet [data-act="save"]').click();
        await wait(250);
        const browserSaveToast = document.querySelector('#toast').innerText;
        const pdfBlob = saved[saved.length - 1];
        const pdfText = await pdfBlob.text();
        const { formatDateFull, formatDateRange } = await import('./js/format.js');

        // --- native flow with fake Capacitor plugins ---
        const calls = { folder: [], downloads: [], cache: [], share: [] };
        const previous = window.Capacitor;
        window.Capacitor = {
          isNativePlatform: () => true,
          Plugins: {
            FileSaver: {
              saveToDownloads: async (args) => {
                calls.downloads.push(args);
                return { uri: 'content://downloads/' + args.fileName, fileName: args.fileName };
              },
              saveToFolder: async (args) => {
                calls.folder.push(args);
                return {
                  uri: 'content://documents/' + args.folder + '/' + args.fileName,
                  fileName: args.fileName,
                  folder: args.folder,
                };
              },
            },
            Filesystem: {
              writeFile: async (args) => {
                calls.cache.push(args);
                return { uri: 'file:///cache/' + args.path };
              },
            },
            Share: {
              share: async (args) => { calls.share.push(args); },
            },
          },
        };

        // PDF -> Save to Files -> Documents/Hisabuna Kitabuna
        document.querySelector('#export-pdf').click();
        await wait(150);
        document.querySelector('#export-from').value = inRange.from;
        document.querySelector('#export-to').value = inRange.to;
        document.querySelector('#sheet form').requestSubmit();
        await waitForButton('save');
        document.querySelector('#sheet [data-act="save"]').click();
        await wait(300);
        const nativeSaveToast = document.querySelector('#toast').innerText;

        // Excel -> Share -> cache write + Android share sheet
        document.querySelector('#export-xlsx').click();
        await wait(150);
        document.querySelector('#export-from').value = inRange.from;
        document.querySelector('#export-to').value = inRange.to;
        document.querySelector('#sheet form').requestSubmit();
        await waitForButton('share');
        const xlsxResultTitle = document.querySelector('#sheet .sheet-title')?.innerText;
        document.querySelector('#sheet [data-act="share"]').click();
        await wait(300);

        const b64ToBytes = (b64) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
        const ExcelJS = window.ExcelJS;
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(b64ToBytes(calls.cache[0].data).buffer);
        const wsTx = wb.getWorksheet('Transactions');
        const txDates = [];
        for (let r = 5; r <= 12; r++) {
          const v = wsTx.getCell('A' + r).value;
          if (typeof v === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(v)) txDates.push(v);
        }

        if (previous) window.Capacitor = previous; else delete window.Capacitor;

        // reset the name to the default
        const db = await import('./js/db.js');
        await db.setSetting('appName', 'Cashbook');
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(400);

        // leave the result sheet open for the scenario screenshot
        document.querySelector('#export-pdf').click();
        await wait(150);
        document.querySelector('#export-from').value = inRange.from;
        document.querySelector('#export-to').value = inRange.to;
        document.querySelector('#sheet form').requestSubmit();
        await waitForButton('save');
        await wait(2400);

        URL.createObjectURL = orig;
        return {
          __files: [
            { name: 'report.pdf', base64: calls.folder[0].base64 },
            { name: 'report.xlsx', base64: calls.cache[0].data },
          ],
          headerName,
          aboutName,
          sheetTitle,
          inputTypes,
          defaultsAll,
          defaultsMonth,
          expectedDefaultsAll: { from: dayOffset(-10), to: dayOffset(0) },
          expectedDefaultsMonth: { from: dayOffset(0).slice(0, 8) + '01', to: dayOffset(0) },
          emptyError,
          stayedOpen,
          orderError,
          savedBeforeResult,
          savedBeforeAction,
          pdfResultTitle,
          pdfResultActions,
          pdfResultFile,
          shareFallbackToast,
          browserSaveToast,
          pdfNameInHeader: pdfText.includes('HISAB TEST'),
          pdfFromLabel: pdfText.includes(formatDateFull(inRange.from).toUpperCase()),
          pdfToLabel: pdfText.includes(formatDateFull(inRange.to).toUpperCase()),
          pdfHasGroceries: pdfText.includes('Groceries'),
          pdfHasOnlyRange: !pdfText.includes('Food & Dining') && !pdfText.includes('Salary') &&
            !pdfText.includes('3,500') && !pdfText.includes('12,000'),
          pdfAccounts: pdfText.includes('ACCOUNTS') && !pdfText.includes('ALL-TIME'),
          nativeSave: {
            fileName: calls.folder[0]?.fileName,
            folder: calls.folder[0]?.folder,
            mimeType: calls.folder[0]?.mimeType,
            pdfMagic: atob(calls.folder[0]?.base64 || '').startsWith('%PDF-'),
            toast: nativeSaveToast,
            downloadsTouched: calls.downloads.length,
          },
          xlsxResultTitle,
          xlsx: {
            dates: txDates,
            expectedDates: [dayOffset(-5)],
            sub: wsTx.getCell('A2').value,
            expectedSub: 'Transactions · ' + formatDateRange(inRange.from, inRange.to) + ' · PKR',
            accountsTitle: wb.getWorksheet('Accounts').getCell('A1').value,
            totalIn: wsTx.getCell('F5').value,
            totalOut: wsTx.getCell('G5').value,
          },
          nativeShare: {
            cacheDir: calls.cache[0]?.directory,
            cachePath: calls.cache[0]?.path,
            zipMagic: atob(calls.cache[0]?.data || '').startsWith('PK'),
            title: calls.share[0]?.title,
            url: calls.share[0]?.url,
            expectedName: rangeName + '.xlsx',
          },
          nativePdfName: rangeName + '.pdf',
        };
      })()`);
    },
  },

  // Liabilities & receivables: separate dashboard, partial/full settlements,
  // account movement only on payment, statuses, filters, restart persistence.
  debts: {
    colorScheme: 'light',
    async run({ evaluate, send }) {
      const files = [];
      const shoot = async (name) => {
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        files.push({ name: `${name}.png`, base64: shot.data });
      };

      const nav = await evaluate(`(async () => {
        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 120));
        const links = [...document.querySelectorAll('.drawer-link')].map(b => b.innerText.trim());
        document.querySelector('[data-nav="debts"]').click();
        await new Promise(r => setTimeout(r, 350));

        // A shorter custom L&R name must take the largest one-line size up to
        // the cashbook cap, not a fixed 22px.
        const db = await import('./js/db.js');
        await db.setSetting('debtsName', '(Pay & Recive)ables');
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await new Promise(r => setTimeout(r, 400));
        const ht = document.querySelector('#header-title');
        const hs = document.querySelector('#header-title-text');
        const headerFit = {
          size: parseFloat(getComputedStyle(ht).fontSize),
          wrap: ht.classList.contains('header-title-wrap'),
          clipped: hs.scrollWidth > hs.clientWidth,
        };
        await db.setSetting('debtsName', 'Liabilities & Receivables');
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await new Promise(r => setTimeout(r, 350));

        return {
          links,
          title: document.querySelector('#screen-debts .balance-head .caps')?.innerText,
          titleRight: document.querySelectorAll('#screen-debts .balance-head .caps')[1]?.innerText,
          header: (() => {
            const t = document.querySelector('#header-title');
            const s = document.querySelector('#header-title-text');
            const size = parseFloat(getComputedStyle(t).fontSize);
            return {
              text: s.textContent,
              size,
              wrap: t.classList.contains('header-title-wrap'),
              lines: Math.round(s.getBoundingClientRect().height / (size * 1.05)),
              clipped: s.scrollWidth > s.clientWidth,
            };
          })(),
          headerFit,
          dashboardHidden: document.querySelector('#screen-dashboard').hidden,
          actionBarGone: document.querySelector('#action-bar').hidden,
          filterTops: [...document.querySelectorAll('.debt-filter .chip')]
            .map((c) => Math.round(c.getBoundingClientRect().top)),
          searchCollapsed: !document.querySelector('#debt-search'),
        };
      })()`);
      await shoot('screen-debts-empty');

      const created = await evaluate(`(async () => {
        const out = {};
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const db = await import('./js/db.js');
        const calc = await import('./js/calc.js');
        const ui = await import('./js/ui.js');
        const pads = (n) => String(n).padStart(2, '0');
        const day = (d) => d.getFullYear() + '-' + pads(d.getMonth() + 1) + '-' + pads(d.getDate());
        const now = new Date();
        const today = day(now);
        const yest = new Date(now); yest.setDate(yest.getDate() - 1);
        const yesterday = day(yest);

        const addDebt = async (kind, name, amount, due, note) => {
          document.querySelector(kind === 'receivable' ? '#debt-add-receivable' : '#debt-add-payable').click();
          await wait(280);
          document.querySelector('#debt-person').value = name;
          document.querySelector('#debt-amount').value = String(amount);
          document.querySelector('#debt-due').value = due;
          document.querySelector('#debt-note').value = note;
          document.querySelector('#sheet form').requestSubmit();
          await wait(550);
        };
        const detail = () => ({
          title: document.querySelector('#sheet .sheet-title')?.innerText,
          status: document.querySelector('#sheet .debt-detail-head .status')?.innerText.trim(),
          values: [...document.querySelectorAll('#sheet .debt-stats .value')].map(n => n.innerText.trim()),
          history: [...document.querySelectorAll('#sheet .settle-row')].length,
          due: document.querySelector('#sheet .debt-due')?.innerText.trim(),
          settleButton: Boolean(document.querySelector('#sheet #debt-settle')),
        });
        const close = () => ui.closeSheet();
        const pay = async (amount) => {
          document.querySelector('#debt-settle').click();
          await wait(300);
          document.querySelector('#settle-amount').value = String(amount);
          document.querySelector('#sheet form').requestSubmit();
          await wait(700);
        };

        out.summary0 = [...document.querySelectorAll('.debt-card .amount')].map(n => n.innerText.trim());

        // 1. payable: creating it must NOT touch accounts or transactions
        await addDebt('payable', 'Person A', 5000, today, 'Furniture');
        out.payableDetail0 = detail();
        out.txAfterCreate = (await db.getAll('transactions')).length;
        out.cashAfterCreate = calc.byAccount(await db.getAll('transactions'), ['Cash']).Cash;
        close();

        // 2. receivable, already overdue
        [...document.querySelectorAll('[data-kind="receivable"]')][0].click();
        await wait(250);
        await addDebt('receivable', 'Person B', 3000, yesterday, 'Bike repair');
        out.receivableDetail0 = detail();
        close();

        out.summaryAfterBoth = [...document.querySelectorAll('.debt-card .amount')].map(n => n.innerText.trim());
        out.payableRows = [...document.querySelectorAll('.debt-row')].map(r => r.innerText.replace(/\\s+/g, ' ').trim());

        // 3. overdue filter on the receivable side shows Person B
        [...document.querySelectorAll('[data-filter="overdue"]')][0].click();
        await wait(250);
        out.overdueFilter = [...document.querySelectorAll('.debt-row .debt-name')].map(n => n.innerText.trim());
        [...document.querySelectorAll('[data-filter="all"]')][0].click();
        await wait(200);

        // 4. partial payment of the payable from Cash
        [...document.querySelectorAll('[data-kind="payable"]')][0].click();
        await wait(250);
        document.querySelector('.debt-row').click();
        await wait(300);
        await pay(2000);
        out.afterPartial = detail();

        let txs = await db.getAll('transactions');
        out.txAfterPartial = txs.length;
        out.partialTx = txs[0] && {
          type: txs[0].type, amount: txs[0].amount, account: txs[0].account,
          linked: Boolean(txs[0].debtId && txs[0].settlementId),
          note: txs[0].note,
        };
        const cats = await db.listCategories();
        out.debtCategory = cats.find(c => c.id === txs[0].categoryId)?.name;
        out.cashAfterPartial = calc.byAccount(txs, ['Cash']).Cash;
        close();

        // 5. finish the payable
        document.querySelector('.debt-row').click();
        await wait(300);
        await pay(3000);
        out.afterFull = detail();
        txs = await db.getAll('transactions');
        out.txAfterFull = txs.length;
        out.payableSummary = document.querySelector('.debt-card.payable .amount').innerText.trim();
        close();

        // 6. overpaying / double-posting is refused
        const store = await import('./js/debt-store.js');
        const debts = await store.listDebts();
        const ahmed = debts.find(d => d.person === 'Person A');
        try {
          await store.recordSettlement(ahmed.id, { amount: 100, account: 'Cash', date: today, note: '' });
          out.duplicate = 'ALLOWED';
        } catch (e) {
          out.duplicate = e.message;
        }
        out.txAfterDuplicate = (await db.getAll('transactions')).length;

        // 7. partial collection on the receivable
        [...document.querySelectorAll('[data-kind="receivable"]')][0].click();
        await wait(250);
        document.querySelector('.debt-row').click();
        await wait(300);
        await pay(1000);
        out.receivablePartial = detail();
        txs = await db.getAll('transactions');
        out.receivableTx = txs.filter(t => t.type === 'income').map(t => ({
          amount: t.amount, account: t.account,
          category: cats.find(c => c.id === t.categoryId)?.name,
        }));
        close();

        // 8. search by name (the bar is collapsed behind the icon)
        document.querySelector('#debt-search-toggle').click();
        await wait(200);
        const search = document.querySelector('#debt-search');
        search.value = 'person b';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(300);
        out.searchRows = [...document.querySelectorAll('.debt-row .debt-name')].map(n => n.innerText.trim());
        out.zeroSearch = (() => {
          const s = document.querySelector('#debt-search');
          s.value = 'zzz';
          s.dispatchEvent(new Event('input', { bubbles: true }));
          return document.querySelectorAll('.debt-row').length;
        })();
        await wait(200);

        // 9. undo one payment, then put it back: balance follows each move
        const found = document.querySelector('#debt-search');
        found.value = '';
        found.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(300);
        [...document.querySelectorAll('[data-kind="payable"]')][0].click();
        await wait(250);
        document.querySelector('.debt-row').click();
        await wait(300);
        document.querySelectorAll('#sheet [data-del-settle]')[1].click();
        await wait(300);
        document.querySelector('#sheet [data-act="ok"]').click();
        await wait(700);
        out.afterUndo = detail();
        txs = await db.getAll('transactions');
        out.cashAfterUndo = calc.byAccount(txs, ['Cash']).Cash;
        close();

        // 10. delete the receivable (and its linked collection)
        [...document.querySelectorAll('[data-kind="receivable"]')][0].click();
        await wait(250);
        document.querySelector('.debt-row').click();
        await wait(300);
        document.querySelector('#debt-delete').click();
        await wait(300);
        out.deleteMessage = document.querySelector('#sheet .muted')?.innerText;
        document.querySelector('#sheet [data-act="ok"]').click();
        await wait(700);
        out.recordsAfterDelete = (await store.listDebts()).length;
        out.txAfterDelete = (await db.getAll('transactions')).length;

        // 11. the main dashboard never shows debts
        document.querySelector('#btn-menu').click();
        await wait(120);
        document.querySelector('#drawer-cashbook').click();
        await wait(350);
        out.dashboard = {
          hasCards: Boolean(document.querySelector('#screen-dashboard .debt-card')),
          text: document.querySelector('#screen-dashboard').innerText.replace(/\\s+/g, ' ').slice(0, 160),
          balance: document.querySelector('.balance-layer.cream .balance-number')?.innerText.replace(/\\s+/g, ' ').trim(),
        };

        // 12. reminder defaults + plan exist even in the browser
        const reminders = await import('./js/reminders.js');
        const debtsNow = await store.listDebts();
        out.reminderSupported = reminders.remindersSupported();
        out.reminderSettings = await reminders.getReminderSettings();
        out.planForAhmed = (await import('./js/debts.js')).reminderPlan(
          debtsNow.find(d => d.person === 'Person A') || { dueDate: today, amount: 1, payments: [] }, '09:00').length;

        // Back to the ledger (payables side) for the screenshot, toast faded.
        document.querySelector('#btn-menu').click();
        await wait(150);
        document.querySelector('[data-nav="debts"]').click();
        await wait(350);
        [...document.querySelectorAll('[data-kind="payable"]')][0].click();
        await wait(1800);
        return out;
      })()`);
      await shoot('screen-debts-payable');

      // 13. restart: reload and check everything is still there
      await send('Page.reload');
      await new Promise((r) => setTimeout(r, 1600));
      const restarted = await evaluate(`(async () => {
        const db = await import('./js/db.js');
        const store = await import('./js/debt-store.js');
        const debts = await store.listDebts();
        const ahmed = debts.find(d => d.person === 'Person A');
        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 120));
        document.querySelector('[data-nav="debts"]').click();
        await new Promise(r => setTimeout(r, 350));
        const row = [...document.querySelectorAll('.debt-row')].find(r => r.innerText.includes('Person A'));
        row?.click();
        await new Promise(r => setTimeout(r, 350));
        return {
          records: debts.length,
          paid: ahmed?.payments?.length,
          remaining: (await import('./js/debts.js')).debtInfo(ahmed || {}).remaining,
          rowStatus: document.querySelector('#sheet .debt-detail-head .status')?.innerText.trim(),
          history: document.querySelectorAll('#sheet .settle-row').length,
          dashboardTx: (await db.getAll('transactions')).length,
        };
      })()`);
      await shoot('sheet-debt-detail');

      await evaluate(`(async () => {
        const ui = await import('./js/ui.js');
        ui.closeSheet();
        document.querySelector('.debt-row')?.click();
        await new Promise(r => setTimeout(r, 250));
        document.querySelector('#debt-settle')?.click();
        await new Promise(r => setTimeout(r, 300));
      })()`);
      await shoot('sheet-debt-settle');
      await evaluate(`(async () => { const ui = await import('./js/ui.js'); ui.closeSheet(); })()`);

      return { nav, created, restarted, __files: files, __dir: 'screens' };
    },
  },

  // Due-day chips and the combined All list: three days or less turns the chip
  // red, further out stays outlined, no due date keeps the plain text. The All
  // tab mixes both sides, while the side tabs still show one ledger.
  duechips: {
    colorScheme: 'light',
    async run({ evaluate, send, sleep }) {
      const out = await evaluate(`(async () => {
        const store = await import('./js/debt-store.js');
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const pads = (n) => String(n).padStart(2, '0');
        const day = (d) => d.getFullYear() + '-' + pads(d.getMonth() + 1) + '-' + pads(d.getDate());
        const now = new Date();
        const inDays = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return day(d); };
        const add = (kind, person, amount, due) => store.createDebt({
          kind, person, amount, date: day(now), dueDate: due, note: '', reminder: false,
        });

        await add('payable', 'Person F', 700, inDays(2));
        await add('payable', 'Person G', 1000, inDays(3));
        await add('payable', 'Person H', 5000, inDays(9));
        await add('payable', 'Person I', 1600, '');
        await add('payable', 'Person J', 2000, '');
        await add('payable', 'Person K', 4000, '');
        await add('receivable', 'Person C', 2500, inDays(1));
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(400);

        document.querySelector('#btn-menu').click();
        await wait(120);
        document.querySelector('[data-nav="debts"]').click();
        await wait(400);

        const cardOf = (kind) => {
          const c = document.querySelector('.debt-card.' + kind);
          return {
            bg: getComputedStyle(c).backgroundColor,
            color: getComputedStyle(c).color,
            height: Math.round(c.getBoundingClientRect().height),
            amount: c.querySelector('.amount').innerText.replace(/\\s+/g, ' ').trim(),
            sub: c.querySelector('.sub').innerText.trim(),
          };
        };
        const rowsNow = () => [...document.querySelectorAll('.debt-row')].map((r) => {
          const chip = r.querySelector('.due-chip');
          const status = r.querySelector('.status');
          const amount = r.querySelector('.debt-amount');
          return {
            name: r.querySelector('.debt-name').innerText.replace(/\\s+/g, ' ').trim(),
            status: status ? status.innerText.trim() : null,
            chip: chip ? chip.innerText.trim() : null,
            soon: chip ? chip.classList.contains('soon') : false,
            chipBg: chip ? getComputedStyle(chip).backgroundColor : null,
            amount: amount.innerText.trim(),
            amountColor: getComputedStyle(amount).color,
            lines: Math.round(r.getBoundingClientRect().height),
          };
        });
        const tabs = () => [...document.querySelectorAll('.debt-tabs .tab')].map(t => t.innerText.trim());

        const result = {
          cards: { payable: cardOf('payable'), receivable: cardOf('receivable') },
          addButtons: {
            payable: Boolean(document.querySelector('#debt-add-payable')),
            receivable: Boolean(document.querySelector('#debt-add-receivable')),
          },
          tabs: tabs(),
          allRows: rowsNow(),
          // Long-press must not select text or open the Android copy bubble.
          selection: {
            body: getComputedStyle(document.body).userSelect,
            card: getComputedStyle(document.querySelector('.debt-card .amount')).userSelect,
            row: getComputedStyle(document.querySelector('.debt-row')).userSelect,
          },
        };

        document.querySelector('[data-kind="payable"]').click();
        await wait(250);
        result.payableTab = { tabs: tabs(), count: document.querySelectorAll('.debt-row').length };

        document.querySelector('[data-kind="receivable"]').click();
        await wait(250);
        result.receivableTab = {
          tabs: tabs(),
          names: [...document.querySelectorAll('.debt-row .debt-name')]
            .map(n => n.innerText.replace(/\\s+/g, ' ').trim()),
        };

        document.querySelector('[data-kind="all"]').click();
        await wait(250);
        return result;
      })()`);

      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await sleep(200);

      const filters = await evaluate(`(async () => {
        const store = await import('./js/debt-store.js');
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const pads = (n) => String(n).padStart(2, '0');
        const d = new Date();
        const today = d.getFullYear() + '-' + pads(d.getMonth() + 1) + '-' + pads(d.getDate());
        const anas = (await store.listDebts()).find(r => r.person === 'Person F');
        await store.recordSettlement(anas.id, { amount: anas.amount, account: 'Cash', date: today });
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(350);
        const count = () => document.querySelectorAll('.debt-row').length;
        const tabs = () => [...document.querySelectorAll('.debt-tabs .tab')].map(t => t.innerText.trim());
        const all = count();
        const tabsAfter = tabs();
        const settledLabel = [...document.querySelectorAll('.debt-row')]
          .find(r => r.innerText.includes('Person F'))?.querySelector('.status').innerText.trim();
        document.querySelector('[data-filter="settled"]').click();
        await wait(250);
        const completed = [...document.querySelectorAll('.debt-row .debt-name')]
          .map(n => n.innerText.replace(/\\s+/g, ' ').trim());
        return { all, tabsAfter, settledLabel, completed };
      })()`);

      // Partial payment with a due chip: the "Partial" tag, the chip and the
      // amount must all stay on the same single row.
      const partials = await evaluate(`(async () => {
        const store = await import('./js/debt-store.js');
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const pads = (n) => String(n).padStart(2, '0');
        const d = new Date();
        const today = d.getFullYear() + '-' + pads(d.getMonth() + 1) + '-' + pads(d.getDate());
        const lala = (await store.listDebts()).find(r => r.person === 'Person G');
        await store.recordSettlement(lala.id, { amount: 400, account: 'Cash', date: today });
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(350);
        document.querySelector('[data-filter="all"]').click();
        await wait(300);
        return [...document.querySelectorAll('.debt-row')].map((r) => {
          const chip = r.querySelector('.due-chip');
          const status = r.querySelector('.status');
          return {
            name: r.querySelector('.debt-name').innerText.trim(),
            status: status ? status.innerText.trim() : null,
            chip: chip ? chip.innerText.trim() : null,
            amount: r.querySelector('.debt-amount').innerText.trim(),
            height: Math.round(r.getBoundingClientRect().height),
          };
        });
      })()`);
      const partialShot = await send('Page.captureScreenshot', { format: 'png' });
      await sleep(150);

      // Long press must reveal the row delete button (not select the text) and
      // must not open the record; the confirm sheet must remove the row.
      const hold = await evaluate(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const target = [...document.querySelectorAll('.debt-row')]
          .find(r => r.innerText.includes('Person I'));
        target.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, pointerType: 'touch', clientX: 200, clientY: 400,
        }));
        await wait(650);
        const trash = target.querySelector('.debt-quick-delete');
        return {
          revealed: target.classList.contains('long-pressed'),
          trashVisible: trash ? getComputedStyle(trash).display !== 'none' : false,
          sheetOpen: !document.querySelector('#sheet-backdrop').hidden,
        };
      })()`);
      const holdShot = await send('Page.captureScreenshot', { format: 'png' });
      await sleep(150);

      const deletion = await evaluate(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const before = document.querySelectorAll('.debt-row').length;
        document.querySelector('.debt-row.long-pressed .debt-quick-delete').click();
        await wait(300);
        const confirmTitle = document.querySelector('#sheet .sheet-title')?.innerText;
        document.querySelector('#sheet [data-act="ok"]').click();
        await wait(450);
        return {
          before,
          after: document.querySelectorAll('.debt-row').length,
          gone: ![...document.querySelectorAll('.debt-row .debt-name')]
            .some(n => n.innerText.includes('Person I')),
          confirmTitle,
        };
      })()`);

      return {
        ...out, filters, partials, hold, deletion,
        __files: [
          { name: 'screen-debts-duechips.png', base64: shot.data },
          { name: 'screen-debts-partials.png', base64: partialShot.data },
          { name: 'screen-debts-hold.png', base64: holdShot.data },
        ],
        __dir: 'screens',
      };
    },
  },

  // Drawer order (Dashboard group with the saved ledger names, then Accounts,
  // Categories, Search, Reports, Settings) and separate income/expense
  // categories in both the Categories screen and the transaction sheet.
  drawer: {
    colorScheme: 'light',
    async run({ evaluate, send, sleep }) {
      const out = await evaluate(`(async () => {
        const db = await import('./js/db.js');
        const ui = await import('./js/ui.js');
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        await db.setSetting('appName', 'Ghar Kharcha');
        await db.setSetting('debtsName', 'Udhaar');
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(400);

        document.querySelector('#btn-menu').click();
        await wait(150);
        const links = [...document.querySelectorAll('#drawer .drawer-link')].map(b => b.innerText.trim());
        const cashbook = document.querySelector('#drawer-cashbook').innerText.trim();
        const debts = document.querySelector('#drawer-debts').innerText.trim();
        const defaultClosed = document.querySelector('#drawer-ledgers').hidden;

        document.querySelector('#drawer-dashboard').click();
        await wait(150);
        const expanded = !document.querySelector('#drawer-ledgers').hidden;

        document.querySelector('#drawer-cashbook').click();
        await wait(300);
        const cashbookScreen = !document.querySelector('#screen-dashboard').hidden;
        const drawerClosed = document.querySelector('#drawer').hidden;

        document.querySelector('#btn-menu').click();
        await wait(150);
        const resetClosed = document.querySelector('#drawer-ledgers').hidden;
        document.querySelector('#drawer-dashboard').click();
        await wait(120);
        document.querySelector('#drawer-debts').click();
        await wait(350);
        const debtsScreen = !document.querySelector('#screen-debts').hidden;

        document.querySelector('#btn-menu').click();
        await wait(150);
        document.querySelector('[data-nav="categories"]').click();
        await wait(350);
        const sections = [...document.querySelectorAll('.cat-section')].map((s) => ({
          type: s.dataset.type,
          names: [...s.querySelectorAll('.list-title')].map(n => n.innerText.trim()),
        }));

        const incomeForm = document.querySelector('.cat-add[data-type="income"]');
        incomeForm.querySelector('.cat-name').value = 'Freelance';
        incomeForm.requestSubmit();
        await wait(450);
        const stored = (await db.listCategories()).find(c => c.name === 'Freelance');
        const sectionNames = (type) => [...document.querySelectorAll('.cat-section[data-type="' + type + '"] .list-title')]
          .map(n => n.innerText.trim());

        document.querySelector('#btn-income').click();
        await wait(350);
        const incomeChips = [...document.querySelectorAll('#cat-chips .chip:not(.add)')].map(c => c.innerText.trim());
        ui.closeSheet();
        await wait(200);
        document.querySelector('#btn-expense').click();
        await wait(350);
        const expenseChips = [...document.querySelectorAll('#cat-chips .chip:not(.add)')].map(c => c.innerText.trim());
        ui.closeSheet();
        await wait(150);

        document.querySelector('#btn-menu').click();
        await wait(150);
        document.querySelector('[data-nav="categories"]').click();
        await wait(350);
        return {
          links, cashbook, debts, defaultClosed, expanded, cashbookScreen, drawerClosed, resetClosed, debtsScreen,
          sections, stored,
          incomeNames: sectionNames('income'),
          expenseNames: sectionNames('expense'),
          incomeChips, expenseChips,
        };
      })()`);

      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await evaluate("(async () => { document.querySelector('#btn-menu').click(); })()");
      await sleep(250);
      const closedShot = await send('Page.captureScreenshot', { format: 'png' });
      await evaluate("(async () => { document.querySelector('#drawer-dashboard').click(); })()");
      await sleep(250);
      const openShot = await send('Page.captureScreenshot', { format: 'png' });
      await sleep(150);
      return {
        ...out,
        __files: [
          { name: 'screen-categories-split.png', base64: shot.data },
          { name: 'screen-drawer.png', base64: closedShot.data },
          { name: 'screen-drawer-open.png', base64: openShot.data },
        ],
        __dir: 'screens',
      };
    },
  },

  // Global search: one box finds cashbook entries and L&R records.
  searchall: {
    colorScheme: 'light',
    async run({ evaluate, send, sleep }) {
      return evaluate(`(async () => {
        const db = await import('./js/db.js');
        const store = await import('./js/debt-store.js');
        const ui = await import('./js/ui.js');
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const pads = (n) => String(n).padStart(2, '0');
        const d = new Date();
        const day = (x) => x.getFullYear() + '-' + pads(x.getMonth() + 1) + '-' + pads(x.getDate());
        const today = day(d);
        const inDays = (n) => { const c = new Date(d); c.setDate(c.getDate() + n); return day(c); };
        const cats = await db.listCategories();
        const salary = cats.find(c => c.name === 'Salary');
        const food = cats.find(c => c.name === 'Food & Dining');
        await db.add('transactions', { id: 's-inc', type: 'income', amount: 12000, categoryId: salary.id, account: 'Cash', date: today, note: 'Person B loan return', createdAt: Date.now() });
        await db.add('transactions', { id: 's-exp', type: 'expense', amount: 1500, categoryId: food.id, account: 'Cash', date: today, note: 'milk', createdAt: Date.now() + 1 });
        await store.createDebt({ kind: 'payable', person: 'Person B', amount: 3000, date: today, dueDate: inDays(2), note: 'Bike', reminder: false });
        await store.createDebt({ kind: 'receivable', person: 'Person C', amount: 2500, date: today, dueDate: '', note: 'Lunch', reminder: false });
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(500);

        const result = {};
        const open = async () => {
          document.querySelector('#btn-menu').click();
          await wait(120);
          document.querySelector('[data-nav="search"]').click();
          await wait(300);
        };
        await open();
        result.chips = [...document.querySelectorAll('#type-chips .chip')].map(c => c.innerText.trim());
        result.all = {
          count: document.querySelector('#result-count').innerText,
          groups: [...document.querySelectorAll('.result-group-head')].map(n => n.innerText.replace(/\\s+/g, ' ').trim()),
        };

        // The dashboard history shares the tx-row class, so every lookup below
        // stays inside the search results container.
        const res = () => document.querySelector('#search-results');
        const q = document.querySelector('#q');
        q.value = 'person b';
        q.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(200);
        result.query = {
          count: document.querySelector('#result-count').innerText,
          groups: [...res().querySelectorAll('.result-group-head span:first-child')].map(n => n.innerText.trim()),
          tx: [...res().querySelectorAll('.tx-row .tx-name')].map(n => n.innerText.trim()),
          debts: [...res().querySelectorAll('.debt-row .debt-name')].map(n => n.innerText.replace(/\\s+/g, ' ').trim()),
        };

        q.value = '';
        q.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(200);
        document.querySelector('[data-type="payable"]').click();
        await wait(250);
        result.payable = {
          count: document.querySelector('#result-count').innerText,
          names: [...res().querySelectorAll('.debt-row .debt-name')].map(n => n.innerText.replace(/\\s+/g, ' ').trim()),
          txRows: res().querySelectorAll('.tx-row').length,
        };
        document.querySelector('[data-type="receivable"]').click();
        await wait(200);
        result.receivable = {
          count: document.querySelector('#result-count').innerText,
          names: [...res().querySelectorAll('.debt-row .debt-name')].map(n => n.innerText.replace(/\\s+/g, ' ').trim()),
        };

        res().querySelector('.debt-row').click();
        await wait(400);
        result.debtOpened = document.querySelector('#sheet .sheet-title')?.innerText;
        ui.closeSheet();
        await wait(150);

        await open();
        document.querySelector('[data-type="income"]').click();
        await wait(250);
        result.income = {
          count: document.querySelector('#result-count').innerText,
          names: [...res().querySelectorAll('.tx-row .tx-name')].map(n => n.innerText.trim()),
          debtRows: res().querySelectorAll('.debt-row').length,
        };
        result.sortButton = {
          exists: Boolean(document.querySelector('#btn-sort')),
          searchGone: !document.querySelector('#btn-search'),
        };
        // Back to everything so the screenshot shows both result groups.
        document.querySelector('[data-type="all"]').click();
        await wait(300);
        return result;
      })()`);

      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await sleep(150);
      return {
        ...out,
        __files: [{ name: 'screen-search-all.png', base64: shot.data }],
        __dir: 'screens',
      };
    },
  },

  // Sorting on both ledgers, chronological defaults, a settled row keeping its
  // place, responsive card amounts, and the two Accounts sheets staying in sync.
  sort: {
    colorScheme: 'light',
    async run({ evaluate, send }) {
      const out = await evaluate(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const db = await import('./js/db.js');
        const store = await import('./js/debt-store.js');
        const ui = await import('./js/ui.js');
        const day = (offset) => {
          const d = new Date();
          d.setDate(d.getDate() + offset);
          return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        };
        const cats = await db.listCategories();
        const salary = cats.find(c => c.name === 'Salary');
        const business = cats.find(c => c.name === 'Business');
        const groceries = cats.find(c => c.name === 'Groceries');
        const rent = cats.find(c => c.name === 'Rent');

        await db.setSetting('accounts', ['Cash', 'Bank', 'Easypaisa', 'JazzCash']);
        await db.add('transactions', { id: 's-t1', type: 'income', amount: 5000, categoryId: salary.id, account: 'Cash', date: day(-3), note: '', createdAt: 1 });
        await db.add('transactions', { id: 's-t2', type: 'expense', amount: 1500, categoryId: groceries.id, account: 'Bank', date: day(-2), note: '', createdAt: 2 });
        await db.add('transactions', { id: 's-t3', type: 'income', amount: 900, categoryId: business.id, account: 'Easypaisa', date: day(-1), note: '', createdAt: 3 });
        await db.add('transactions', { id: 's-t4', type: 'expense', amount: 7000, categoryId: rent.id, account: 'Cash', date: day(0), note: '', createdAt: 4 });
        await store.createDebt({ kind: 'payable', person: 'Person A', amount: 5000, date: day(-3), dueDate: day(2), note: '', reminder: false });
        await store.createDebt({ kind: 'receivable', person: 'Person C', amount: 3000, date: day(-2), dueDate: '', note: '', reminder: false });
        await store.createDebt({ kind: 'payable', person: 'Person D', amount: 1000, date: day(-1), dueDate: day(-1), note: '', reminder: false });
        await store.createDebt({ kind: 'receivable', person: 'Person E', amount: 7000, date: day(0), dueDate: day(5), note: '', reminder: false });
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(650);

        const result = {};
        const txNames = () => [...document.querySelectorAll('#screen-dashboard .tx-row .tx-name')].map(n => n.innerText.trim());
        const debtNames = () => [...document.querySelectorAll('#screen-debts .debt-row .debt-name')].map(n => n.innerText.trim());
        const openSort = async () => { document.querySelector('#btn-sort').click(); await wait(300); };
        const sheetInfo = () => ({
          groups: [...document.querySelectorAll('#sheet .sort-group-label')].map(n => n.innerText.trim()),
          choices: [...document.querySelectorAll('#sheet .sort-group .chip')].map(n => n.innerText.trim()),
          active: [...document.querySelectorAll('#sheet .sort-group .chip.active')].map(n => n.innerText.trim()),
        });
        const pick = async (label) => {
          const chip = [...document.querySelectorAll('#sheet .sort-group .chip')].find(c => c.innerText.trim() === label);
          if (!chip) throw new Error('Missing sort choice: ' + label);
          chip.click();
          await wait(450);
        };

        result.header = {
          sort: Boolean(document.querySelector('#btn-sort')),
          search: Boolean(document.querySelector('#btn-search')),
          label: document.querySelector('#btn-sort')?.getAttribute('aria-label'),
        };
        result.dashboardDefault = txNames();
        await openSort();
        result.txSheet = sheetInfo();
        await pick('Highest First');
        result.byAmount = txNames();
        await openSort();
        await pick('Income First');
        result.byType = txNames();
        await openSort();
        await pick('Easypaisa First');
        result.byAccount = txNames();
        await openSort();
        await pick('Oldest First');
        result.byOldest = txNames();
        await openSort();
        await pick('Newest First');

        document.querySelector('#btn-menu').click();
        await wait(120);
        document.querySelector('[data-nav="debts"]').click();
        await wait(500);
        result.debtsDefault = debtNames();
        await openSort();
        result.debtSheet = sheetInfo();
        await pick('Highest First');
        result.debtByAmount = debtNames();
        await openSort();
        await pick('Payables First');
        result.debtByType = debtNames();
        await openSort();
        await pick('Pending First');
        result.debtPending = debtNames();
        await openSort();
        await pick('Newest First');
        result.beforeSettle = debtNames();

        const bilalRow = [...document.querySelectorAll('.debt-row')]
          .find(r => r.querySelector('.debt-name').innerText.trim() === 'Person D');
        bilalRow.click();
        await wait(400);
        document.querySelector('#debt-settle').click();
        await wait(350);
        document.querySelector('#settle-amount').value = '1000';
        document.querySelector('#sheet form').requestSubmit();
        await wait(900);
        ui.closeSheet();
        await wait(550);
        result.afterSettle = debtNames();
        const bilal = [...document.querySelectorAll('.debt-row')]
          .find(r => r.querySelector('.debt-name').innerText.trim() === 'Person D');
        result.bilalStatus = bilal?.querySelector('.status')?.innerText.trim() || '';

        await openSort();
        await pick('Paid First');
        result.debtPaid = debtNames();
        await openSort();
        await pick('Pending First');
        result.debtPendingAfter = debtNames();
        await openSort();
        await pick('Soonest First');
        result.debtByDue = debtNames();
        await openSort();
        await pick('Newest First');

        result.cardNormalFont = parseFloat(getComputedStyle(
          document.querySelector('.debt-card.receivable .amount')).fontSize);
        const zara = (await store.listDebts()).find(d => d.person === 'Person E');
        await store.updateDebt(zara.id, { amount: 987654321 });
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(650);
        const huge = document.querySelector('.debt-card.receivable .amount');
        result.cardHuge = {
          text: huge.innerText.replace(/\\s+/g, ' ').trim(),
          fontSize: parseFloat(getComputedStyle(huge).fontSize),
          width: huge.clientWidth,
          scroll: huge.scrollWidth,
          fits: huge.scrollWidth <= huge.clientWidth + 1,
          height: Math.round(document.querySelector('.debt-card.receivable').getBoundingClientRect().height),
        };
        await store.updateDebt(zara.id, { amount: 7000 });
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(650);

        document.querySelector('#btn-menu').click();
        await wait(120);
        document.querySelector('#drawer-cashbook').click();
        await wait(450);
        document.querySelector('.balance-hit').click();
        await wait(350);
        const readOnly = {
          title: document.querySelector('#sheet .sheet-title')?.innerText,
          total: document.querySelector('#sheet #acc-total')?.innerText,
          rows: [...document.querySelectorAll('#sheet #acc-list .list-row')].map(r => ({
            name: r.dataset.name,
            amount: r.querySelector('.list-amount').innerText.trim(),
          })),
          actions: document.querySelectorAll('#sheet #acc-list [data-act]').length,
          add: Boolean(document.querySelector('#sheet #acc-add, #sheet #acc-name')),
        };
        ui.closeSheet();
        await wait(200);

        document.querySelector('#btn-menu').click();
        await wait(120);
        document.querySelector('[data-accounts]').click();
        await wait(400);
        const manage = {
          title: document.querySelector('#sheet .sheet-title')?.innerText,
          total: document.querySelector('#sheet #acc-total')?.innerText,
          rows: [...document.querySelectorAll('#sheet #acc-list .list-row')].map(r => ({
            name: r.dataset.name,
            amount: r.querySelector('.list-amount').innerText.trim(),
          })),
          actions: document.querySelectorAll('#sheet #acc-list [data-act]').length,
          add: Boolean(document.querySelector('#sheet #acc-add, #sheet #acc-name')),
        };
        ui.closeSheet();
        await wait(200);
        result.accounts = {
          readOnly,
          manage,
          sameRows: JSON.stringify(readOnly.rows) === JSON.stringify(manage.rows),
          sameTotal: readOnly.total === manage.total,
        };

        document.querySelector('#btn-menu').click();
        await wait(120);
        document.querySelector('[data-nav="debts"]').click();
        await wait(450);
        result.finalDebts = debtNames();
        return result;
      })()`);

      const listShot = await send('Page.captureScreenshot', { format: 'png' });
      const sheet = await evaluate(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        document.querySelector('#btn-sort').click();
        await wait(300);
        return {
          groups: [...document.querySelectorAll('#sheet .sort-group-label')].map(n => n.innerText.trim()),
          active: [...document.querySelectorAll('#sheet .sort-group .chip.active')].map(n => n.innerText.trim()),
        };
      })()`);
      const sortShot = await send('Page.captureScreenshot', { format: 'png' });
      const extra = await evaluate(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const ui = await import('./js/ui.js');
        ui.closeSheet();
        document.querySelector('#btn-menu').click();
        await wait(120);
        document.querySelector('#drawer-cashbook').click();
        await wait(400);
        document.querySelector('.balance-hit').click();
        await wait(350);
        return {
          title: document.querySelector('#sheet .sheet-title')?.innerText,
          total: document.querySelector('#sheet #acc-total')?.innerText,
          actions: document.querySelectorAll('#sheet #acc-list [data-act]').length,
          add: Boolean(document.querySelector('#sheet #acc-add, #sheet #acc-name')),
        };
      })()`);
      const accountsShot = await send('Page.captureScreenshot', { format: 'png' });
      const hidden = await evaluate(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const ui = await import('./js/ui.js');
        ui.closeSheet();
        document.querySelector('#btn-menu').click();
        await wait(120);
        document.querySelector('[data-nav="settings"]').click();
        await wait(350);
        return { sortHidden: document.querySelector('#btn-sort').hidden };
      })()`);

      return {
        ...out,
        debtSheetOpen: sheet,
        readOnlyAgain: extra,
        ...hidden,
        __files: [
          { name: 'screen-debts-sorted.png', base64: listShot.data },
          { name: 'screen-sort-sheet.png', base64: sortShot.data },
          { name: 'sheet-accounts-readonly.png', base64: accountsShot.data },
        ],
        __dir: 'screens',
      };
    },
  },

  // Long press on a history row reveals a delete action; confirming removes
  // the transaction. Also checks that the sheet's Save and Cancel buttons match.
  hold: {
    colorScheme: 'light',
    async run({ evaluate, send }) {
      const files = [];
      const shoot = async (name) => {
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        files.push({ name: `${name}.png`, base64: shot.data });
      };

      await evaluate(`(async () => {
        const db = await import('./js/db.js');
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const today = new Date();
        const day = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
        const cats = await db.listCategories();
        const incomeCat = cats.find((c) => c.type === 'income');
        const expenseCat = cats.find((c) => c.type === 'expense');
        await db.add('transactions', { id: 't-income', type: 'income', amount: 5000, categoryId: incomeCat.id, account: 'Cash', date: day, createdAt: Date.now() });
        await db.add('transactions', { id: 't-expense', type: 'expense', amount: 1200, categoryId: expenseCat.id, account: 'Cash', date: day, createdAt: Date.now() + 1 });
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(500);
      })()`);

      const out = await evaluate(`(async () => {
        const db = await import('./js/db.js');
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const result = {};

        const row = document.querySelector('.tx-row');
        const rect = row.getBoundingClientRect();
        const point = { clientX: rect.left + 60, clientY: rect.top + rect.height / 2 };
        const pointer = (kind, extra = {}) => row.dispatchEvent(new PointerEvent(kind, {
          bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, ...point, ...extra,
        }));

        // 1. long press reveals the delete action and does not open the sheet
        pointer('pointerdown');
        await wait(650);
        const active = document.querySelector('.tx-row.long-pressed');
        const button = active && active.querySelector('[data-delete]');
        result.revealed = Boolean(active);
        result.buttonShown = button ? getComputedStyle(button).display !== 'none' : false;
        result.sheetStayedClosed = document.querySelector('#sheet-backdrop').hidden;
        pointer('pointerup');
        result.rows = document.querySelectorAll('.tx-row').length;

        // 2. cancel keeps the transaction
        button.click();
        await wait(260);
        result.confirmTitle = document.querySelector('#sheet .sheet-title')?.innerText;
        result.confirmText = document.querySelector('#sheet .muted')?.innerText;
        document.querySelector('#sheet [data-act="cancel"]').click();
        await wait(400);
        result.afterCancel = (await db.getAll('transactions')).length;

        // 3. confirm deletes it and the balance follows
        const row2 = document.querySelector('.tx-row');
        const r2 = row2.getBoundingClientRect();
        const p2 = { clientX: r2.left + 60, clientY: r2.top + r2.height / 2 };
        row2.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 8, pointerType: 'touch', isPrimary: true, button: 0, ...p2 }));
        await wait(650);
        document.querySelector('.tx-row.long-pressed [data-delete]').click();
        await wait(260);
        document.querySelector('#sheet [data-act="ok"]').click();
        await wait(800);
        result.afterDelete = (await db.getAll('transactions')).length;
        result.deletedId = 't-expense';
        result.balance = document.querySelector('.balance-layer.cream .balance-number')?.innerText.replace(/\\s+/g, ' ').trim();
        result.toast = document.querySelector('#toast')?.innerText;

        // 4. dragging cancels the long press (scrolling must not reveal delete)
        const row3 = document.querySelector('.tx-row');
        const r3 = row3.getBoundingClientRect();
        const p3 = { clientX: r3.left + 60, clientY: r3.top + r3.height / 2 };
        row3.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, ...p3 }));
        row3.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: p3.clientX + 40, clientY: p3.clientY }));
        await wait(650);
        result.dragReveals = Boolean(document.querySelector('.tx-row.long-pressed'));

        // 5. the transaction sheet: Save and Cancel are the same box
        document.querySelector('#btn-expense').click();
        await wait(320);
        const save = document.querySelector('#tx-save').getBoundingClientRect();
        const cancel = document.querySelector('#tx-cancel').getBoundingClientRect();
        result.sheetButtons = {
          save: [Math.round(save.width), Math.round(save.height)],
          cancel: [Math.round(cancel.width), Math.round(cancel.height)],
          same: Math.round(save.width) === Math.round(cancel.width) && Math.round(save.height) === Math.round(cancel.height),
        };
        const ui = await import('./js/ui.js');
        ui.closeSheet();
        return result;
      })()`);

      // Screenshot with the action revealed.
      await evaluate(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const row = document.querySelector('.tx-row');
        const rect = row.getBoundingClientRect();
        row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 11, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + 60, clientY: rect.top + rect.height / 2 }));
        await wait(650);
      })()`);
      await shoot('row-delete-revealed');
      await evaluate(`(() => {
        const row = document.querySelector('.tx-row.long-pressed');
        if (row) row.classList.remove('long-pressed');
      })()`);

      return { ...out, __files: files, __dir: 'screens' };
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

      await evaluate(`(async () => {
        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 100));
        document.querySelector('[data-nav="search"]').click();
        await new Promise(r => setTimeout(r, 250));
      })()`);
      await shoot('sheet-search');
      await evaluate("(async () => { const ui = await import('./js/ui.js'); ui.closeSheet(); })()");
      await pause(150);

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
        document.querySelector('#drawer-cashbook').click();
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
        logo: await evaluate("document.querySelector('.lock-brand')?.getAttribute('src')"),
        logoWidth: await evaluate("Math.round(document.querySelector('.lock-brand')?.getBoundingClientRect().width || 0)"),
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
      // Cancel must never let anyone past the lock. In the native shell it
      // closes the app; the browser preview has nowhere to go, so the lock
      // stays up with a short note.
      await evaluate("document.querySelector('.key[data-key=\\\"cancel\\\"]').click()");
      await sleep(250);
      results.cancelStaysLocked = await evaluate("!document.querySelector('#lock').hidden");
      results.cancelNote = await evaluate("document.querySelector('#lock-error').innerText");
      await evaluate(press('0000'));
      await sleep(300);
      results.wrongPin = await evaluate("document.querySelector('#lock-error').innerText");
      await evaluate(press('1234'));
      await sleep(400);
      results.unlocked = await evaluate("document.querySelector('#lock').hidden");

      // A stray "visible" event with no background trip must not re-lock the
      // app once the correct PIN has just been entered.
      results.strayVisibleState = await evaluate(`(() => {
        document.dispatchEvent(new Event('visibilitychange'));
        return document.visibilityState;
      })()`);
      await sleep(700);
      results.staysUnlocked = await evaluate("document.querySelector('#lock').hidden");

      // After the grace window, a real hidden -> visible trip still locks.
      await sleep(3200);
      await evaluate(`(() => {
        let vis = 'hidden';
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
        document.dispatchEvent(new Event('visibilitychange'));
        vis = 'visible';
        document.dispatchEvent(new Event('visibilitychange'));
        return true;
      })()`);
      await sleep(700);
      results.relockAfterBackground = await evaluate("!document.querySelector('#lock').hidden");
      await evaluate(press('1234'));
      await sleep(400);
      results.unlockedAgain = await evaluate("document.querySelector('#lock').hidden");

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

  // Daily check-in settings (time, on/off, today's status). The Android plugin
  // is absent in the browser, so the scheduling calls must no-op cleanly and
  // the section must say it is Android-only.
  checkin: {
    colorScheme: 'light',
    async run({ evaluate, send }) {
      const out = {};
      out.boot = await evaluate(`(async () => {
        for (let i = 0; i < 40; i++) {
          if (document.documentElement.dataset.ready === '1') return 'ready';
          await new Promise(r => setTimeout(r, 100));
        }
        return 'not-ready';
      })()`);

      out.module = await evaluate(`(async () => {
        const c = await import('./js/checkin.js');
        const settings = await c.getCheckinSettings();
        const synced = await c.reconcileCheckin();
        return {
          supported: c.checkinSupported(),
          settings,
          synced,
          labels: ['18:00', '00:15', '12:00', '23:59'].map(c.formatCheckinTime),
        };
      })()`);

      out.ui = await evaluate(`(async () => {
        document.querySelector('#btn-menu').click();
        await new Promise(r => setTimeout(r, 120));
        document.querySelector('[data-nav="settings"]').click();
        await new Promise(r => setTimeout(r, 350));
        const screen = document.querySelector('#screen-settings');
        const row = document.querySelector('#checkin-enabled')?.closest('.list-row');
        const today = [...screen.querySelectorAll('.list-title')]
          .find(n => n.innerText === 'Today')?.closest('.list-row');
        return {
          section: [...screen.querySelectorAll('.caps-sm')].some(n => n.textContent.trim() === 'Daily check-in'),
          rowText: row?.innerText || '',
          checked: document.querySelector('#checkin-enabled')?.checked,
          disabled: document.querySelector('#checkin-enabled')?.disabled,
          timeInput: Boolean(document.querySelector('#checkin-time')),
          today: today?.querySelector('.list-sub')?.innerText || '',
          markButton: Boolean(document.querySelector('#checkin-mark')),
          subTexts: [...screen.querySelectorAll('.list-sub')].map(n => n.innerText),
        };
      })()`);

      out.toggle = await evaluate(`(async () => {
        const c = await import('./js/checkin.js');
        const off = document.querySelector('#checkin-enabled');
        off.checked = false;
        off.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 450));
        const savedOff = await c.getCheckinSettings();
        const renderedOff = document.querySelector('#checkin-enabled')?.checked;
        const on = document.querySelector('#checkin-enabled');
        on.checked = true;
        on.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 450));
        const savedOn = await c.getCheckinSettings();
        return {
          savedOff: savedOff.enabled,
          renderedOff,
          savedOn: savedOn.enabled,
          renderedOn: document.querySelector('#checkin-enabled')?.checked,
        };
      })()`);

      out.time = await evaluate(`(async () => {
        const c = await import('./js/checkin.js');
        await c.saveCheckinSettings({ time: '19:30' });
        const stored = await c.getCheckinSettings();
        await c.saveCheckinSettings({ time: c.CHECKIN_DEFAULTS.time });
        return { stored: stored.time, label: c.formatCheckinTime(stored.time) };
      })()`);

      out.webNoops = await evaluate(`(async () => {
        const c = await import('./js/checkin.js');
        const prompt = await c.openCheckinPrompt({ date: '2026-12-14' });
        let markError = '';
        try { await c.markCheckinSaved('2026-12-14'); } catch (err) { markError = err.message; }
        return { prompt, markError, launch: await c.launchCheckinDate() };
      })()`);

      // Exercise the in-app sheet with a fake native plugin: the title, the two
      // answers and the "Yes, saved" path must work without the Android shell.
      out.promptSheet = await evaluate(`(async () => {
        const c = await import('./js/checkin.js');
        const previous = window.Capacitor;
        let marked = '';
        window.Capacitor = { Plugins: { DailyCheckin: {
          status: async () => ({ saved: false, savedDate: '', savedAt: 0, pending: 2 }),
          markSaved: async ({ date }) => {
            marked = date;
            return { saved: true, savedDate: date, savedAt: Date.now(), pending: 0 };
          },
          configure: async () => ({ scheduled: 0 }),
        } } };
        const shown = await c.openCheckinPrompt({ date: '2026-12-14' });
        await new Promise(r => setTimeout(r, 120));
        const title = document.querySelector('#sheet .sheet-title')?.innerText || '';
        const actions = [...document.querySelectorAll('#sheet [data-act]')].map(b => b.innerText);
        const paragraphs = [...document.querySelectorAll('#sheet p')].map(p => p.innerText);
        document.querySelector('#sheet [data-act="saved"]').click();
        await new Promise(r => setTimeout(r, 300));
        const closed = document.querySelector('#sheet-backdrop').hidden;
        if (previous) window.Capacitor = previous; else delete window.Capacitor;
        return { shown, title, actions, paragraphs, marked, closed };
      })()`);

      // With a native-like saved status the section shows the time and hides
      // the Mark saved button; the time input appears only when supported.
      out.savedStatus = await evaluate(`(async () => {
        const previous = window.Capacitor;
        window.Capacitor = { Plugins: { DailyCheckin: {
          status: async () => ({
            saved: true, savedDate: '2026-12-14',
            savedAt: new Date(2026, 11, 14, 18, 5).getTime(), pending: 0,
          }),
          markSaved: async ({ date }) => ({ saved: true, savedDate: date, savedAt: Date.now(), pending: 0 }),
          configure: async () => ({ scheduled: 42 }),
        } } };
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await new Promise(r => setTimeout(r, 700));
        const screen = document.querySelector('#screen-settings');
        const today = [...screen.querySelectorAll('.list-title')]
          .find(n => n.innerText === 'Today')?.closest('.list-row');
        const result = {
          today: today?.querySelector('.list-sub')?.innerText || '',
          markButton: Boolean(document.querySelector('#checkin-mark')),
          timeInput: document.querySelector('#checkin-time')?.value || null,
          disabled: document.querySelector('#checkin-enabled')?.disabled,
          subTexts: [...screen.querySelectorAll('.list-sub')].map(n => n.innerText),
        };
        if (previous) window.Capacitor = previous; else delete window.Capacitor;
        return result;
      })()`);

      await new Promise((r) => setTimeout(r, 2400));
      await evaluate(`document.querySelector('#checkin-enabled')?.closest('.list-row')?.scrollIntoView({ block: 'center' })`);
      await new Promise((r) => setTimeout(r, 250));
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      return {
        ...out,
        __files: [{ name: 'screen-settings-checkin.png', base64: shot.data }],
        __dir: 'screens',
      };
    },
  },

  // Phase 2: Quick Add popup with five tabs, shared validation, all save paths,
  // settlement overpayment rejection, Saved toast and close/cancel semantics.
  quickadd: {
    colorScheme: 'light',
    async run({ evaluate, send }) {
      const out = await evaluate(`(async () => {
        const db = await import('./js/db.js');
        const debtStore = await import('./js/debt-store.js');
        const ui = await import('./js/ui.js');
        const quickAdd = await import('./js/quick-add.js');
        const out = {};
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const open = async () => {
          await quickAdd.openQuickAdd({ mode: 'app' });
          await wait(350);
        };
        const tabs = () => [...document.querySelectorAll('.qa-tab')].map(b => b.innerText.trim());
        const activeTab = () => document.querySelector('.qa-tab.active')?.innerText.trim() || '';
        const sheetHidden = () => document.querySelector('#sheet-backdrop').hidden;
        const toastText = () => document.querySelector('#toast').innerText.trim();
        const txCount = async () => (await db.getAll('transactions')).length;
        const debtCount = async () => (await db.getAll('debts')).length;

        out.drawer = {
          quickAdd: Boolean(document.querySelector('#drawer [data-quick-add]')),
          links: [...document.querySelectorAll('#drawer .drawer-link')].map(b => b.textContent.trim()),
        };
        out.startCounts = { tx: await txCount(), debts: await debtCount() };
        await open();
        const paymentTab = document.querySelector('[data-qa-tab="payment"]');
        const tabBox = document.querySelector('.qa-tabs');
        out.tabs = tabs();
        out.initial = {
          active: activeTab(),
          title: document.querySelector('.qa-head .sheet-title')?.innerText.trim(),
          handle: Boolean(document.querySelector('.qa-sheet .sheet-handle')),
          amountField: Boolean(document.querySelector('#qa-amount')),
          personField: Boolean(document.querySelector('#qa-debt-person')),
          paymentList: Boolean(document.querySelector('.qa-payment-list')),
          dateDisplay: document.querySelector('[data-date-display="qa-date"]')?.innerText.trim(),
          notePlaceholder: document.querySelector('#qa-note')?.placeholder,
          tabColumns: getComputedStyle(tabBox).gridTemplateColumns.split(' ').length,
          paymentFullRow: Math.abs(paymentTab.getBoundingClientRect().width - tabBox.getBoundingClientRect().width) < 2,
          paymentBg: getComputedStyle(paymentTab).backgroundColor,
          activeBg: getComputedStyle(document.querySelector('.qa-tab.active')).backgroundColor,
          floating: (() => {
            const r = document.querySelector('.qa-sheet').getBoundingClientRect();
            return { left: Math.round(r.left), right: Math.round(window.innerWidth - r.right), top: Math.round(r.top), bottom: Math.round(window.innerHeight - r.bottom), radius: getComputedStyle(document.querySelector('.qa-sheet')).borderRadius };
          })(),
        };

        // Invalid expense saves nothing and keeps the sheet open.
        document.querySelector('#qa-amount').value = '0';
        document.querySelector('.qa-form').requestSubmit();
        await wait(120);
        out.invalidExpense = { toast: toastText(), count: await txCount(), open: !sheetHidden() };

        // Valid expense writes through the normal transactions store.
        document.querySelector('#qa-amount').value = '450';
        [...document.querySelectorAll('#qa-cat-chips .chip')].find(c => c.textContent.trim() === 'Groceries').click();
        document.querySelector('#qa-note').value = 'quick lunch';
        document.querySelector('.qa-form').requestSubmit();
        await wait(450);
        const afterExpense = await db.getAll('transactions');
        out.expenseSaved = {
          toast: toastText(),
          closed: sheetHidden(),
          count: afterExpense.length,
          row: afterExpense[0] ? {
            type: afterExpense[0].type,
            amount: afterExpense[0].amount,
            category: afterExpense[0].categoryId,
            account: afterExpense[0].account,
            note: afterExpense[0].note,
          } : null,
        };

        // Income tab replaces the form completely.
        await open();
        document.querySelector('[data-qa-tab="income"]').click();
        await wait(250);
        out.incomeTab = {
          active: activeTab(),
          forms: document.querySelectorAll('.qa-body form').length,
          categoryLabels: [...document.querySelectorAll('#qa-cat-chips .chip')].map(c => c.textContent.trim().replace(/\\s+/g, ' ')),
        };
        document.querySelector('#qa-amount').value = '1250';
        [...document.querySelectorAll('#qa-cat-chips .chip')].find(c => c.textContent.trim() === 'Salary').click();
        document.querySelector('.qa-form').requestSubmit();
        await wait(450);
        out.incomeSaved = {
          toast: toastText(),
          closed: sheetHidden(),
          tx: (await db.getAll('transactions')).length,
        };

        // Payable: person validation first, then save; no money moves yet.
        await open();
        document.querySelector('[data-qa-tab="payable"]').click();
        await wait(220);
        document.querySelector('#qa-debt-amount').value = '700';
        document.querySelector('.qa-form').requestSubmit();
        await wait(100);
        out.payableInvalid = { toast: toastText(), debts: await debtCount(), tx: await txCount() };
        document.querySelector('#qa-debt-person').value = 'Ali';
        document.querySelector('#qa-debt-due').value = '2026-12-30';
        document.querySelector('#qa-debt-note').value = 'weekly';
        document.querySelector('.qa-form').requestSubmit();
        await wait(450);
        const debts1 = await db.getAll('debts');
        out.payableSaved = {
          toast: toastText(),
          closed: sheetHidden(),
          debts: debts1.length,
          tx: await txCount(),
          record: debts1[0] ? { kind: debts1[0].kind, person: debts1[0].person, amount: debts1[0].amount, dueDate: debts1[0].dueDate, note: debts1[0].note } : null,
        };

        // Receivable for settlement later.
        await open();
        document.querySelector('[data-qa-tab="receivable"]').click();
        await wait(220);
        document.querySelector('#qa-debt-person').value = 'Bilal';
        document.querySelector('#qa-debt-amount').value = '500';
        document.querySelector('.qa-form').requestSubmit();
        await wait(450);
        out.receivableSaved = {
          toast: toastText(),
          closed: sheetHidden(),
          debts: await debtCount(),
          tx: await txCount(),
        };

        // Record Payment lists both open records with remaining amounts.
        await open();
        document.querySelector('[data-qa-tab="payment"]').click();
        await wait(300);
        out.paymentList = {
          active: activeTab(),
          title: document.querySelector('.qa-head .sheet-title')?.innerText.trim(),
          tabsHidden: document.querySelector('.qa-tabs')?.hidden,
          rows: [...document.querySelectorAll('.qa-pay-row')].map(r => r.innerText.trim().replace(/\\s+/g, ' ')),
          groups: [...document.querySelectorAll('.qa-group-head')].map(n => n.innerText.trim()),
          cancel: document.querySelector('.qa-payment-list #qa-cancel')?.innerText.trim(),
        };

        // Selecting the receivable opens "Record received" prefilled to remaining.
        [...document.querySelectorAll('.qa-pay-row')].find(r => r.innerText.includes('Bilal')).click();
        await wait(220);
        out.settleForm = {
          title: document.querySelector('.qa-head .sheet-title')?.innerText.trim(),
          sub: document.querySelector('.qa-sub')?.innerText.trim(),
          tabsHidden: document.querySelector('.qa-tabs')?.hidden,
          amount: document.querySelector('#qa-settle-amount')?.value,
          accounts: [...document.querySelectorAll('#qa-settle-accounts .chip')].map(c => c.innerText.trim()),
          dateDisplay: document.querySelector('[data-date-display="qa-settle-date"]')?.innerText.trim(),
          notePlaceholder: document.querySelector('#qa-settle-note')?.placeholder,
          saveBg: getComputedStyle(document.querySelector('#qa-save')).backgroundColor,
        };
        const beforeOver = await txCount();
        document.querySelector('#qa-settle-amount').value = '501';
        document.querySelector('.qa-form').requestSubmit();
        await wait(180);
        out.overpay = {
          toast: toastText(),
          txDelta: (await txCount()) - beforeOver,
          open: !sheetHidden(),
          amount: document.querySelector('#qa-settle-amount')?.value,
        };
        document.querySelector('#qa-settle-amount').value = '200';
        document.querySelector('#qa-settle-note').value = 'part cash';
        document.querySelector('.qa-form').requestSubmit();
        await wait(500);
        const afterPartial = await db.getAll('transactions');
        const bilal = (await db.getAll('debts')).find(d => d.person === 'Bilal');
        out.partialSaved = {
          toast: toastText(),
          closed: sheetHidden(),
          tx: afterPartial.length,
          settlementTx: afterPartial.find(t => t.debtId === bilal.id) ? {
            type: afterPartial.find(t => t.debtId === bilal.id).type,
            amount: afterPartial.find(t => t.debtId === bilal.id).amount,
          } : null,
          remaining: 500 - bilal.payments.reduce((a, p) => a + p.amount, 0),
        };

        // Cancel on a filled form saves nothing.
        const beforeCancel = { tx: await txCount(), debts: await debtCount() };
        await open();
        document.querySelector('#qa-amount').value = '999';
        document.querySelector('#qa-note').value = 'should not save';
        document.querySelector('#qa-cancel').click();
        await wait(220);
        out.cancel = {
          closed: sheetHidden(),
          txDelta: (await txCount()) - beforeCancel.tx,
          debtDelta: (await debtCount()) - beforeCancel.debts,
        };

        await open();
        await wait(900);
        out.finalCounts = { tx: await txCount(), debts: await debtCount() };
        return out;
      })()`);
      await evaluate(`(async () => {
        const ui = await import('./js/ui.js');
        ui.closeSheet();
        const q = await import('./js/quick-add.js');
        await q.openQuickAdd({ mode: 'app', initialTab: 'payment' });
        await new Promise(r => setTimeout(r, 400));
      })()`);
      const paymentShot = await send('Page.captureScreenshot', { format: 'png' });
      await evaluate(`(async () => {
        document.querySelector('.qa-pay-row').click();
        await new Promise(r => setTimeout(r, 300));
      })()`);
      const receivedShot = await send('Page.captureScreenshot', { format: 'png' });
      await evaluate(`(async () => {
        const ui = await import('./js/ui.js');
        ui.closeSheet();
        const q = await import('./js/quick-add.js');
        await q.openQuickAdd({ mode: 'app' });
        await new Promise(r => setTimeout(r, 350));
      })()`);
      return {
        ...out,
        __files: [
          { name: 'quickadd-payment.png', base64: paymentShot.data },
          { name: 'quickadd-received.png', base64: receivedShot.data },
        ],
        __dir: 'screens',
      };
    },
  },

  // Phase 3: Settings Add Widget row and fallback instructions when native
  // pinning is unavailable (desktop/browser preview).
  widget: {
    colorScheme: 'light',
    async run({ evaluate }) {
      return await evaluate(`(async () => {
        const out = {};
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        // Simulate a widget entry saved in the shared IndexedDB while this app
        // was in the background; it must appear after the app becomes visible.
        const db = await import('./js/db.js');
        const cats = await db.listCategories();
        const cat = cats.find(c => c.type === 'expense');
        const rowsNow = () => document.querySelectorAll('#screen-dashboard .tx-row').length;
        const beforeRows = rowsNow();
        await db.add('transactions', {
          id: crypto.randomUUID(), createdAt: Date.now(), type: 'expense', amount: 321,
          categoryId: cat.id, account: 'Cash', date: '2026-12-27', note: 'widget entry sim',
        });
        const staleRows = rowsNow();
        const ownDesc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
        document.dispatchEvent(new Event('visibilitychange'));
        await wait(650);
        const afterRows = rowsNow();
        if (ownDesc) Object.defineProperty(document, 'visibilityState', ownDesc);
        else delete document.visibilityState;
        out.resumeSync = { beforeRows, staleRows, afterRows, synced: afterRows === beforeRows + 1 };
        document.querySelector('#btn-menu').click();
        await wait(150);
        document.querySelector('[data-nav="settings"]').click();
        await wait(250);
        const add = document.querySelector('#widget-add');
        const row = add?.closest('.list-row');
        out.row = {
          exists: Boolean(add),
          label: add?.innerText.trim(),
          title: row?.querySelector('.list-title')?.innerText.trim(),
          sub: row?.querySelector('.list-sub')?.innerText.trim(),
        };
        add.click();
        await wait(250);
        out.sheet = {
          open: !document.querySelector('#sheet-backdrop').hidden,
          title: document.querySelector('#sheet .sheet-title')?.innerText.trim(),
          steps: [...document.querySelectorAll('.widget-steps li')].map(n => n.innerText.trim()),
          done: Boolean(document.querySelector('#widget-steps-done')),
        };
        document.querySelector('#widget-steps-done').click();
        await wait(120);
        out.closed = document.querySelector('#sheet-backdrop').hidden;
        return out;
      })()`);
    },
  },

  // Phase 4: Account Transfer validation, balances, Left, history, search,
  // edit/delete and backup/restore round-trip.
  transfer: {
    colorScheme: 'light',
    async run({ evaluate, send }) {
      return await evaluate(`(async () => {
        const db = await import('./js/db.js');
        const ui = await import('./js/ui.js');
        const backup = await import('./js/backup.js');
        const out = {};
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const clean = (s) => String(s || '').replace(/\\s+/g, ' ').trim();
        const sheetHidden = () => document.querySelector('#sheet-backdrop').hidden;
        const toastText = () => document.querySelector('#toast').innerText.trim();
        const txCount = async () => (await db.getAll('transactions')).length;
        const getTransfer = async () => (await db.getAll('transactions')).find(t => t.type === 'transfer');
        const balance = () => ({
          main: clean(document.querySelector('.balance-number')?.innerText),
          out: clean(document.querySelector('.bl-left .amount')?.innerText),
          in: clean(document.querySelector('.bl-right .amount')?.innerText),
        });
        const history = () => [...document.querySelectorAll('#screen-dashboard .tx-row')].map(r => ({
          name: clean(r.querySelector('.tx-name')?.innerText),
          sub: clean(r.querySelector('.tx-sub')?.innerText),
          amount: clean(r.querySelector('.tx-amount')?.innerText),
          cls: r.querySelector('.tx-amount')?.className || '',
        }));
        const filterChip = (rootSel, label) => {
          const chip = [...document.querySelectorAll(rootSel + ' .chip')].find(c => c.innerText.trim() === label);
          if (chip) chip.click();
          return Boolean(chip);
        };
        const setDate = (value) => {
          const input = document.querySelector('#tr-date');
          input.value = value;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const openTransfer = async () => {
          document.querySelector('#btn-menu').click();
          await wait(150);
          document.querySelector('[data-transfer]').click();
          await wait(350);
        };
        const readAccounts = () => ({
          total: clean(document.querySelector('#acc-total')?.innerText),
          rows: [...document.querySelectorAll('#acc-list .list-row')].map(r => ({
            name: r.dataset.name,
            balance: clean(r.querySelector('.list-amount')?.innerText),
            pill: clean(r.querySelector('.acc-left-pill')?.innerText),
            pillClass: r.querySelector('.acc-left-pill')?.className || '',
            meta: clean(r.querySelector('.acc-left-meta')?.innerText),
          })),
        });
        const openAccounts = async () => {
          document.querySelector('.balance-hit').click();
          await wait(300);
          return readAccounts();
        };

        // Seed real income/expense records across two accounts and a third
        // empty account so transfer balance and Left math is visible.
        await db.setSetting('accounts', ['Cash', 'Bank', 'Wallet']);
        const cats = await db.getAll('categories');
        const salary = cats.find(c => c.name === 'Salary');
        const groceries = cats.find(c => c.name === 'Groceries');
        const seed = (type, amount, account, date, createdAt, categoryId) => ({
          id: crypto.randomUUID(), type, amount, account, date, createdAt,
          categoryId, note: '',
        });
        for (const row of [
          seed('income', 5000, 'Cash', '2026-12-01', 1, salary.id),
          seed('income', 1000, 'Bank', '2026-12-02', 2, salary.id),
          seed('expense', 700, 'Cash', '2026-12-03', 3, groceries.id),
        ]) await db.add('transactions', row);
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(500);

        out.baseline = { balance: balance(), history: history(), count: await txCount() };

        // Form structure and defaults.
        await openTransfer();
        out.form = {
          open: !sheetHidden(),
          banner: clean(document.querySelector('#sheet .type-banner')?.textContent),
          labels: [...document.querySelectorAll('#sheet .field-label')].map(n => n.innerText.trim()),
          fromChips: [...document.querySelectorAll('#tr-from-chips .chip')].map(c => c.innerText.trim()),
          toChips: [...document.querySelectorAll('#tr-to-chips .chip')].map(c => c.innerText.trim()),
          from: document.querySelector('#tr-from-chips .chip.active')?.innerText.trim(),
          to: document.querySelector('#tr-to-chips .chip.active')?.innerText.trim(),
          date: document.querySelector('#tr-date')?.value,
          actions: [...document.querySelectorAll('#sheet .sheet-actions .btn')].map(n => n.innerText.trim()),
        };

        // Validation leaves the database untouched and the sheet open.
        document.querySelector('#tr-amount').value = '0';
        document.querySelector('#sheet form').requestSubmit();
        await wait(140);
        out.zeroAmount = { toast: toastText(), count: await txCount(), open: !sheetHidden() };

        document.querySelector('#tr-amount').value = '500';
        filterChip('#tr-from-chips', 'Bank');
        filterChip('#tr-to-chips', 'Bank');
        document.querySelector('#sheet form').requestSubmit();
        await wait(140);
        out.sameAccount = { toast: toastText(), count: await txCount(), open: !sheetHidden() };

        filterChip('#tr-from-chips', 'Cash');
        filterChip('#tr-to-chips', 'Bank');
        setDate('');
        document.querySelector('#sheet form').requestSubmit();
        await wait(140);
        out.noDate = { toast: toastText(), count: await txCount(), open: !sheetHidden() };

        // Cancel saves nothing.
        document.querySelector('#tr-amount').value = '2000';
        setDate('2026-12-20');
        document.querySelector('#tr-note').value = 'should not save';
        document.querySelector('#tr-cancel').click();
        await wait(180);
        out.cancel = { closed: sheetHidden(), count: await txCount() };

        // Create Cash -> Bank transfer.
        await openTransfer();
        document.querySelector('#tr-amount').value = '2000';
        filterChip('#tr-from-chips', 'Cash');
        filterChip('#tr-to-chips', 'Bank');
        setDate('2026-12-20');
        document.querySelector('#tr-note').value = 'savings';
        document.querySelector('#sheet form').requestSubmit();
        await wait(500);
        const created = await getTransfer();
        out.created = {
          toast: toastText(),
          closed: sheetHidden(),
          count: await txCount(),
          row: created ? {
            type: created.type, amount: created.amount, account: created.account,
            toAccount: created.toAccount, date: created.date, note: created.note,
            hasCategory: Object.prototype.hasOwnProperty.call(created, 'categoryId'),
          } : null,
        };
        out.afterCreate = {
          balance: balance(),
          history: history(),
          transferRow: history().find(r => r.name === 'Transfer') || null,
        };
        out.accountsAfterCreate = await openAccounts();
        ui.closeSheet();
        await wait(150);

        // Edit: moving the transfer to Bank -> Wallet updates both sides.
        document.querySelector('#screen-dashboard .tx-row[data-id="' + created.id + '"]').click();
        await wait(320);
        out.editForm = {
          banner: clean(document.querySelector('#sheet .type-banner')?.textContent),
          amount: document.querySelector('#tr-amount')?.value,
          from: document.querySelector('#tr-from-chips .chip.active')?.innerText.trim(),
          to: document.querySelector('#tr-to-chips .chip.active')?.innerText.trim(),
          date: document.querySelector('#tr-date')?.value,
          note: document.querySelector('#tr-note')?.value,
          actions: [...document.querySelectorAll('#sheet .sheet-actions .btn')].map(n => n.innerText.trim()),
        };
        document.querySelector('#tr-amount').value = '1500';
        filterChip('#tr-from-chips', 'Bank');
        filterChip('#tr-to-chips', 'Wallet');
        setDate('2026-12-21');
        document.querySelector('#tr-note').value = 'moved';
        document.querySelector('#sheet form').requestSubmit();
        await wait(500);
        const edited = await getTransfer();
        out.edited = {
          toast: toastText(),
          closed: sheetHidden(),
          count: await txCount(),
          row: edited ? {
            amount: edited.amount, account: edited.account, toAccount: edited.toAccount,
            date: edited.date, note: edited.note,
          } : null,
        };
        out.afterEdit = {
          balance: balance(),
          history: history(),
          transferRow: history().find(r => r.name === 'Transfer') || null,
        };
        out.accountsAfterEdit = await openAccounts();
        ui.closeSheet();
        await wait(150);

        // Backup validation accepts the transfer and rejects a broken one.
        const snapshot = {
          app: 'cashbook', version: 1, exportedAt: new Date().toISOString(),
          data: {
            transactions: await db.getAll('transactions'),
            categories: await db.getAll('categories'),
            debts: await db.getAll('debts'),
            settings: (await db.getAll('settings')).filter(s => !String(s.key).startsWith('pin')),
          },
        };
        let validCount = -1;
        try { validCount = backup.validateBackup(snapshot).transactions.length; } catch (e) { validCount = e.message; }
        const bad = JSON.parse(JSON.stringify(snapshot));
        const badTransfer = bad.data.transactions.find(t => t.type === 'transfer');
        badTransfer.toAccount = '';
        let badMsg = 'ACCEPTED?!';
        try { backup.validateBackup(bad); } catch (e) { badMsg = e.message; }
        out.backupCheck = { validCount, badMsg };

        // Delete the transfer from the edit sheet (with confirmation).
        document.querySelector('#screen-dashboard .tx-row[data-id="' + created.id + '"]').click();
        await wait(320);
        document.querySelector('#tr-delete').click();
        await wait(200);
        out.deleteConfirm = {
          title: clean(document.querySelector('#sheet .sheet-title')?.innerText),
          message: clean(document.querySelector('#sheet .muted')?.innerText),
        };
        document.querySelector('#sheet [data-act="ok"]').click();
        await wait(500);
        out.deleted = {
          toast: toastText(),
          closed: sheetHidden(),
          count: await txCount(),
          transferLeft: Boolean(await getTransfer()),
          balance: balance(),
          history: history(),
        };
        out.accountsAfterDelete = await openAccounts();
        ui.closeSheet();
        await wait(150);

        // Restore the snapshot: the transfer returns and balances update again.
        const file = new File([JSON.stringify(snapshot)], 'backup.json', { type: 'application/json' });
        const restored = await backup.restoreBackupFile(file);
        document.dispatchEvent(new Event('cashbook:data-changed'));
        await wait(550);
        const restoredTransfer = await getTransfer();
        out.restore = {
          restoredTx: restored.transactions,
          count: await txCount(),
          transfer: restoredTransfer ? {
            amount: restoredTransfer.amount, account: restoredTransfer.account,
            toAccount: restoredTransfer.toAccount, date: restoredTransfer.date,
            note: restoredTransfer.note,
          } : null,
          balance: balance(),
          transferRow: history().find(r => r.name === 'Transfer') || null,
        };

        // Search: Transfer chip finds the transfer and tapping opens edit.
        document.querySelector('#btn-menu').click();
        await wait(150);
        document.querySelector('[data-nav="search"]').click();
        await wait(300);
        out.search = {
          chips: [...document.querySelectorAll('#type-chips .chip')].map(c => c.innerText.trim()),
        };
        filterChip('#type-chips', 'Transfer');
        await wait(200);
        out.search.transferResults = [...document.querySelectorAll('#search-results .tx-row')].map(r => ({
          name: clean(r.querySelector('.tx-name')?.innerText),
          sub: clean(r.querySelector('.tx-sub')?.innerText),
          amount: clean(r.querySelector('.tx-amount')?.innerText),
        }));
        const searchRow = document.querySelector('#search-results .tx-row');
        if (searchRow) searchRow.click();
        await wait(320);
        out.search.editOpen = {
          banner: clean(document.querySelector('#sheet .type-banner')?.textContent),
          amount: document.querySelector('#tr-amount')?.value,
        };
        ui.closeSheet();
        await wait(150);
        return out;
      })()`);
    },
  },

  // Phase 5: automatic monthly PDF. Stubs the native MonthlyReport/FileSaver
  // bridges, exercises month-end due logic, late-entry overwrites, Settings
  // toggle and the hidden scheduled-activity boot path.
  autoreport: {
    colorScheme: 'light',
    async run({ evaluate, send }) {
      const stubSource = `
        (function () {
          var mode = 'app';
          try { mode = localStorage.getItem('__autoReportMode') || 'app'; } catch (e) {}
          window.__autoStub = { saved: [], notifications: [], configs: [], finished: 0, mode: mode };
          window.Capacitor = {
            isNativePlatform: function () { return true; },
            getPlatform: function () { return 'android'; },
            Plugins: {
              MonthlyReport: {
                configure: async function (o) { window.__autoStub.configs.push(o); return { nextAt: 4242 }; },
                getLaunchMode: async function () { return { mode: window.__autoStub.mode }; },
                notifySaved: async function (o) { window.__autoStub.notifications.push(o); return {}; },
                finish: async function () { window.__autoStub.finished++; return {}; }
              },
              FileSaver: {
                saveToFolder: async function (o) {
                  window.__autoStub.saved.push(o);
                  return { uri: 'content://test/' + o.fileName, fileName: o.fileName, folder: o.folder };
                }
              }
            }
          };
        })();
      `;
      await send('Page.addScriptToEvaluateOnNewDocument', { source: stubSource });
      await send('Page.reload');
      await new Promise((r) => setTimeout(r, 1600));

      const out = await evaluate(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const out = {};
        const ready = async () => {
          for (let i = 0; i < 80; i++) {
            if (document.documentElement.dataset.ready === '1') return true;
            await wait(100);
          }
          return false;
        };
        const db = await import('./js/db.js');
        const accountsMod = await import('./js/accounts.js');
        const monthly = await import('./js/monthly-report.js');
        const auto = await import('./js/auto-report.js');
        const stub = window.__autoStub;
        const cleanSave = (s) => ({
          fileName: s.fileName,
          folder: s.folder,
          overwrite: s.overwrite,
          mimeType: s.mimeType,
          pdfHeader: atob(String(s.base64 || '').slice(0, 8)),
          base64Len: String(s.base64 || '').length,
        });
        const clearStub = () => {
          stub.saved.length = 0;
          stub.notifications.length = 0;
          stub.configs.length = 0;
          stub.finished = 0;
        };
        const run = async (now) => {
          const beforeS = stub.saved.length;
          const beforeN = stub.notifications.length;
          const r = await auto.runAutoMonthlyReport({ now });
          return {
            r,
            added: stub.saved.slice(beforeS).map(cleanSave),
            notes: stub.notifications.slice(beforeN),
          };
        };

        out.ready = await ready();
        await wait(1300);
        clearStub();
        await db.setSetting('autoMonthlyReport', { enabled: true, lastSavedAt: 0, lastFile: '', lastMonth: '', signatures: {} });
        await db.setSetting('accounts', ['Cash', 'Bank']);

        const cats = await db.getAll('categories');
        const salary = cats.find(c => c.name === 'Salary');
        const groceries = cats.find(c => c.name === 'Groceries');
        const seed = (type, amount, date, createdAt, categoryId) => ({
          id: 'ar-' + date + '-' + createdAt, type, amount, account: 'Cash',
          date, createdAt, categoryId, note: '',
        });
        for (const row of [
          seed('income', 5000, '2026-11-05', 1, salary.id),
          seed('expense', 1200, '2026-11-20', 2, groceries.id),
          seed('income', 7000, '2026-12-03', 3, salary.id),
          seed('expense', 900, '2026-12-10', 4, groceries.id),
        ]) await db.add('transactions', row);

        // Dec 1 10:00 -> November is due.
        const s1 = await run(new Date(2026, 11, 1, 10, 0));
        const settings1 = await auto.getAutoReportSettings();
        const sigState = {
          transactions: await db.getAll('transactions'),
          categories: await db.getAll('categories'),
          accounts: await accountsMod.listAccounts(),
          appName: 'Cashbook',
        };
        out.first = {
          r: s1.r,
          added: s1.added,
          notes: s1.notes,
          lastMonth: settings1.lastMonth,
          lastFile: settings1.lastFile,
          lastSavedAtPositive: settings1.lastSavedAt > 0,
          label: monthly.lastAutoReportLabel(settings1),
          labelOk: /^\\d{2} [A-Z][a-z]{2} \\d{4}$/.test(monthly.lastAutoReportLabel(settings1)),
          signatureMatches: settings1.signatures['2026-11'] === monthly.reportSignature('2026-11', sigState),
        };

        // Same data, same moment -> no duplicate.
        out.rerun = await run(new Date(2026, 11, 1, 10, 0));

        // After 9 PM on Dec 31 -> December is saved.
        out.december = await run(new Date(2026, 11, 31, 21, 30));

        // Late December entry on Jan 2 -> only December is updated in place.
        await db.add('transactions', seed('expense', 300, '2026-12-30', 5, groceries.id));
        out.lateDec = await run(new Date(2027, 0, 2, 9, 0));

        // Late November entry on Jan 3 -> only November is updated.
        await db.add('transactions', seed('expense', 150, '2026-11-29', 6, groceries.id));
        out.lateNov = await run(new Date(2027, 0, 3, 9, 0));

        // Disabled setting skips saving and disarms the alarm.
        await auto.saveAutoReportSettings({ enabled: false });
        clearStub();
        out.off = {
          run: await run(new Date(2027, 1, 1, 9, 0)),
          saved: stub.saved.length,
          notes: stub.notifications.length,
        };
        await auto.reconcileAutoReport();
        out.off.configure = stub.configs[stub.configs.length - 1];

        // Re-enable, helpers, schedule configuration.
        await auto.saveAutoReportSettings({ enabled: true });
        clearStub();
        out.reconcile = await auto.reconcileAutoReport();
        out.reconcileConfig = stub.configs[stub.configs.length - 1];
        stub.mode = 'scheduled';
        out.modeScheduled = await auto.monthlyReportLaunchMode();
        await auto.finishMonthlyReportActivity();
        out.finished = stub.finished;
        stub.mode = 'app';
        out.modeApp = await auto.monthlyReportLaunchMode();

        // Prepare a late entry in the real current due month for the hidden
        // scheduled-activity boot test after reload.
        const dueMonth = monthly.latestDueMonth(new Date());
        const beforeAdd = await auto.getAutoReportSettings();
        out.scheduledMonth = dueMonth;
        out.scheduledUpdated = Boolean(beforeAdd.signatures[dueMonth]);
        await db.add('transactions', {
          id: 'ar-late-scheduled', type: 'expense', amount: 275, account: 'Cash',
          date: dueMonth + '-15', createdAt: 7, categoryId: groceries.id, note: '',
        });
        try { localStorage.setItem('__autoReportMode', 'scheduled'); } catch (e) {}
        return out;
      })()`);

      // Hidden AutoReportActivity boot path.
      await send('Page.reload');
      await new Promise((r) => setTimeout(r, 2200));
      out.scheduledBoot = await evaluate(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        for (let i = 0; i < 80; i++) {
          if (document.documentElement.dataset.ready === '1') break;
          await wait(100);
        }
        await wait(700);
        const stub = window.__autoStub;
        const auto = await import('./js/auto-report.js');
        const settings = await auto.getAutoReportSettings();
        const appNode = document.querySelector('.app');
        const result = {
          ready: document.documentElement.dataset.ready,
          autoModeClass: document.documentElement.classList.contains('auto-report-mode'),
          saved: stub.saved.map(s => ({ fileName: s.fileName, folder: s.folder, overwrite: s.overwrite, pdfHeader: atob(String(s.base64 || '').slice(0, 8)) })),
          notifications: stub.notifications,
          finished: stub.finished,
          configs: stub.configs,
          lastMonth: settings.lastMonth,
          lastFile: settings.lastFile,
          appDisplay: appNode ? getComputedStyle(appNode).display : 'missing',
        };
        try { localStorage.setItem('__autoReportMode', 'app'); } catch (e) {}
        return result;
      })()`);

      // Reload normally and exercise the Settings section.
      await send('Page.reload');
      await new Promise((r) => setTimeout(r, 1800));
      out.settingsUi = await evaluate(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const auto = await import('./js/auto-report.js');
        const monthly = await import('./js/monthly-report.js');
        const db = await import('./js/db.js');
        const stub = window.__autoStub;
        const out = {};
        for (let i = 0; i < 80; i++) {
          if (document.documentElement.dataset.ready === '1') break;
          await wait(100);
        }
        await wait(400);
        document.querySelector('#btn-menu').click();
        await wait(150);
        document.querySelector('[data-nav="settings"]').click();
        await wait(450);
        const readRows = () => {
          const heads = [...document.querySelectorAll('#screen-settings .caps-sm')];
          const head = heads.find(n => n.textContent.trim().toLowerCase() === 'monthly report');
          const list = head ? head.nextElementSibling : null;
          return {
            hasSection: Boolean(head),
            rows: list ? [...list.querySelectorAll('.list-title')].map(n => n.innerText.trim()) : [],
            checked: Boolean(document.querySelector('#auto-report-enabled')?.checked),
            last: document.querySelector('#auto-report-last')?.innerText.trim() || '',
          };
        };
        out.initial = readRows();
        const initialSettings = await auto.getAutoReportSettings();
        out.initial.lastExpected = monthly.lastAutoReportLabel(initialSettings);
        out.initial.neverBefore = initialSettings.lastSavedAt === 0;
        out.toast = document.querySelector('#toast').innerText.trim();

        // Turn off: no files saved, alarm disarmed, label stays.
        const beforeOffSaved = stub.saved.length;
        const beforeOffNotes = stub.notifications.length;
        document.querySelector('#auto-report-enabled').click();
        await wait(600);
        out.offUi = {
          ...readRows(),
          enabled: (await auto.getAutoReportSettings()).enabled,
          savedAdded: stub.saved.length - beforeOffSaved,
          notesAdded: stub.notifications.length - beforeOffNotes,
          config: stub.configs[stub.configs.length - 1],
          toast: document.querySelector('#toast').innerText.trim(),
        };

        // Add a late entry in the real current due month, then turn on: the
        // catch-up save runs immediately and the label updates.
        const dueMonth = monthly.latestDueMonth(new Date());
        const cats = await db.getAll('categories');
        const groceries = cats.find(c => c.name === 'Groceries');
        await db.add('transactions', {
          id: 'ar-late-ui', type: 'expense', amount: 425, account: 'Cash',
          date: dueMonth + '-16', createdAt: 8, categoryId: groceries.id, note: '',
        });
        const beforeOnSaved = stub.saved.length;
        const beforeOnNotes = stub.notifications.length;
        document.querySelector('#auto-report-enabled').click();
        await wait(900);
        const afterSettings = await auto.getAutoReportSettings();
        out.onUi = {
          ...readRows(),
          enabled: afterSettings.enabled,
          lastMonth: afterSettings.lastMonth,
          lastExpected: monthly.lastAutoReportLabel(afterSettings),
          savedAdded: stub.saved.length - beforeOnSaved,
          savedFile: stub.saved[stub.saved.length - 1]?.fileName,
          savedOverwrite: stub.saved[stub.saved.length - 1]?.overwrite,
          notesAdded: stub.notifications.length - beforeOnNotes,
          config: stub.configs[stub.configs.length - 1],
          toast: document.querySelector('#toast').innerText.trim(),
        };

        const head = [...document.querySelectorAll('#screen-settings .caps-sm')]
          .find(n => n.textContent.trim().toLowerCase() === 'monthly report');
        if (head) head.scrollIntoView({ block: 'start' });
        await wait(150);
        return out;
      })()`);
      return out;
    },
  },
};

module.exports = { scenarios };
