# Hisabuna Kitabuna (Cashbook)

An offline, ad-free expense tracker for Android with two separate ledgers: a
cashbook and a Liabilities & Receivables book. Plain HTML/CSS/vanilla JS inside a
Capacitor shell; all data stays in IndexedDB on the device. Currency is PKR in
whole rupees.

## Features

- **Cashbook** — balance, IN, OUT, spent/left %, history with ALL / DAY / WEEK /
  MONTH / YEAR, add / edit / delete with long-press.
- **Liabilities & Receivables** — its own dashboard, partial and full
  settlements, statuses, due/overdue chips, settlement history. A settlement is
  the only thing that touches the cashbook balance.
- **Sorting** — date & time, amount, type, payment status, account, category,
  due date and name. Newest first by default; sorting never changes a record.
- **Accounts** – Cash plus user-named accounts (bank/wallet). The balance card
  opens a read-only breakdown with a derived "Left" per account; Sidebar →
  Accounts adds, renames and deletes. Sidebar → Transfer moves money between
  accounts without counting as income or expense.
- **Quick Add** – one popup for Expense, Income, Payable, Receivable and Record
  Payment, plus a 1×1 home-screen Quick Add widget that opens the same sheet.
- **Reminders** — due-date alarms and a daily "Today's transactions saved?"
  check-in (at most three hourly nudges), through AlarmManager. No push service,
  no network.
- **Reports** — monthly comparison, PDF and Excel export (live formulas) for a
  chosen From/To date range, then Save to Files (`Documents/Hisabuna Kitabuna`)
  or Share. Each month's report is also saved automatically as
  `Report-YYYY-MM.pdf` on the last evening of the month, with catch-up for
  missed months and late entries.
- **Backup & restore** — one JSON file; restore replaces everything.
- **PIN lock** — salted hash only.
- **Themes** — light and dark; PDF and Excel are always light.
- **Fully offline** — the CSP meta tag blocks every remote origin.

## Screenshots

| Cashbook | Liabilities & Receivables |
| --- | --- |
| ![Cashbook](tests/screens/flow.png) | ![L&R](tests/screens/screen-debts-sorted.png) |

| Sort | Accounts (read-only) |
| --- | --- |
| ![Sort](tests/screens/screen-sort-sheet.png) | ![Accounts](tests/screens/sheet-accounts-readonly.png) |

## Run in a browser

```bash
npm install
node scripts/serve.cjs          # http://localhost:8787
```

Native-only pieces (notifications, back button) are no-ops in a browser; report
exports fall back to a normal browser download. The web build is for development
and preview only.

## Build the Android app

Requirements: JDK 21, Android SDK (`ANDROID_HOME` set).

```bash
npm install
npx cap sync android
cd android
./gradlew assembleDebug         # app/build/outputs/apk/debug/app-debug.apk
```

Release signing reads `android/keystore.properties`, which is **not** in this
repository:

```properties
storeFile=../release/cashbook-release.keystore
storePassword=...
keyAlias=cashbook
keyPassword=...
```

Then `./gradlew assembleRelease`. Android only installs an update over an
existing app when it is signed with the same key, so keep your keystore safe.

## Tests

```bash
npm test                        # unit tests (node --test)
```

Browser scenarios drive Chrome over the DevTools protocol against the dev
server and save screenshots to `tests/screens/`:

```bash
node scripts/serve.cjs          # terminal 1
node scripts/cdp.cjs sort       # terminal 2
```

Scenarios: `smoke`, `sections`, `flow`, `categories`, `accounts`, `left`,
`exports`, `debts`, `duechips`, `drawer`, `searchall`, `sort`, `hold`,
`checkin`, `quickadd`, `widget`, `transfer`, `autoreport`, `screens`, `offline`.
They print their results as JSON; they are a development aid, not a pass/fail
gate.

## Project layout

```
www/          the app: index.html, css tokens, js modules, vendor libs, fonts
android/      Capacitor Android project (generated assets are not committed)
scripts/      dev server, browser scenarios, vendor copy
tests/        unit tests and screenshots
```

`AGENTS.md` and `TASKS.md` are development notes for this project, not part of
the app.

## Data and privacy

Transactions, categories, debts and settings never leave the phone. There is no
analytics, no account and no network code; exported files (backup, PDF, Excel)
leave the device only when you save or share them.
