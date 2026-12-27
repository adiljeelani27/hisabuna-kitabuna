# TASKS

Build order. Tick an item only after its tests pass and it is committed.

## Setup
- [x] Project scaffold (folder layout, git, package.json)
- [x] Toolchain: Node.js LTS, JDK 17, Git, Android SDK 34 (platform 34, build-tools 34.0.0, platform-tools)
- [x] CASHBOOK_REQUIREMENTS.md and design-reference.png: not provided - built from the master prompt + the dashboard screenshot instead (see QUESTIONS.md)

## Modules
- [x] 1. Database + calculation module, with tests
- [x] 2. Theme tokens (light & dark) + base components
- [x] 3. Dashboard (balance block, tabs, history, empty state, period picker)
- [x] 4. Add / Edit / Delete transaction + validation
- [x] 5. Account breakdown sheet, search & filter, category quick-assign
- [x] 6. Categories screen
- [x] 7. Reports screen with 6-month comparison
- [x] 8. PDF export
- [x] 9. Excel export with live formulas
- [x] 10. Backup and restore
- [x] 11. PIN lock and Settings (theme switch)
- [x] 12. Android shell (Capacitor, back button, relock, icon)
- [x] 13. Liabilities & Receivables (separate dashboard, partial/full settlements,
      account movement only on payment, statuses, due/overdue, search and filters,
      settlement history, backup/restore) with `tests/debts.test.js` and the `debts`
      CDP scenario
- [x] 14. Due-date device reminders (native AlarmManager plugin, 9:00 AM default,
      settable time, per-type and per-record switches, reboot restore, tap-to-open)
- [ ] 15. On-device check of the reminders (permission prompt, test notification,
      tap opens the record) - waiting for an unlocked phone session. The new
      launcher icon is verified on the device home screen
      (`tests/screens/device-home.png`, `device-icon-zoom.png`): the whole mark
      sits inside the circular mask with a clear margin.
- [x] 16. Daily check-in (native DailyCheckin plugin, settable time, 6:00 PM
      default, three hourly notifications at most until "Yes, saved", reboot
      restore, in-app question on tap, Android-only settings status)
- [ ] 17. On-device check of the daily check-in (set a near time, confirm the
      notification, "Yes, saved", and the two hourly repeats) - same phone
      session as item 15.
- [x] 18. Liabilities & Receivables visual parity with the cashbook (small caps
      section row, 168px summary cards, name + grey date subtitle + plain
      signed amount rows, no HISTORY/NET row, two-line header for the long
      default section name; cashbook screen untouched)
- [x] 19. Sorting (Cashbook and L&R): every ledger is chronological by its own
      date, newest first, so settling or part-paying never moves a row. The
      header search button became a Sort button with one sheet of grouped
      choices - date/time, amount, type, payment status, account, plus category
      (cashbook) and due date/name (L&R). Choices combine with a date tie-break
      and never touch the stored records. Shared code in `calc.js`
      (`sortTransactions`), `debts.js` (`sortDebts`) and `screens/sort.js`;
      covered by tests and the `sort` CDP scenario.
- [x] 20. Balance-card Accounts sheet is read-only: names, balances and the
      all-time total only. Sidebar -> Accounts still adds, renames and deletes
      exactly as before, and both read the same balances.
- [x] 21. Payables/Receivables card amounts start slightly larger (26-32px) and
      shrink per card to fit, so a huge amount never clips.
- [x] 22. Text cleanup: helper/description lines removed across dashboard, L&R,
      categories, reports, settings, accounts and the sheets. Warnings and
      confirmations stay.
- [x] 23. Daily check-in wording: "Today's transactions saved?" with a single
      "Yes, Saved" action, in the notification and in the in-app sheet.
- [x] 24. Date-range PDF/Excel export: tapping PDF or Excel asks From/To in the
      system calendar (defaults follow the Reports period tab), validates the
      range, exports only those transactions plus accounts for the same range,
      then offers Share (Android share sheet) and Save to Files into the public
      `Documents/Hisabuna Kitabuna` folder via `FileSaverPlugin.saveToFolder`.
      Covered by unit tests and the `exports` CDP scenario.
