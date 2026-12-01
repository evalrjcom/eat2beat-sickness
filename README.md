# Eat2Beat Sickness v1.1.0

A mobile web app for **Dr. William W. Li's 5×5×5 framework** from *Eat to Beat Disease* (2019). It has 169 foods, 5 health defense systems and 13 preventable illnesses, linked to each other. You can install it on your phone, and it works offline.

> **5 defense systems × 5 foods a day × 5 meals & snacks**: Angiogenesis · Regeneration · Microbiome · DNA Protection · Immunity

## Features
- **Today**: log foods into breakfast, two snacks, lunch and dinner. Live 5×5×5 meters show foods eaten, systems covered and meals used. Also: streaks, and day-by-day history navigation.
- **Plan / Finish my day**: builds a complete 5×5×5 day, or (if you've already logged some foods) suggests only what's missing. It prefers your favorites and your illness focus areas, never re-suggests what you've eaten, and never auto-suggests alcohol. Shuffle gives you variety.
- **Foods**: 169 foods. Search them, filter by system (AND logic) and category, or sort by "most systems". "Grand slam" badges mark foods that support 4–5 systems.
- **Prevent**: 13 preventable conditions (cancer, heart disease, stroke, type 2 diabetes, obesity, dementia, vision loss, autoimmune disease, infections, digestive disorders, mood, premature aging, poor circulation/wound healing). Each one shows its defense systems, key foods with short evidence notes, more supporting foods, and lifestyle habits. Add a condition to your focus to tune the planner.
- **Systems**: each defense system explained, including what happens when it runs too hot or too weak.
- **Safety cautions (⚠︎)**: warnings on foods that can interact with medicines or carry risks. Covers warfarin/vitamin K, grapefruit–drug interactions, mercury, alcohol, licorice, iodine (kelp/kombu), raw sprouts, caffeine and turmeric supplements.
- **Private by design**: data stays in `localStorage` on your device. There are no accounts, analytics or third-party requests. JSON export (native share sheet on phones) and import let you back up or move phones.
- **PWA**: installable, offline-first service worker, light/dark mode, safe-area aware, 44px touch targets, screen-reader labels.

## Run / deploy
It's a static site with no build step and no dependencies.

```bash
python3 -m http.server 8080        # then open http://localhost:8080 on your phone/LAN
node tests/validate_v1.1.0.mjs     # data + logic tests (Node 18+)
```

**GitHub Pages:** go to Settings → Pages → *Deploy from branch* → `main` / root. The app will be live at `https://evalrjcom.github.io/eat2beat-sickness/`. `.nojekyll` is included.

## Layout
| File | Purpose |
|---|---|
| `index.html` | App shell, strict CSP |
| `css/eat2beat_v1.1.0.css` | Mobile-first styles |
| `js/eat2beat-data_v1.1.0.js` | Foods, systems, illnesses, cautions |
| `js/eat2beat-core_v1.1.0.js` | Pure logic: dates, scoring, streaks, planner, state validation |
| `js/eat2beat_v1.1.0.js` | UI |
| `sw.js` | Offline cache (unversioned filename, versioned cache) |
| `tests/validate_v1.1.0.mjs` | Test suite |
| `docs/USER_GUIDE_v1.1.0.md`, `docs/DEVELOPER_GUIDE_v1.1.0.md` | Guides |

## Disclaimer
This is an independent educational project. It is not affiliated with or endorsed by Dr. Li or his publishers. The food-to-system tags summarize his framework and public talks, and all wording here is original. See the book for the full evidence. **This app is not medical advice.** Talk to your clinician before major diet changes, especially if you are pregnant, take blood thinners or other medicines, or manage a chronic condition.

See [CHANGELOG.md](CHANGELOG.md).
