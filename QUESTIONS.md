# QUESTIONS

The requirements document was not available, so these points were decided from the
master prompt and the dashboard screenshot. Each line says what I chose.

1. **CASHBOOK_REQUIREMENTS.md was never provided.** The project folder was empty.
   I built from the master prompt plus the dashboard screenshot you pasted.
   Screens, workflows, PDF/Excel layouts and dark-mode values are my best
   interpretation - if the original document says otherwise, tell me and I adjust.
2. **design-reference.png was never provided as a file.** I matched the dashboard
   screenshot you pasted in the chat (Jost font, cream/lime/dark panels, tab row,
   history rows, income/expense buttons, the round bubble on the right edge).
3. **Dark mode hex values** (the document's section 12 is missing): I kept the warm
   character - background #17150F, surface #23211A, cream text #F3E9D3, same lime
   #E5F489, lighter green #5FBF83 and red #E2705C for readable money colours.
4. **The round bubble** on the right of the balance block is treated as the account
   breakdown button (the prompt lists an "account breakdown sheet").
5. **Periods**: DAY = today, WEEK = Monday to Sunday (this week), MONTH = this month,
   YEAR = this year, ALL = everything. The period header shows the date range label
   (ALL TIME, THIS WEEK, DEC 2026, 2026 or the day).
6. **Percentages**: SPENT % = OUT / IN rounded, LEFT % = 100 - SPENT % with a floor
   of 0. When IN = 0 both percentages are hidden (matching your example rules).
7. **Negative balance** (expenses above income): the number shows a minus sign in
   front of the dark-panel part.
8. **Categories** are simple names, seeded with Salary, Groceries, Food & Dining,
   Utilities, Transport, Shopping, Health, Rent, Other and sorted by name. Users can
   add their own from the transaction sheet ("+ New") or the Categories screen, and
   rename any of them (including Other) by tapping the selected chip again.
   Deleting one never deletes transactions - they show as Uncategorized.
9. **PIN**: 4 digits, optional, stored only as a salted PBKDF2-SHA256 hash.
   When set, it is asked at start and again after the app has really been in the
   background. A late launch/resume event cannot re-ask right after a correct PIN
   (there is a 3-second grace), and only one PIN screen can exist at a time.
   Backups deliberately exclude the PIN.
10. **Excel export** has two sheets: Transactions (styled, with SUM formulas) and
    Accounts (SUMIF formulas that stay live when you edit the data).
11. **PDF export** uses Helvetica because only Jost woff2 is available and jsPDF
    needs TTF to embed a custom font (the prompt allowed this fallback).
12. **Backup/restore** saves straight into the phone's Downloads folder on Android
    through a small native `FileSaver` plugin (MediaStore.Downloads on Android 10+,
    public Downloads on older versions). No share sheet opens. In a browser it is a
    normal file download, and restore still uses a file picker. PDF and Excel
    exports use the same Downloads path.
13. **Bottom action buttons**: INCOME opens the form in income mode, EXPENSE in
    expense mode; there is no second type switch inside the form - a big bar in the
    dashboard's green/red shows the type instead. The type cannot be changed when
    editing an existing entry.
14. **Build environment**: this PC had no toolchain at all. I installed Node.js LTS,
    Git, JDK 17 and Android SDK (platforms 37.0 + 34, build-tools 34.0.0). Capacitor 9's
    plugins need **JDK 21** for Gradle, so JDK 21 is installed too and the build uses it
    (`JAVA_HOME=C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot`).
15. **Names**: the app is always "Hisabuna Kitabuna" - launcher label, drawer brand,
    document title and Settings > About - and no custom name changes it. The header
    name opens a two-option section menu (Cashbook / Liabilities & Receivables)
    instead of renaming. Both sections have their own name in Settings > Names
    (settings keys `appName` and `debtsName`, defaults "Hisabuna Kitabuna" and
    "Liabilities & Receivables"). The header shows the active section's name, the
    drawer entry follows the L&R name, and the Cashbook name is used in PDF/Excel
    headers. The PIN lock screen shows the fixed brand lockup (the logo with the
    one-line "hisabuna kitabuna" wordmark) on a cream surface in both themes,
    matching the opening-screen reference.
16. **Balance block**: dark segment = spent share, lime segment = left share, digits
    recolour at the boundary, SPENT %/LEFT % sit in the top corners, OUT/IN + amounts
    at the bottom (per the later layout requests). From 95% spent the remaining
    amount turns red as a warning (a light red on the dark panel, dark red on lime).
17. **Accounts**: Cash is the default account and always exists. Every other name is
    the user's own - add, rename or delete it from the Accounts sheet (tap the balance
    digits or Settings > Money > Accounts). Renaming updates that account's
    transactions; deleting moves them to Cash. Names used by older data are kept.
