# Changelog — Eat2Beat Sickness

## v1.2.0 — 2026-12-01
### Added
- **Weekly variety score:** different plant foods in the last 7 days, toward a goal of 30.
- **"Missing today" nudge:** after a configurable hour (15:00 by default), shows the uncovered systems and three one-tap foods (favorites first, never alcohol).
- **Recent foods and templates first in the picker.** Meals can be saved as templates and logged in one tap.
- **Plan tab:**
  - 7-day week plan that rotates foods, with per-day reshuffle and "log this day".
  - Grocery list grouped by aisle, with check-off, extra items, share or copy, and a me/household scope.
  - Templates manager.
  - Recipe matcher: 24 recipes covering 3+ systems, filtered by favorites and meal.
- **Risk profile:** family-history conditions automatically become focus areas, each with a weekly summary (days covered, per-system coverage, key foods eaten, foods to try).
- **Barcode and label logging:**
  - Camera or photo scanning through `BarcodeDetector` (Android Chrome), or typed digits.
  - Open Food Facts lookup that sends only the barcode, with an 8 s timeout, 1 MB cap and one lookup per 2 s.
  - Pasted ingredient labels matched on the device in English, Spanish or Chinese; additive fractions such as lecithins and refined oils are ignored.
- **Reminders:** a calendar file with 5 daily alarms (RFC 5545 escaping and line folding), optional in-app alerts, and `notificationclick` handling in the service worker.
- **Insights:** current and best streak, a month heatmap, and per-system coverage.
- **Doctor report:** a 30/90-day summary to print as PDF or download as a static HTML file.
- **Household mode:** up to 8 profiles, each with its own log, favorites, risk profile and week plan. Templates and the grocery list are shared. Profile switcher in the top bar.
- **Languages:** Spanish and Chinese (UI, foods, notes, conditions, systems, cautions, recipes), generated and coverage-checked by `tools/i18n/build_i18n_v1.2.0.py`.
- **CI:** GitHub Actions runs a syntax check, JSON validation, unit tests in 5 time zones and Playwright end-to-end tests on every push and pull request.

### Changed
- Food and recipe data moved to `data/*.json`. It is loaded on demand with a timeout, size cap and retry screen, preloaded, and precached for offline use. Every row is validated when the dataset is built.
- **Faster picker:** rows are built once per opening and reordered by moving the existing nodes; a tap updates only that food's rows.
- **New storage:** household store schema 2 under `e2b.v2`. The v1 `e2b.state` is migrated automatically and left in place. Backups now contain the whole household, and v1.x backups still import.
- **Tabs:** Today · Foods · Plan · Prevent · More. Systems moved into Prevent, and old `#illness`/`#systems` links still work.
- **CSP:** `connect-src` allows `https://world.openfoodfacts.org` only. `blob:` and `mediastream:` are allowed for the camera preview.

### Fixed
- **Sheet close race:** the native dialog `close` event is queued, so a sheet opened just after another closed could have its content wiped. Cleanup now runs synchronously and is guarded.
- **Chinese label matching:** two-character words such as 大蒜 (garlic) were ignored because of the 3-character minimum for match keys. CJK keys now need 2.
- **Test harness:** a failure no longer hides later failures (all suites run and CI exits non-zero), and comparisons across vm contexts use plain copies.

## v1.1.0 — 2026-12-01
### Fixed
- Android/browser **Back** now closes an open sheet instead of switching tabs behind the modal; Escape, ✕ and backdrop all consume the same history entry (no "dead" Back press, including after a reload).
- "Browse all … foods" from a system sheet raced `history.back()` and could bounce back; navigation now runs after the sheet closes.
- Chained sheets (food → illness) dropped the previous sheet's close callback.
- Food picker re-sorted after every tap, so rows jumped under the finger; order is now fixed until the search/filter changes and scroll position is kept.
- Corrupt saved data was silently overwritten on the next save; it is now preserved as `e2b.state.corrupt`.
- `localStorage.clear()` in another tab was ignored (stale state); cross-tab sync no longer re-renders underneath an open sheet.
- Importing a file with no `state` object wiped all data after one confirm; such files are now rejected. Import also clears stale plan/date.
- Meter `aria-label` read "7 of 5"; now clamped like the visible text.
- Sticky filter bar used a hard-coded 78 px header offset and slid under the real header; it is now measured.
- Service worker re-fetches navigations by URL (`fetch(req, init)` on a navigate-mode request throws in older WebKit/Firefox, which pinned users to the cached shell) and never caches opaque/redirected shells.
- Data: parsley gains its missing vitamin-K/warfarin caution; seaweed gains a new iodine caution.

### Improved
- **Finish my day:** the planner now reads what you've already logged and suggests only the missing systems, meals and foods (never re-suggests a logged food); the button hides once the day is complete.
- Search ignores accents, apostrophes and punctuation ("lions mane" → Lion's mane); haystacks are pre-normalised.
- Favorite lookups use a cached `Set` (was `Array.indexOf` inside sort comparators).
- Backup export uses the native share sheet on phones (iOS home-screen apps ignore `<a download>`).
- Toast when a new app version takes over.
- CSS fallbacks for `color-mix()` and `dvh`; background scroll lock while a sheet is open; plan rows stack on 320 px phones.
- Tests: 10 suites (+ 1,000 partial-day planner runs, safety-caution assertions).

## v1.0.0 — 2026-11-30
- Initial release: mobile-first PWA for Dr. William Li's 5×5×5 framework.
- 169 foods tagged across 5 defense systems; 13 preventable illnesses with key foods, evidence notes and habits.
- Today logger (5 occasions), 5×5×5 meters, streaks, 14-day history.
- Automatic day planner: greedy set cover across all five systems, occasion-aware placement, favorites/focus weighting, no unrequested alcohol.
- Safety caution flags (vitamin K/warfarin, grapefruit, mercury, alcohol, licorice, sprouts, caffeine, turmeric).
- Offline service worker, install support, light/dark mode, strict CSP, no innerHTML, validated import/export.
- Test suite: `tests/validate_v1.0.0.mjs`.
