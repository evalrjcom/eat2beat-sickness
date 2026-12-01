# Eat2Beat Sickness v1.1.0 — Developer Guide

## Architecture
The app uses plain browser JavaScript: no frameworks, no build step, no third-party origins. Three scripts load in order:
1. `js/eat2beat-data_v1.1.0.js` → `window.E2B_DATA` (frozen). Foods are compact rows: `[id, name, category, systems "ARMDI", note?, cautions?]`.
2. `js/eat2beat-core_v1.1.0.js` → `window.E2B_CORE`. This file is pure logic with no DOM access, so the tests can run it in Node with `vm`.
3. `js/eat2beat_v1.1.0.js` → UI. Hash router (`#today`, `#foods`, `#illness`, `#systems`, `#more`) plus one `<dialog>` bottom sheet.

### Bottom sheet & history (v1.1.0)
Opening a sheet pushes `{e2bSheet:true}` onto history. Every close path (✕, backdrop, Escape via `cancel`, the hardware Back button) goes through `closeSheet(then?)` → `history.back()` → `popstate` → `finishClose()`. Code that navigates after closing must pass the navigation as `then`, not call `go()` straight after, to avoid racing `history.back()`. On boot, a leftover sheet entry from a reload is neutralised with `replaceState`.

### State
`localStorage['e2b.state']` holds:

```json
{ "schema": 1, "favorites": ["walnuts"], "focus": ["heart"],
  "log": { "YYYY-MM-DD": { "b": [], "s1": [], "l": [], "s2": [], "d": [] } } }
```

`sanitizeState()` runs every time state is loaded, received from another tab (`storage` event), or imported. It:
- keeps only known food and illness IDs, de-duplicated,
- keeps only real calendar-date keys, which blocks `__proto__`-style keys,
- caps each meal at 25 items and history at 730 days.

Days with nothing logged are deleted. Unparseable saved JSON is copied to `e2b.state.corrupt` before defaults load (v1.1.0). Favorites are looked up through a cached `Set` that `save()` invalidates.

### Dates
Day keys use local time (`getFullYear/getMonth/getDate`), never `toISOString()`, which is UTC and would shift days. `addDays` moves by calendar day, so DST changes can't skip or repeat a day. `ui.dateKey = null` means "follow today", so the view updates if the app stays open past midnight (it re-renders on `visibilitychange`).

### Planner (`planDay`)
1. Score each eligible food: `2×systems + 6 favorite + 4 key food for a focus illness + 1 per focus system + jitter(0–3)`. Alcohol is excluded unless the user has favorited it.
2. Greedy weighted set cover until all 5 systems are covered.
   *(v1.1.0)* With `existing` (today's log), coverage, food count and used occasions are seeded from the log first, so only the missing pieces are added and logged foods are never re-suggested. A complete day returns empty slots.
3. Assign the chosen foods to meals, most-constrained first, using `CATEGORY_FIT`. Fill any empty meal with the best-scoring food that fits it, then top up to ≥5 foods. Cost is O(F·k) with F≈170.

The tests check 1,500 randomized plans for completeness, no duplicates, correct meal placement and no unrequested alcohol.

### Security
- CSP: `default-src 'self'`; no inline script or style. Dynamic styles go through the CSSOM.
- No `innerHTML` anywhere. All text uses `textContent` via the `h()` helper.
- Import limits: 2 MB maximum, a JSON parse guard, an `app:"eat2beat"` marker, then `sanitizeState`, then a confirmation prompt.
- The service worker only handles same-origin GET requests. Navigation is network-first with a 4 s timeout so updates arrive; assets are cache-first. Old `eat2beat-*` caches are deleted on activate.
- Exported blob URLs are revoked after use.

## Releasing a new version (keep every reference in sync)
1. Rename the versioned files: `css/eat2beat_vX.css`, `js/eat2beat-data_vX.js`, `js/eat2beat-core_vX.js`, `js/eat2beat_vX.js`, `tests/validate_vX.mjs`, `docs/*_vX.md`.
2. Update the version string in:
   - the header comments of each of those files,
   - `VERSION` in the UI and in `sw.js`,
   - the `VERSION` field in `E2B_DATA`,
   - the `<script>`/`<link>` paths in `index.html`, its header comment, and the precache list in `sw.js`,
   - the README title and file table, the `CHANGELOG.md` entry, and the guide titles.
3. Run `node tests/validate_vX.mjs`. The first test fails if any HTML asset isn't precached, any precached file is missing, or a version string is stale.

## Data provenance
Food-to-system tags and illness links summarize Dr. Li's book and public talks. All prose in the data file is original paraphrase. To change a mapping, edit `FOOD_ROWS` or `ILLNESSES`; the tests check referential integrity.