- [x] 25. Default names: the app stays "Hisabuna Kitabuna", while the main
      ledger now starts as "Cashbook" (`DEFAULT_CASHBOOK_NAME`) instead of
      repeating the app name. Renaming in Settings still works.
- [x] 26. Phase 1 - "Left" per account in the Accounts sheet: derived on
      render from date/createdAt order (never stored); lime "Left Rs X" / red
      "Over by Rs X" pill plus muted "Last income X · Spent Y", or "No income
      yet"; all-time balances unchanged. Covered by `tests/calc.test.js` and
      the `left` CDP scenario.
- [x] 27. Phase 2 - Quick Add popup: one sheet with Expense, Income, Payable,
      Receivable and Record Payment tabs; only the chosen form shows; same
      validation, defaults and stores as the full forms; Record Payment lists
      open records by remaining amount and rejects overpayment; Cancel saves
      nothing; Saved toast closes. Covered by the `quickadd` CDP scenario.
- [x] 28. Phase 3 - Quick Add home-screen widget: 1x1 "Quick Add" widget with
      preview icon, Settings "Add Widget" through `AppWidgetManager.requestPinAppWidget`
      (Android 8+) with manual fallback steps, no extra permission, translucent
      QuickAddActivity opens only the Phase 2 Quick Add sheet over the home screen
      and closes after save/cancel. Covered by `tests/widget.test.js` and the
      `widget` CDP scenario; native build verified.
- [x] 29. Phase 4 - Account Transfer: drawer Transfer opens a form with amount,
      From and To account chips, date and note; amount must be a whole number
      above 0 and the two accounts must differ; a transfer is one transaction
      row (`type: 'transfer'`) that moves account balances and Left without
      counting in IN, OUT, Spent %, category totals or reports; history and
      search show "Transfer", tapping edits it, delete updates both sides;
      renaming/removing an account updates both sides; included in PDF, Excel
      (Transfers sheet and account formulas) and backup validation/restore.
      Covered by `tests/transfer.test.js` and the `transfer` CDP scenario.
- [x] 30. Phase 5 - Automatic monthly PDF: at 9:00 PM local time on the last
      day of each month (and on catch-up at app open/resume after downtime or
      late entries) the existing offline PDF export is saved as
      `Documents/Hisabuna Kitabuna/Report-YYYY-MM.pdf`; a month is fingerprinted
      from its transactions, categories, accounts and ledger name, so the same
      data is never saved twice and a late entry or edit rewrites that month's
      exact file through `saveToFolder({ overwrite: true })`. Android uses the
      `MonthlyReport` plugin, a `PendingIntent.getActivity` alarm to the hidden
      translucent `AutoReportActivity`, boot re-arm, and one stable notification
      per month after saving; no extra permission beyond existing notifications
      and exact alarms (storage only pre-Android 10 as before). Settings has the
      Monthly report section with Auto monthly PDF switch and Last auto report
      date. Covered by `tests/auto-report.test.js` and the `autoreport` CDP
      scenario; native debug/release builds verified.

- [x] 31. Quick Add review fixes: uses the provided mockups (floating rounded
      card, 2-column tabs plus lime Record Payment, formatted date, clean
      Record Payment list and settlement form); Quick Add removed from the
      three-line drawer menu; widget compact app-icon square (cream, green plus,
      red underline) with label below; returning from the widget syncs shared
      IndexedDB so new widget entries appear in the app. Covered by the
      `quickadd`/`widget` CDP scenarios and `tests/widget.test.js`.

## Release
- [x] Debug APK -> release/Cashbook-debug.apk
- [x] Signed release APK -> release/Cashbook.apk (+ KEYSTORE_INFO.txt)
- [x] Verify APK (exists, size, still no INTERNET permission; notification, boot and
      exact-alarm permissions present)
- [x] Final report + QUESTIONS.md
