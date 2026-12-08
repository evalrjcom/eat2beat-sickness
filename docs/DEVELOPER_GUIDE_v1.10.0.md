# Eat2Beat Sickness v1.10.0 — Developer Guide

## Architecture
Plain browser JavaScript: no frameworks, no build step, no dependencies. Four scripts load in order:

1. `js/eat2beat-i18n_v1.10.0.js` → `window.E2B_I18N`: `t(key, vars)`, `setLocale(code, ui)`, `lang()`, `EN_KEYS`.
   - English strings are built in.
   - Lookup order is active locale → English → the key itself.
   - `setLocale` only accepts string values for known keys, so a bad locale file can't add keys or break the UI.
2. `js/eat2beat-data_v1.10.0.js` → `window.E2B_DATA_FACTORY.build(foodsJson, recipesJson, locale)`.
   - Holds the static definitions: systems, categories, occasions, cautions, illnesses and aisles.
   - Validates every JSON row: id regex, known category, `ARMDI` systems, de-duplication.
   - Overlays translations and returns a frozen dataset.
3. `js/eat2beat-core_v1.10.0.js` → `window.E2B_CORE_FACTORY(D)`.
   - Pure logic with no DOM access, so the tests run it in Node via `vm`.
4. `js/eat2beat_v1.10.0.js` → the UI.
   - Async boot, hash router (`#today`, `#foods`, `#plan`, `#prevent`, `#more`; the v1.x links `#illness` and `#systems` map to `#prevent`).
   - One `<dialog>` bottom sheet.

### Data on demand
| File | Contents |
|---|---|
| `data/foods_v1.10.0.json` | `{version, rows: [[id, name, category, "ARMDI", note, cautions[], aliases[]], …]}`; aliases are ingredient-label synonyms for matching |
| `data/recipes_v1.10.0.json` | `{version, recipes: [{id, name, occ[], minutes, ingredients[foodId], steps[]}]}` |
| `data/i18n_es_v1.10.0.json`, `data/i18n_zh_v1.10.0.json` | `{ui: {...}, data: {categories, occasions, aisles, cautions, systems, foods: {id: [name, note]}, illnesses: {id: {name, summary, habits[], keyNotes[]}}, recipes: {id: [name, steps[]]}}}` |

How the files are loaded:
- Boot fetches foods and recipes, plus the locale file when the language isn't English.
- Each fetch has a 10 s timeout and a 3 MB cap.
- A failed load shows a retry card. A missing locale falls back to English.
- `index.html` preloads the foods file. `sw.js` precaches all four data files, so the app works offline after one visit.

The locale files are **generated**: edit `tools/i18n/<lang>.py`, then run `python3 tools/i18n/build_i18n_v1.10.0.py`. The script fails if any food, recipe, note or step count is missing.

### Store (schema 2, `localStorage['e2b.v2']`)
```json
{ "schema": 2, "active": "p1", "order": ["p1"],
  "profiles": { "p1": { "name": "Me", "favorites": [], "focus": [], "family": [],
                        "log": { "YYYY-MM-DD": { "b": [], "s1": [], "l": [], "s2": [], "d": [] } },
                        "week": null,
                        "fast": { "mode": "off", "start": "10:00", "hours": 8, "days": [0,1,2,3,4,5,6] } } },
  "shared": { "templates": [{ "id": "t…", "name": "", "foods": [] }],
              "grocery": { "checked": [], "extra": [{ "id": "x…", "text": "", "done": false }], "scope": "me" } },
  "settings": { "lang": "en", "nudgeHour": 15, "reminders": { "enabled": false, "times": { "b": "08:00", … } } } }
```

**Migration.** On first run, the v1 key `e2b.state` (`{favorites, focus, log}`) becomes profile `p1`, and the new store is written immediately. The old key is left in place, so downgrading is safe.

**Sanitizing.** `sanitizeStore()` runs on every load, cross-tab `storage` event and import. It enforces:

| Field | Rule |
|---|---|
| Profile ids | `/^p[a-z0-9]{1,15}$/`, at most 8 profiles |
| Template ids | `^t…`, at most 50 templates of 15 foods each |
| Grocery extra ids | `^x…`, at most 100 items |
| Food and illness ids | known only, de-duplicated |
| Date keys | real calendar dates, at most 730 days; each meal capped at 25 foods |
| Text | at most 24 characters for names, 60 for items, control characters stripped |
| Times | must match `HH:MM` |
| Language | `en`, `es` or `zh` |
| Grocery `done` | strict boolean |
| `fast` *(v1.3.0)* | `mode` ∈ `off`/`breakfast`/`lunch`; `start` `HH:MM`; `hours` integer 6–12; `days` unique integers 0–6 (JS `getDay`), sorted; no days → `off` |
| Day `need` *(v1.3.0)* | integer 3 or 4 only; anything else is dropped (= 5) |

