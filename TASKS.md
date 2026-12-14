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

## Release
- [x] Debug APK -> release/Cashbook-debug.apk
- [x] Signed release APK -> release/Cashbook.apk (+ KEYSTORE_INFO.txt)
- [x] Verify APK (exists, size, still no INTERNET permission; notification, boot and
      exact-alarm permissions present)
- [x] Final report + QUESTIONS.md
