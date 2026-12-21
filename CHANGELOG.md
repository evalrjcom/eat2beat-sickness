# Changelog — Eat2Beat Sickness

## v1.11.0 — 2026-12-21
UI/UX polish release. No data or setting changes.

### Changed
- **Daily progress ring** beside the three 5×5×5 meters: one glance shows how close the day is (✓ when complete, with a small pop animation).
- **Tighter header** (smaller title and padding) so more of the day fits on screen.
- **Active-tab pill** on the tab bar; press feedback on buttons, chips and tabs; stronger visible keyboard focus ring.
- Meal cards with food in them get a subtle brand-coloured border.
- Reduced-motion users still get no animation (existing rule covers the new ones).

## v1.10.1 — 2026-12-16
Audit release: runtime and network robustness. No new settings.

### Fixed
- **Midnight rollover.** An app left open past midnight kept showing yesterday's log, score and foods as "Today" until an interaction. A 30 s watcher now redraws when the date changes (never while a sheet is open; it catches up after the sheet closes) and re-arms reminders.
- **Capped streaming fetch.** `getJSON` buffered the whole body before checking the size cap. It now reads a stream and aborts once the cap is exceeded.
- **Barcode lookup race.** A slow older Open Food Facts reply could overwrite a newer lookup's results (or error). Replies are now sequence-checked.

### Audited, no change needed
- Sanitizers (hostile `__proto__`/`constructor` keys, 20k-day logs, huge arrays, deep nesting), label-matching speed, i18n key and placeholder parity (344 keys × es/zh), service worker.

## v1.10.0 — 2026-12-08
Audit and hardening release: accessibility and data safety. No new settings.

### Fixed (accessibility)
- **Heatmap day numbers were hard to read in light mode.** White numbers on the mid-green cells measured 2.2:1 and 3.1:1 (AA needs 4.5:1); they now use the normal text colour (7.5:1 and 5.3:1). Dark mode was already fine.
- **The "complete day" gold ring was nearly invisible on the bright green in dark mode** (1.4:1, needs 3:1); it is now a dark ring there. A complete day is also announced in the cell's accessible name, so the ring is not the only cue.
- The ✕ "window missed" glyph is no longer faded.

### Added (data safety)
- **A persistent warning when saving fails** (storage full or blocked). Before, a single toast appeared once and later entries were lost without any sign. The warning stays on Today and More and offers *Export backup*; it clears itself once saving works again.
- **Recovery for unreadable saved data.** If the saved data can't be parsed, the app still starts fresh, but now says so and offers *Download the unreadable copy* (it may be partly readable) or *Delete the copy*. Before, the copy was kept in storage with no way to reach it.
- Spanish and Chinese strings.

### Tests
- A CI-run contrast test parses the real CSS and checks the palette, heatmap numbers and the complete-day ring in both colour schemes; the e2e run repeats the heatmap check on computed styles in a real browser and covers the storage warning and the recovery card.


## v1.9.0 — 2026-12-08
### Added
- **QR code for a shared schedule** (More → Fasting → ▦ *Show QR code*): someone next to you can scan it with their phone camera to open the same preview-and-confirm import as the link. Always drawn dark on white (so it scans in dark mode), with an accessible label, the week summary underneath and a *Share link* button.
- **`js/eat2beat-qr_v1.9.0.js`**: an in-repo, dependency-free QR encoder (byte mode, levels M/L, versions 1–10, up to 271 bytes; the real share link is a version-6 code). It is drawn as one SVG path built with DOM calls, so the strict CSP and the no-innerHTML rule are unchanged.
- Spanish and Chinese strings.

### Verification
- Encoder output was decoded back to the exact text with OpenCV for strings of every length from 1 to 271 bytes plus UTF-8 (273/273); `tools/qr_verify_v1.9.0.py` repeats that check (not part of CI).
- Unit tests pin four decoder-verified codes by hash and check structure: size, finder and timing patterns, the dark module, and the BCH-protected format and version info (both copies), plus capacity limits and bad input.


## v1.8.1 — 2026-12-08
### Fixed
- **A sheet opened right after another closed could appear empty.** The dialog's `close` event is delivered as a queued task; if a new sheet had already been opened by then, the stale event cleared the new sheet's contents. The handler now ignores a `close` event while the dialog is open again. Found when the e2e check for shared-schedule links failed intermittently on CI; a regression check was added.


