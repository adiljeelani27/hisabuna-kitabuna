# TASKS

Build order. Tick an item only after its tests pass and it is committed.

## Setup
- [x] Project scaffold (folder layout, git, package.json)
- [x] Toolchain: Node.js LTS, JDK 17, Git, Android SDK 34 (platform 34, build-tools 34.0.0, platform-tools)
- [ ] Read CASHBOOK_REQUIREMENTS.md and design-reference.png (waiting for the files)

## Modules
- [ ] 1. Database + calculation module, with tests
- [ ] 2. Theme tokens (light & dark) + base components
- [ ] 3. Dashboard (balance block, tabs, history, empty state, period picker)
- [ ] 4. Add / Edit / Delete transaction + validation
- [ ] 5. Account breakdown sheet, search & filter, category quick-assign
- [ ] 6. Categories screen
- [ ] 7. Reports screen with 6-month comparison
- [ ] 8. PDF export (section 13)
- [ ] 9. Excel export (section 14) with live formulas
- [ ] 10. Backup and restore
- [ ] 11. PIN lock and Settings (theme switch)
- [ ] 12. Android shell (Capacitor, back button, relock, icon)

## Release
- [ ] Debug APK -> release/Cashbook-debug.apk
- [ ] Signed release APK -> release/Cashbook.apk (+ KEYSTORE_INFO.txt)
- [ ] Verify APK (exists, size, no INTERNET permission)
- [ ] Final report + QUESTIONS.md