18. **App icon**: the supplied logo file (`assets/logo-wallet.svg` - cream #FAEED8
    ground, green/red rupee strokes beside a dark wallet with a lime card and coin)
    is the app identity, used exactly as drawn. The launcher icon now shows the
    **full lockup with the wordmark** (`tests/screens/icon-preview-lockup.png`):
    the mark at 70% of the icon, sized so every pixel of the mark and the
    "hisabuna kitabuna" wordmark sits inside the circular mask with a clear
    margin. The adaptive foreground is scaled to 0.50 of the 108dp canvas so the
    lockup's far corner stays inside Android's 66dp safe circle. The splash uses
    the same lockup larger. The adaptive-icon background is the cream #FAEED8 so
    the dark wallet stays visible. Icons and splashes are generated by
    `scripts/make-assets.cjs` (headless Chrome, offline) from the SVG; previews
    are in `tests/screens/icon-preview.png`, `icon-preview-square.png`,
    `icon-preview-adaptive.png`, `icon-preview-lockup.png` and
    `splash-preview.png`. The notification status icon is the white ledger glyph
    `ic_stat_cashbook.xml`.
19. **Liabilities & Receivables** is a separate screen behind the drawer entry
    "Liabilities & Receivables" (between Accounts and Settings). It has its own
    `debts` store and never appears on the dashboard: outstanding money is not in
    the balance. A record is one person/obligation with the settlements embedded in
    it, so each payment is both history on the record and one normal transaction
    (`debtId` + `settlementId`) linked to it. Creating or editing a record writes no
    transaction, so balances do not move until money actually does.
20. **Settlement categories**: the first payment/receipt creates a normal category
    named "Debt Repayment" (payable, expense) or "Loan Recovery" (receivable, income)
    and reuses it by name on the same side afterwards, so reports and exports can
    separate loan money from business money. The categories can be renamed like any
    other; the next settlement would then create the name again.
21. **Settled records stay**: reaching a zero remaining amount only changes the
    status (Paid / Received). History is never deleted. Deleting a record asks first
    and removes the account transactions its settlements created, so no orphan money
    movement is left behind. Undoing a single payment removes just its transaction.
22. **Reminders** are local only: a small native plugin (`RemindersPlugin` +
    `ReminderScheduler` + `ReminderReceiver` + `BootReceiver`) uses AlarmManager, so
    they fire with the app closed. Default 9:00 AM, changeable in Settings; per-type
    and per-record switches; one alarm per day for the due date plus 7 overdue days
    (8 in total). A time already past today is skipped instead of firing late, and
    the notification id is stable per record so rescheduling replaces rather than
    duplicates it. Android battery saver can delay an alarm, and a force-stop by the
    user cancels alarms until the app is opened again.
23. **Backups now include debts** (with their settlement history). Old backups
    without a `debts` section still restore; debts are validated when present.
24. **Sharing the APK**: `release/Cashbook.apk` is a release build signed with the
    project keystore using the v2 + v3 signature schemes, not debuggable, and it
    asks for no internet permission. Android still shows "Allow from this source"
    the first time any APK is installed from Files/WhatsApp/Chrome, and Play
    Protect may scan it - those are system protections for anything shared
    outside the Play Store and cannot be removed from the APK. The keystore,
    `keystore.properties` and `KEYSTORE_INFO.txt` are kept out of git so nobody
    else can sign a fake update.
25. **Sheets** close when the empty backdrop is tapped, just like the Android back
    button. A confirm or name prompt dismissed that way counts as Cancel, so nothing
    is saved or deleted.
