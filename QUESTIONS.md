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
   When set, it is asked at start and again when the app comes back from the
   background. Backups deliberately exclude the PIN.
10. **Excel export** has two sheets: Transactions (styled, with SUM formulas) and
    Accounts (SUMIF formulas that stay live when you edit the data).
11. **PDF export** uses Helvetica because only Jost woff2 is available and jsPDF
    needs TTF to embed a custom font (the prompt allowed this fallback).
12. **Backup/restore** uses the native file share on Android (Filesystem + Share)
    and a normal file download/picker in a browser.
13. **Bottom action buttons**: INCOME opens the form in income mode, EXPENSE in
    expense mode; there is no second type switch inside the form - a big bar in the
    dashboard's green/red shows the type instead. The type cannot be changed when
    editing an existing entry.
14. **Build environment**: this PC had no toolchain at all. I installed Node.js LTS,
    Git, JDK 17 and Android SDK (platforms 37.0 + 34, build-tools 34.0.0). Capacitor 9's
    plugins need **JDK 21** for Gradle, so JDK 21 is installed too and the build uses it
    (`JAVA_HOME=C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot`).
15. **App name**: the Android launcher label is "Hisabuna Kitabuna". The name at the
    top of the main screen is a separate, customizable setting (default
    "Hisabuna Kitabuna", tap the header to change it); the same name is used in the
    drawer, lock screen and PDF/Excel headers.
16. **Balance block**: dark segment = spent share, lime segment = left share, digits
    recolour at the boundary, SPENT %/LEFT % sit in the top corners, OUT/IN + amounts
    at the bottom (per the later layout requests).
17. **Accounts**: Cash is the default account and always exists. Every other name is
    the user's own - add, rename or delete it from the Accounts sheet (tap the balance
    digits or Settings > Money > Accounts). Renaming updates that account's
    transactions; deleting moves them to Cash. Names used by older data are kept.
