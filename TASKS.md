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
- [ ] 12. Android shell (Capacitor, back button, relock, icon)

## Release
- [ ] Debug APK -> release/Cashbook-debug.apk
- [ ] Signed release APK -> release/Cashbook.apk (+ KEYSTORE_INFO.txt)
- [ ] Verify APK (exists, size, no INTERNET permission)
- [ ] Final report + QUESTIONS.md
