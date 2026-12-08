# Eat2Beat Sickness v1.10.0

[![tests](https://github.com/evalrjcom/eat2beat-sickness/actions/workflows/test.yml/badge.svg)](https://github.com/evalrjcom/eat2beat-sickness/actions/workflows/test.yml)

A mobile web app for **Dr. William W. Li's 5×5×5 framework** from *Eat to Beat Disease* (2019). It links 169 foods, 5 health defense systems, 13 preventable illnesses and 24 recipes. You can install it on your phone, and it works offline. Available in English, Spanish and Chinese.

> **5 defense systems × 5 foods a day × 5 meals & snacks**: Angiogenesis · Regeneration · Microbiome · DNA Protection · Immunity

## Features
- **Today:** log foods into five meals and snacks, with live 5×5×5 meters and streaks.
  - **Fast picker:** templates and your 10 most recent foods come first; rows are reused instead of rebuilt.
  - **Finish my day:** suggests only what's missing.
  - **Weekly variety score:** different plant foods in the last 7 days, toward 30.
  - **▦ QR code (v1.9.0):** show your shared schedule as a QR code for someone beside you to scan (in-repo encoder, no libraries).
  - **🔗 Share a schedule (v1.8.0):** send your fasting schedule as a link; the receiver previews it and confirms before anything changes.
  - **🗓 Per-day windows (v1.7.0):** a different first meal and/or window length on chosen weekdays, plus a one-tap updated calendar file after any schedule change.
  - **📈 Ramp-up (v1.5.0):** ease into your fasting window over 2–4 weeks, one step per week.
  - **💧 Water & tea log, 🔥 fasting window streak (v1.4.0):** per-day counters, and consecutive fasting days kept, with a one-tap "ate outside my window" mark.
  - **"Missing today" nudge:** from mid-afternoon, names the systems you haven't covered and offers three one-tap foods.
  - **⏳ Fasting schedule (v1.3.0):** delay breakfast (skip the morning snack) or delay lunch (skip breakfast and the morning snack), with a 6–12 h eating window on chosen weekdays. Today shows a live window countdown, greys skipped meals and counts 4 or 3 meals instead of 5; plans, reminders and the calendar file follow the schedule.
- **Foods:** search across 169 foods in any of the three languages, filter by system and category, and see "grand slam" foods that support 4–5 systems.
  - **Barcode / label scanning:** Android Chrome reads barcodes from the camera or a photo; any phone can type the digits or paste an ingredient list. Products are looked up on Open Food Facts, sending only the barcode, and ingredients are matched to the food list on the device.
- **Plan:**
  - **Week plan:** 7 complete days that rotate foods.
  - **Grocery list:** grouped by aisle, with check-off, extra items, a share button, and a household-wide option.
  - **Meal templates:** log a saved meal in one tap.
  - **Recipe matcher:** recipes covering 3 or more systems, filterable by your favorites and by meal.
- **Prevent:**
  - **Risk profile:** family-history conditions automatically become focus areas, each with a weekly summary.
  - Plus the 13 conditions and the 5 defense systems explained.
- **More:**
  - **Household:** up to 8 profiles, with shared templates and grocery list.
  - **Insights:** current and best streak, a month heatmap and per-system coverage.
  - **Doctor report:** a 30/90-day summary to print as PDF or download.
  - **📊 Weekly summary (v1.4.0):** last 7 days: complete days, variety, windows kept, water, and the weakest system with foods to fix it and a one-tap grocery add (shown on Today on Sundays).
  - **Reminders:** five daily alarms through a calendar file, plus in-app alerts.
  - **Language**, **backup / restore**, **install**.
- **Safety cautions (⚠︎):** warfarin/vitamin K, grapefruit interactions, mercury, alcohol, licorice, iodine, raw sprouts, caffeine and turmeric supplements.
- **Private by design:** data stays on the device. No accounts and no analytics. Strict CSP. The only outside request is the Open Food Facts lookup, and only when you ask for one.

## Run / deploy
It's a static site with no build step and no dependencies.

```bash
python3 -m http.server 8080          # open http://localhost:8080
node tests/validate_v1.10.0.mjs       # unit tests (Node 18+)
python3 tests/e2e_v1.10.0.py http://localhost:8080/   # browser tests (Playwright)
```

**GitHub Pages:** go to Settings → Pages → *Deploy from branch* → `main` / root. The app will be live at `https://evalrjcom.github.io/eat2beat-sickness/`.

**CI:** `.github/workflows/test.yml` runs the unit tests in 5 time zones and the browser tests on every push and pull request. To block merges on failure, turn on branch protection: Settings → Branches → `main` → *Require status checks to pass*.

## Layout
| File | Purpose |
|---|---|
| `index.html` | App shell, strict CSP |
| `css/eat2beat_v1.10.0.css` | Mobile-first styles plus print styles for the doctor report |
| `js/eat2beat-i18n_v1.10.0.js` | UI strings (English built in) |
| `js/eat2beat-data_v1.10.0.js` | Systems, illnesses, cautions, aisles; builds the dataset from the JSON files |
| `js/eat2beat-core_v1.10.0.js` | Pure logic: store and migration, scoring, planner, week plan, grocery, recipes, insights, label matching, calendar export |
| `js/eat2beat_v1.10.0.js` | UI |
| `data/foods_v1.10.0.json`, `data/recipes_v1.10.0.json` | Food list and recipes, loaded on demand and cached offline |
| `data/i18n_es_v1.10.0.json`, `data/i18n_zh_v1.10.0.json` | Spanish and Chinese (generated by `tools/i18n/build_i18n_v1.10.0.py`) |
| `sw.js` | Offline cache and notification clicks |
| `tests/validate_v1.10.0.mjs`, `tests/e2e_v1.10.0.py` | Unit and browser tests |
| `docs/USER_GUIDE_v1.10.0.md`, `docs/DEVELOPER_GUIDE_v1.10.0.md` | Guides |

## Known limits
- **Reminders:** a static web app can't schedule notifications reliably without a push server, so the calendar file is the dependable option. In-app alerts only fire while the app is open or was used recently.
- **Live barcode scanning** needs `BarcodeDetector`, which Android Chrome supports and iPhone Safari does not. On iPhone, type the barcode or paste the ingredients.

## Disclaimer
This is an independent educational project. It is not affiliated with or endorsed by Dr. Li or his publishers. The food-to-system tags summarize his framework and public talks; all wording and recipes here are original. **This app is not medical advice.** Talk to your clinician before major diet changes, especially if you are pregnant, take blood thinners or other medicines, or manage a chronic condition. Product data comes from [Open Food Facts](https://world.openfoodfacts.org) (ODbL).

See [CHANGELOG.md](CHANGELOG.md).