## v1.8.0 — 2026-12-08
### Added
- **Share your fasting schedule by link** (More → Fasting → 🔗 *Share my schedule*): uses the phone's share sheet or copies the text. The link carries only the schedule (mode, start, window length, days and any per-day windows). It never contains your food log, name, favourites or ramp-up.
- **Opening a shared link** shows what it contains and asks before changing anything. *Use this schedule* applies it to the active profile (keeping that profile's own ramp-up); *Cancel* changes nothing. The token is removed from the address bar straight away.
- Spanish and Chinese strings.

### Security
- The link format is a short text token (e.g. `p1.l.1230.8.1234560.6:1400:-`), not JSON or base64. It is matched against a strict pattern and every field is range-checked; anything malformed or out of range rejects the whole link. Nothing from a link is rendered as HTML.


## v1.7.0 — 2026-12-07
### Added
- **Per-day windows** (More → Fasting → *Different times on certain days*): give any fasting weekday its own first-meal time and/or window length, e.g. a later start at the weekend. "Default" follows the main settings.
  - Meal times, countdown, planner, reminders, window streak and month calendar all use that day's own window.
  - A day with its own window length is exempt from the ramp-up; a day with only its own start time still follows it.
  - A "🗓 Mon 12:30–20:30 · … · Sat 14:00–22:00" line summarises the week once any day is customised.
- **Updated calendar file in one tap:** once you've saved a calendar file, changing the schedule shows "Update calendar file" right in the fasting card. Calendar apps can't edit old events, so the prompt reminds you to delete the old Eat2Beat ones first.
- Spanish and Chinese strings.

### Changed
- The calendar file now writes one set of events per distinct window (weekdays that share a window share events). The most common window keeps the original event IDs, so a schedule without custom days produces the same file as before.
- Changing the fasting mode clears custom days (their times belong to the old mode's range).
- Windows are still kept inside the mode's start range and end by 22:00; a length that doesn't fit is shortened to whole hours.
- New data: `fast.over` (per-weekday overrides) and `settings.calSig` (per-profile fingerprint of the last saved calendar file). Both are validated on load; older backups import unchanged.


## v1.6.0 — 2026-12-08
### Added
- **Fasting history on the month calendar** (More → Insights): on fasting days each cell gets a ✓ (window kept) or ✕ (outside the window or nothing logged), plus a line "Fasting windows kept this month: k of s".
  - Uses the same rule as the window streak: food logged and not marked "ate outside my window".
  - Today shows nothing until its window has closed. Days before your first logged day, non-fasting days and future days aren't judged.
  - The marker is a glyph and is part of each cell's accessible name, so it doesn't rely on colour.
- Spanish and Chinese strings.

### Changed
- `monthGrid(log, year, month, fast?, today?, todayOpen?)` gains optional fasting arguments and cells carry `fast` (`'kept' | 'missed' | 'pending' | null`); new `fastDayStatus()`. Calls without the new arguments behave as before. Like the streak, past days are judged against the *current* schedule.


## v1.5.0 — 2026-12-07
### Added
- **Ramp-up plan** under *More → ⏳ Fasting schedule → Ease in gradually*: start with a wider eating window and tighten it one step per week to your target window.
  - Choose the starting window (up to 12 h) and how long to ease in (2–4 weeks). Example, 12 h → 8 h over 2 weeks: week 1 is 12 h, week 2 is 10 h, then 8 h.
  - Today's fasting card and the settings card show the current week, the window and the target; the status line and the meal times follow the ramp.
  - In-app reminders follow the weekly window. The calendar file can't change weekly, so it uses your target window (the card says so).
  - The 22:00 cap still applies, so a late first meal (delayed lunch) is trimmed in the widest weeks rather than overrunning.
  - Steps are counted in calendar days from the day you switch it on (DST-safe). Streaks and daily requirements (`need`) are unchanged.
- Spanish and Chinese strings.

### Changed
- `fast` gains `ramp = {start, from, weeks}` (validated; invalid values fall back to off). `fast.hours` now means the *target* window. New `rampFor(fast, key)`; `fastingFor()` returns `ramp` (or null). Older stores and backups load unchanged, with the ramp off.


## v1.4.1 — 2026-12-07
### Added
- **Backup reminder.** Everything lives on one phone, so Today shows a **💾 Back up your data** card when there are at least 5 logged days and no backup in the last 28 days (or ever).
  - **Export backup** from the card, or **Remind me in 14 days**.
  - *More → Your data* shows the last backup date.
  - The date is recorded when you export; if the phone's share sheet is cancelled, it is rolled back. The exported file carries its own date.
  - Stored as `settings.backup = {last, snooze}` (validated dates). Older stores and backups load unchanged.

### Changed (performance)
Measured with two years of logs on a 4×-throttled CPU:
- **Tapping + or − on water/tea: about 24 ms → 3 ms.** Only the water & tea card is redrawn (keyboard focus stays on the button); a full render only happens when something else on screen depends on the counters.
- **A full Today render: about 19 ms → 11 ms.**
  - `streak()`, `bestStreak()` and the window streak use allocation-free `isComplete()` / `hasFood()` checks and one date cursor instead of parsing a date string per step (a long fasting streak parsed about 800 dates per render).
  - `save()` no longer sorts every profile's 730 date keys on each save; it prunes the active profile only when it is over the cap.
- The new predicates are fuzz-tested against `scoreDay()` and the v1.4.0 streak algorithms.


## v1.4.0 — 2026-12-07
### Added
- **Fasting window streak:** the fasting card on Today shows consecutive fasting days kept and how many of this week's scheduled days were kept.
  - A scheduled day counts as kept once food is logged, unless you tap **I ate outside my window**.
  - Non-fasting days neither add nor break the streak, and today can't break it while its window is still open.
  - The streak uses the current schedule to decide which past days were fasting days.
- **💧 Water & tea log:** per-day counters (0–30) on Today, with a water goal of 8 glasses. A day can hold only water and tea. The doctor report shows the averages.
- **📊 Weekly summary:** shown on Today on Sundays and always under More. It covers the last 7 days:
  - complete 5×5×5 days, average systems per day and the variety score,
  - fasting windows kept and the streak,
  - water and tea averages,
  - the weakest defense system with up to four foods to fix it (favorites first, never alcohol, nothing already eaten that week) and a one-tap **Add to grocery list**.
- Doctor report: average water and tea, and the fasting-window result for the last 7 days.
- Spanish and Chinese strings for all of the above.

### Changed
- Days may now carry `water`, `tea` (integers 1–30) and `out` (1). `sanitizeStore()` validates them; a day with only water or tea is kept, and `out` is dropped when a day has no food. Older stores and backups load unchanged.
- `addFood()` decides whether a day is new by whether it has food, not whether it exists, so the fasting rule is still stamped on a day that only had water.
- Removing the last food of a day removes it only if no water or tea remains.


## v1.3.1 — 2026-12-07
### Fixed
- **Past days no longer change rule when edited.** `addFood()` re-stamped the fasting `need` on every add, so editing a 3-meal day after switching fasting off turned it into a 5-meal day and could break a streak. It now stamps only new days.
- **Stale week plan:** after changing the fasting schedule, the Plan tab warns that the plan was made under a different schedule and offers a re-plan.
- **Midnight rollover:** the live window status used the schedule captured when the card was drawn, so a tab left open overnight showed yesterday's window. It now uses today's.
- **Double reminders:** timers that fire a few ms early could trigger the same notification twice; events less than 1 s away are now treated as already fired.
- **Screen readers:** the window status is a `timer` role instead of a live region, so it is no longer announced every 30 s.
- **Hardening:** `fast.days` is capped at 14 entries before de-duplication, so a hostile backup can't force quadratic work.
- **Tests:** the stale-filename check now rejects any versioned filename other than the current one (it only knew 1.0 and 1.1).


## v1.3.0 — 2026-12-01
### Added
- **Fasting schedule (time-restricted eating), per person** under *More → ⏳ Fasting schedule*:
  - **Delayed breakfast:** first meal between 08:00 and 12:00 (default 10:00); the morning snack is skipped, leaving 4 eating occasions.
  - **Delayed lunch:** breakfast and the morning snack are skipped; the first meal is lunch, between 11:00 and 15:00 (default 12:30), leaving 3 eating occasions.
  - Eating window of 6–12 h, ending by 22:00 at the latest, so the overnight fast is 12–18 h. Longer fasts are deliberately not offered.
  - Choose the weekdays it applies to (for example weekdays only).
  - A preview of the meal times and skipped meals, and a safety caution (pregnancy or breastfeeding, under-18s, a history of eating disorders, insulin or other glucose-lowering medicine).
- **Today on a fasting day:**
  - A window card with a live status: *fasting until X*, *open until Y (time left)* or *closed*.
  - Skipped meals are greyed and marked *Skipped — fasting*, but you can still log into them.
  - Meal headers show the scheduled times.
  - The meals meter targets 4 or 3 instead of 5; the goal stays **5 foods across 5 systems**.
  - The "missing today" nudge only appears while the window is open, and its quick-add goes to an active meal.
- **Planner:** *Plan my day* and the week plan fill only active meals on fasting days and still produce complete 5×5×5 days. Fasting days in the week plan get a ⏳ badge.
- **Reminders and calendar:**
  - On fasting days, in-app reminders follow the shifted meal times, drop skipped meals and add a "window closes" alert.
  - No nudge fires while you're fasting.
  - The calendar file splits events by weekday (`RRULE:FREQ=WEEKLY;BYDAY=…`): normal-day meals on other days, and shifted meals plus a window-close alarm on fasting days.
- **Doctor report:** includes the fasting schedule.
- **Languages:** fasting strings in Spanish and Chinese.

### Changed
- `scoreDay()` treats a day as complete when it has 5 foods, all 5 systems and **at least `need`** eating occasions.
  - `need` is stored on the day (3 or 4) when food is logged on a fasting day.
  - Earlier days keep the rule they were logged under, so changing the schedule never rewrites streaks.
- `planDay({occasions})`, `planWeek({fast})`, `occasionForHour(h, active)` and `buildICS({fast})` take the new optional arguments. Without them they behave exactly as in v1.2.0.
- Store: profiles gain `fast`, and days may carry `need`. Both are validated by `sanitizeStore()`. Older stores and backups load unchanged (fasting off).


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