- Unknown keys, including `__proto__`, are dropped.
- Unparseable JSON is copied to `<key>.corrupt` before defaults load.

**Imports** accept both v1.2 backups (`{app, store}`) and v1.0/1.1 backups (`{app, state}`). The file limit is 4 MB, followed by a confirm prompt.

### Bottom sheet & history
- Opening a sheet pushes `{e2bSheet:true}` onto history. Every close path ends in `closeSheet(then?)` → `history.back()` → `popstate` → `finishClose()`.
- *(v1.2.0)* `finishClose()` now runs cleanup synchronously and guards it with `closeHandled`. The native `close` event is queued as a task, so a sheet opened in that gap used to have its new body wiped when the late event arrived.
- Code that navigates or opens another sheet after closing must pass that action as `then`.

### Fast picker (v1.2.0)
`openPicker(cfg)` creates every row **once** per opening and keeps them in a `Map id → buttons` (a food can appear in both *Recent* and *All*).
- **Search/filter:** re-ordering moves the existing nodes through a `DocumentFragment` (`append` moves rather than clones). Search is debounced with `requestAnimationFrame`.
- **Tap:** only that food's buttons are updated, via `setRowSelected`.
- **Sort order:** favorites, then the number of today's missing systems a food fills, then total systems, then name.

The same picker serves meals and the template builder.

### Planner
`planDay({favorites, focus, rand, avoidCautions, existing, penalize})` is a greedy weighted set cover, followed by meal placement in most-constrained-first order.
- `existing` makes it complete a partly logged day.
- `penalize` (a `Set`) lowers the score of foods used elsewhere in the week.

`planWeek({start, log, favorites, focus})` runs `planDay` for 7 calendar days. Each day seeds `existing` from the log, and `penalize` grows with the foods already chosen, so the week rotates foods (the tests require at least 20 distinct).

`effectiveFocus(profile)` = `focus ∪ family`.

### Fasting schedule (v1.3.0)
`FAST_SPEC` defines each mode's active occasions and start range:

| Mode | Active occasions | Skipped | First-meal range | Default |
|---|---|---|---|---|
| `breakfast` | b, l, s2, d | s1 | 08:00–12:00 | 10:00 |
| `lunch` | l, s2, d | b, s1 | 11:00–15:00 | 12:30 |

`fastingFor(fast, key)` returns `null` when the mode is off or `key`'s weekday isn't selected. Otherwise it returns `{mode, occasions, skipped, times, start, end, startMin, endMin, hours, fastHours}`:
- The start is clamped to the mode's range, and the window is trimmed so it ends by 22:00 (`LATEST_END`), which keeps the fast at 12–18 h.
- Meal times sit on a 15-minute grid: the first at the start, the middle ones at 35%/62% (4 meals) or 50% (3 meals) of the window, dinner 45 min before the end. They are strictly increasing; the tests sweep every start and length.

Related helpers: `activeOccasions(fast, key)`, `needFor(fast, key)`, and `fastStatus(fast, now)` → `{state: 'before'|'open'|'after', minutes, sched}`.

**Scoring.** A day object may carry `need` (3 or 4). `scoreDay` sets `complete = foods ≥ 5 && systems = 5 && occasions ≥ need`. The UI stamps `need` in `addFood()` (and for today when the schedule changes), so history is never re-scored when the schedule is edited later.

**Planner.** `planDay({occasions})` filters the pool to foods that fit an active occasion and only assigns and fills active occasions. `planWeek({fast})` passes each day's active occasions and sets `need` on fasting days. Not passing them gives v1.2.0 behaviour.

**Calendar.** `buildICS({fast})` emits normal-day events with `BYDAY` set to the non-fasting weekdays, and `eat2beat-fast-*` events (active meals plus `fast-close`) with `BYDAY` set to the fasting weekdays. When a set covers all 7 days it uses `FREQ=DAILY`. Each set's `DTSTART` is moved to its first matching date, because RFC 5545 requires DTSTART to be an occurrence.

