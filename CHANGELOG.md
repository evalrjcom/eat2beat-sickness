# Changelog — Eat2Beat Sickness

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
