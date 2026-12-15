# AGENTS.md - coding rules for Cashbook

## What this is
Cashbook: an offline Android expense app (Capacitor shell + plain HTML/CSS/vanilla JS).
App id `com.aadi.cashbook`, shown as "Hisabuna Kitabuna". Currency PKR, whole rupees.
Accounts: Cash is the default; every other name is user-defined (settings key `accounts`).
Liabilities & Receivables is a separate ledger (`debts` store) that never touches the
cashbook balance until a settlement is recorded.

## Golden rules
1. `CASHBOOK_REQUIREMENTS.md` is the source of truth for behaviour. `design-reference.png` is the source of truth for visuals. If they disagree, the screenshot wins for visuals, the document for behaviour.
2. Never build anything marked out of spec (transfers, budgets, recurring transactions, extra charts, auto backup, fingerprint). Ask the owner when a requirement is unclear.
3. Balances are never stored. One calculation module (`www/js/calc.js`) computes balance, IN, OUT, SPENT %, LEFT %, NET. Dashboard, history, reports, PDF and Excel all use it.
4. All colours come from CSS variable tokens in `www/css/tokens.css`. No hard-coded colours anywhere else.
5. Light and dark themes both supported. PDF and Excel are always light.
6. Fully offline: no fetch, no CDN, no Google Fonts, no analytics. CSP meta tag blocks all remote origins.
7. PIN is only ever stored as a salted hash (Web Crypto). Never the plain PIN.
8. Data lives in IndexedDB (transactions, categories, settings, debts). `navigator.storage.persist()` at start.
9. Money is integer rupees. No decimals anywhere in the UI.
10. Outstanding payables/receivables never count as balance. Only a recorded settlement
    writes a transaction (with `debtId` + `settlementId`), and the write is atomic.
11. Reminders are local AlarmManager alarms through the `Reminders` Capacitor plugin;
    no push service and no network. Keep the notification id stable per record.

## Workflow
- Build one module at a time in the order in `TASKS.md`.
- Run `npm test` after each module; all tests must pass before committing.
- After each module: tick it in `TASKS.md` and `git commit`.
- Match the numbers in the requirements section 10 exactly (sizes, paddings, rules).

## Code style
- Small files, clear names, short comments only where logic is not obvious. No dead code.
- ES modules allowed in the web app. Tests run in node.
- Keep UI text in English, short and plain.