### Fasting streak, fluids and weekly summary (v1.4.0)
- **Day fields:** `water` and `tea` (integers 1–`MAX_FLUID` = 30) and `out` (`1` = ate outside the window; only kept when the day has food). A day may hold only `water`/`tea`; `addFood()` therefore decides "new day" by *has food*, not *exists*, so the fasting `need` is still stamped on the first meal.
- `windowKept(day)` = has food and not `out`. `fastAdherence(fast, log, tKey, todayOpen)` walks back (≤ 400 days) over scheduled fasting days only; non-fasting days neither add nor break the streak, and today is skipped while `todayOpen`. It returns `{streak, scheduled7, kept7}`. Which past days count as fasting days comes from the *current* schedule.
- `fluidStats(log, from, to)` averages over days where water or tea was logged.
- `weeklySummary(log, fast, favorites, endKey, todayOpen)`: 7 days ending at `endKey` using `rangeStats`, `weeklyVariety`, `fastAdherence` and `fluidStats`. `weakest` is the least-covered system (null when every system was covered on every logged day); `suggest` is up to 4 foods supporting it that weren't eaten that week (favorites first, then more systems, never alcohol).
- UI: window streak + "ate outside my window" toggle on the fasting card, water & tea card on Today, summary card on Today on Sundays and under More. "Add to grocery list" appends names to the shared extras (max 100, no duplicates).

### Accessibility and data safety (v1.10.0)
Palette contrast is enforced by a unit test that parses `css/eat2beat_v*.css` (text ≥ 4.5:1, indicators ≥ 3:1, light and dark): change a colour variable or a `.hm-cell.lN` colour and it tells you which pair fell below AA. `storageBanner()` shows while `storageOk` is false (a failed `setItem` or blocked storage). `readRaw()` keeps unparseable saved data in `corruptMem` and under `e2b.v2.corrupt` (or the legacy key); `recoveryCard()` offers it for download or deletion and survives reloads until dismissed.