26. **L&R look and lists**: the two summary panels use the balance-block colours -
    dark = payables, lime = receivables - and show the remaining total plus a pending
    count. The tabs are All, Payables and Receivables: All mixes both sides in one
    due-date order and marks each row's amount as "payable" or "receivable", while a
    side tab shows only that ledger. The bottom bar always has two buttons, "- Payable"
    and "+ Receivable", like Income/Expense. Each row is one line: the name, a short
    status tag only when the record is partial or completed, the due-day chip, then
    the amount. The amount carries the side (- payable in red, + receivable in green),
    and a completed row shows its original amount in ink with a "Paid"/"Received"
    tag. The day chip is red when the due date is three days away or less (today and
    overdue included) and outlined further out; a record without a due date simply
    has no chip. A long press on a row reveals the same red delete button as the
    cashbook history; confirming removes the record, its payments and their account
    transactions. The summary amount is the sum of remaining amounts, not the
    original totals. There is no separate "Outstanding" filter: All already shows
    every record, partial ones included, and Completed isolates the settled ones.
27. **Drawer order**: Dashboard first, then the two ledgers under it, then
    Accounts, Categories, Search & filter, Reports and Settings. The ledger links
    always show the user's saved names, but stay hidden until Dashboard is tapped
    (each time the drawer opens the group starts closed). Picking a ledger opens it
    and closes the drawer. The header title still switches between the same two
    ledgers, so both routes stay available.
28. **Income vs expense categories**: every category belongs to one side. The
    Categories screen has separate Income and Expense sections, each with its own
    add box, and the transaction sheet only offers categories of the sheet's side;
    a new category created inside the sheet gets that side. Names may repeat across
    the two sides. Existing installs and old backups have no side on their
    categories, so it is inferred once from usage (a category used only by income
    is income, otherwise expense) and from the name for unused ones (Salary,
    Business, Income... become income). A category already used by both sides keeps
    its old transactions; only new entries are limited to its side.
29. **Text selection and PIN Cancel**: app text is not selectable, so a long
    press anywhere (dashboard, L&R, reports) behaves like a native app and never
    offers Copy/Share. Text fields keep normal editing. On the unlock PIN screen,
    Cancel closes the app - it never unlocks. A browser preview cannot close its
    tab, so there the PIN prompt simply reappears with a short note.
30. **Daily check-in**: the app asks once a day whether today's transactions are
    saved. A reminder fires at the chosen time (6:00 PM default), then one hour
    later and again one hour after that; three notifications at most, and any
    earlier confirmation stops the rest. "Yes, saved" is an action on the
    notification itself, so it can be answered without opening the app. Tapping
    the notification body opens the same question in a sheet after the PIN. The
    alarm queue is rebuilt on every app start and after a reboot, and the count
    is capped per day so reopening the app cannot add extra reminders. Settings
    shows today's status and a Mark saved button. Like due-date reminders, this
    is Android-only; the browser preview just stores the choice.
31. **Liabilities & Receivables matches the cashbook layout**: the big "Money
    owed" heading became the small bold uppercase row (Money owed / All time),
    the summary cards use the cashbook card height (168px), and each record row
    now has a large name, a small grey subtitle with the record date, the
    status/due chips and a plain signed amount (no "Rs" in rows; the cards keep
    it). The L&R header takes the largest size up to the cashbook size (26px)
    that fits on one line, and only wraps onto a second line at 22px when even
    that does not fit - so the long "Liabilities & Receivables" no longer
    shrinks to a thin 17px line. It re-fits after a rotation. The cashbook
    screen itself was not changed.
32. **Sorting is per session**: the chosen sort lives in memory only, so each
    launch starts on Newest First. Picking a sort applies instantly and the
    sheet closes; no record is rewritten. The same choice drives the cashbook
    dashboard, the search results and L&R (each ledger keeps its own). Rows tie
    on date and fall back to creation order, which is why marking a debt paid
    or part-paid keeps the row in place - the status is not part of the
    chronological order, only of the Payment Status sort. Category (cashbook)
    and Due date / Name (L&R) were added because they are the only other
    columns the app actually stores.
33. **Two Accounts sheets, one ledger**: the balance card opens a read-only
    copy (names, balances, all-time total). Sidebar -> Accounts keeps the
    management version with Add, Rename and Delete. Both read the same
    balances, so they cannot drift.