### QR code (v1.9.0)
`js/eat2beat-qr_v1.10.0.js` → `E2B_QR.encode(text)` returns `{size, version, ecl, mask, modules[y][x]}` or `null` (empty / not a string / over 271 UTF-8 bytes). Byte mode; level M when it fits, else L; versions 1–10; all 8 masks scored with the four ISO penalty rules. `showScheduleQR()` in the UI draws it as a single SVG `<path>` (created with `createElementNS`, attributes only, so no inline style and no innerHTML) with a 4-module quiet zone on a white rect. Verification: `python3 tools/qr_verify_v1.10.0.py` (OpenCV, Aruco detector; the default OpenCV detector is flaky even on other generators' codes). Unit tests pin decoder-verified codes by hash; if you change the encoder on purpose, re-run the verifier before updating the hashes.

### Share a schedule (v1.8.0)
`encodePlan(fast)` → `p1.<b|l>.<HHMM>.<hours>.<days>[.<d>:<HHMM|->:<hours|->_…]` or `null` when off; ramp, log and profile data are never included. `decodePlan(tok)` is strict (length ≤120, one anchored regex, explicit range checks, duplicates rejected) and returns a `sanitizeFast` result or `null`. The UI handles `#plan=<token>` in `route()`: decode, `history.replaceState` to `#more`, then an import sheet; applying keeps the profile's own `ramp`. Links are plain hash fragments, so the service worker and CSP need no changes. The QR code is in v1.10.0.

### Per-day windows and calendar freshness (v1.7.0)
`fast.over = { [0..6]: { start?: 'HH:MM', hours?: 6..12 } }`, validated in `sanitizeFast` (own keys only, empty entries dropped). `fastingFor` applies the weekday's override before clamping to the mode's start range and `LATEST_END`; a day with `over.hours` skips `rampFor`; the result carries `custom`. `fastSig(fast)` fingerprints the calendar-relevant schedule (mode + each weekday's window, ramp ignored); `settings.calSig[profileId]` stores the fingerprint of the last saved file, and the UI shows the update prompt when they differ. `buildICS` groups fasting weekdays by identical window; the largest group keeps the original UIDs, others get `-g2`, `-g3`. Changing mode resets `over`.

### Fasting overlay (v1.6.0)
`fastDayStatus(fast, log, key, ctx)` → `'kept' | 'missed' | 'pending' | null`, with `ctx = {today, todayOpen, first}`. `null` for non-fasting days, future days and days before the earliest logged date; `pending` for today while its window is open; otherwise `windowKept(log[key])`. `monthGrid()` fills `cell.fast` when given a schedule; the UI adds `.fk`/`.fm` classes, a CSS glyph and an `aria-label` suffix. Judged against the current schedule, like the streak.

### Ramp-up (v1.5.0)
`fast.ramp = {start: 'YYYY-MM-DD'|null, from: 6–12, weeks: 2–4}`; `null` start = off. `rampFor(fast, key)` returns `{week, weeks, hours, target}` while the ramp is active, else `null` (off, not started, finished, or `from` ≤ target). The planned window is `from − round((from − target) × w / weeks)` for week index `w`, where `w = floor(daysBetween(start, key) / 7)`. `fastingFor()` uses that window (still capped at 22:00) and returns `ramp`. `buildICS()` strips the ramp: a recurring calendar rule cannot change weekly.

### Hot paths and the backup reminder (v1.4.1)
- `isComplete(day)` and `hasFood(day)` are allocation-free (a per-food system bitmask built once) and must always agree with `scoreDay(day).complete` / `.foods > 0`; the tests fuzz 4000 random days (invalid ids, `need`, duplicates) and compare `streak()` and `fastAdherence()` with the old algorithms. Use them in loops over many days; use `scoreDay` when you need the sets.
- `streak()` and `fastAdherence()` walk one `Date` cursor (`setDate(-1)`, calendar-safe) instead of `addDays()` per step.
- `save()` prunes only the active profile, and only when it holds more than 730 days.
- `setFluid()` replaces just the `.fluids` card and restores focus by `aria-label`; it falls back to `render()` when the Sunday summary or another tab/date is showing.
- **Backup reminder:** `settings.backup = {last, snooze}` (valid `YYYY-MM-DD` or `null`). `backupDue(store, tKey)` is true with ≥ 5 logged days across profiles, not snoozed past `tKey`, and either no backup or one ≥ 28 days old (a future-dated `last` is never due). `exportData()` stamps `last` before serialising and rolls it back on an `AbortError` from the share sheet.

### Other core functions
| Function | Notes |
|---|---|
| `weeklyVariety(log, k)` | Distinct foods and distinct **plant** foods in the 7 days ending at `k`. Seafood, poultry and dairy don't count as plants. Target 30. |
| `recentFoods(log, k, n)` | Newest day first, later meals first, distinct, 45-day lookback. |
| `nudgeFoods(day, favorites, n)` | Greedy cover of the missing systems. Favorites +6. Never a food already eaten that day, never alcohol. |
| `groceryGroups(ids)` | Aisle comes from `AISLE_OVERRIDE[id] ‖ CATEGORY_AISLE[cat]`. Groups are in `AISLE_ORDER`, names A–Z within each. |
| `matchRecipes({favorites, minSystems, onlyFav, occ})` | Ranked by favorite hits, then systems, then minutes. |
| `monthGrid(log, y, m)` | Monday-first cells. `rangeStats(log, from, to)` gives days, logged, complete, average systems, per-system counts, top foods and caution days; an inverted range returns empty. |
| `riskSummary(ill, log, k)` | Over 7 days: days on which all of the illness's systems were covered, per-system days, key foods eaten. |
| `matchIngredients(text)` | Strips `STOP_PHRASES` (lecithins and refined oils), then matches the longest keys first and consumes their spans so "olive oil" can't also match "olives". Latin keys need word boundaries and at least 3 characters (plurals are folded). CJK keys match as substrings and need at least 2 characters (大蒜). Keys come from the English name, the localized name and the aliases. |
| `buildICS({times, labels, body, now, fast})` | Without `fast`: 5 `VEVENT`s with `RRULE:FREQ=DAILY` and a `VALARM` at the event time. Uses floating local times (no TZID), so alarms follow the phone's clock. Text is escaped per RFC 5545, and lines are **folded at 75 UTF-8 octets** without splitting a code point. |

### Barcode scanning
| Input | Route |
|---|---|
| Camera | `BarcodeDetector` (EAN-13/8, UPC-A/E) on a `getUserMedia` stream, sampled every 250 ms. The stream's tracks are stopped on detection, on the stop button and when the sheet closes. |
| Photo | `createImageBitmap(file)` → `detect` → `close()`. |
| Typed digits | Validated as 8–14 digits. |

**Lookup.** `GET https://world.openfoodfacts.org/api/v2/product/<digits>.json?fields=…`
- `credentials:'omit'`, `cache:'no-store'`, 8 s timeout, 1 MB cap.
- Client-side rate limit of one lookup every 2 s.
- Product fields are type-checked and truncated, then rendered only through `textContent`.

The CSP's `connect-src` allows exactly this origin, and the service worker never intercepts cross-origin requests.

### Reminders: limits
Without a push server, the web platform can't schedule notifications reliably:
- the Notification Triggers API was abandoned,
- background timers are throttled or killed on mobile.

The app therefore offers two paths:
1. **The calendar `.ics` export** — the dependable path. The OS calendar fires the alarms.
2. **In-app reminders** — `setTimeout` to the next meal time and to the nudge hour. *(v1.3.0)* The next event is picked from today's and tomorrow's schedules, so fasting days use the shifted times, skip dropped meals and add a window-close alert; the nudge is suppressed outside the eating window. They are re-armed on `visibilitychange`, show through `registration.showNotification` when permission is granted, and fall back to a toast otherwise. `sw.js` handles `notificationclick` by focusing or opening a same-origin window.

A real push setup would need Web Push (VAPID keys plus a small server that stores subscriptions). That is out of scope for a static, no-backend app.

### Doctor report
`buildReport(days)` builds a DOM tree.
- **Print:** the tree is mounted in `#print-root`, and `@media print` hides everything else. It is removed on `afterprint`.
- **Download:** the tree's `outerHTML` is used. It is safe because every value went in through `textContent`. The page is self-contained, with an inline `<style>` and no scripts.

### Security checklist
- CSP: `default-src 'self'`; `script-src 'self'`; `style-src 'self'` (dynamic widths go through the CSSOM); `connect-src 'self' https://world.openfoodfacts.org`; `img-src`/`media-src` add `blob:`/`mediastream:` for the camera; `object-src 'none'`; `base-uri 'none'`; `form-action 'none'`.
- No `innerHTML`, `insertAdjacentHTML`, `eval` or `new Function` in the UI. A test enforces this.
- All user, translation and Open Food Facts text reaches the page through `textContent`.
- The service worker only handles same-origin GET requests. Navigation is network-first with a 4 s timeout, assets are cache-first, and opaque or redirected responses are never cached.

### CI
`.github/workflows/test.yml` runs on every push and pull request:
- **unit:** `node --check` on every script, JSON validation, then `tests/validate_v*.mjs` in 5 time zones (UTC, New York, Berlin, Lord Howe at +10:30/+11, Kiritimati at +14).
- **e2e:** Playwright/Chromium runs `tests/e2e_v*.py` against `python -m http.server`, with Open Food Facts mocked through `page.route`.

**To block merges on failure**, a repo admin must enable branch protection: Settings → Branches → rule for `main` → *Require status checks to pass* → select `unit (…)` and `e2e`.

### Running tests locally
```bash
node tests/validate_v1.10.0.mjs                    # 40 suites
TZ=Australia/Lord_Howe node tests/validate_v1.10.0.mjs
python3 -m http.server 8765 &                     # then:
python3 tests/e2e_v1.10.0.py http://localhost:8765/   # needs: pip install playwright && playwright install chromium
```

## Releasing a new version (keep every reference in sync)
1. Rename the versioned files:
   - `css/eat2beat_vX.css`
   - `js/eat2beat-{i18n,data,core}_vX.js` and `js/eat2beat_vX.js`
   - `data/{foods,recipes,i18n_es,i18n_zh}_vX.json`
   - `tests/validate_vX.mjs`, `tests/e2e_vX.py`
   - `tools/i18n/build_i18n_vX.py`
   - `docs/*_vX.md`
2. Bump the version string in:
   - every file header,
   - `VERSION` in the UI, `sw.js` and both test files,
   - `D.VERSION` in the data factory,
   - the `version` field of every JSON file,
   - the ICS `PRODID`,
   - the `<script>`/`<link>`/preload paths in `index.html` and its header comment,
   - the `DATA_FILES` and `localeFile` paths in the UI,
   - the `sw.js` precache list,
   - the README title and file table, the CHANGELOG entry, and the guide titles.
3. Run the unit tests. The first test fails if any HTML or data asset isn't precached, a precached file is missing, a version string is stale, or a file still references an older versioned filename.

## Data provenance
Food-to-system tags and illness links summarize Dr. Li's book and public talks, and all prose is original paraphrase. Recipes are original. To change a mapping, edit the JSON rows or `ILLNESSES`, then regenerate the locales; the tests check referential integrity and translation coverage.
