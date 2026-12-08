// validate_v1.10.0.mjs — Eat2Beat Sickness v1.10.0 test suite.
// Run: node tests/validate_v1.10.0.mjs   (Node 18+, no dependencies)
// [v1.2.0] Loads the data/core factories with the on-demand JSON files, and covers
// the new features: store migration, variety, nudges, week plans, grocery, recipes,
// insights, risk summaries, label matching, calendar export and i18n coverage.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const VERSION = '1.10.0';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const json = (f) => JSON.parse(read(f));
const ctx = vm.createContext({});
for (const f of [`js/eat2beat-i18n_v${VERSION}.js`, `js/eat2beat-data_v${VERSION}.js`, `js/eat2beat-core_v${VERSION}.js`, `js/eat2beat-qr_v${VERSION}.js`]) {
  vm.runInContext(read(f), ctx, { filename: f });
}
const FOODS = json(`data/foods_v${VERSION}.json`), RECIPES = json(`data/recipes_v${VERSION}.json`);
const LOC = { es: json(`data/i18n_es_v${VERSION}.json`), zh: json(`data/i18n_zh_v${VERSION}.json`) };
const make = (loc) => { const D = ctx.E2B_DATA_FACTORY.build(FOODS, RECIPES, loc); return [D, ctx.E2B_CORE_FACTORY(D)]; };
const [D, C] = make(null);
let passed = 0, failed = 0;
// [v1.2.0] Run every test and report all failures (CI exits non-zero if any fail).
const test = (name, fn) => {
  try { fn(); passed++; console.log('  ✓', name); }
  catch (e) { failed++; console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 8).join('\n      ')); }
};
// vm-context arrays have a different Array.prototype, so compare plain JSON copies.
const deq = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg);
const lcg = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const FULL = { b: ['blueberries'], s1: ['walnuts'], l: ['salmon'], s2: ['dark-chocolate'], d: ['broccoli'] };

console.log(`Eat2Beat v${VERSION} tests (TZ=${process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone})`);

test('version strings agree across files; sw precaches every asset', () => {
  assert.equal(D.VERSION, VERSION);
  for (const f of [FOODS, RECIPES, LOC.es, LOC.zh]) assert.equal(f.version, VERSION);
  const files = ['index.html', 'sw.js', `js/eat2beat_v${VERSION}.js`, `js/eat2beat-core_v${VERSION}.js`, `js/eat2beat-i18n_v${VERSION}.js`,
    `css/eat2beat_v${VERSION}.css`, `docs/USER_GUIDE_v${VERSION}.md`, `docs/DEVELOPER_GUIDE_v${VERSION}.md`, 'README.md', 'CHANGELOG.md'];
  for (const f of files) assert.ok(read(f).includes(VERSION), f + ' missing version');
  for (const f of ['index.html', 'sw.js', `js/eat2beat_v${VERSION}.js`, 'README.md']) {
    // [v1.3.1] Any versioned filename other than the current one is stale (was hard-coded to 1.0/1.1).
    for (const m of read(f).matchAll(/_v(\d+\.\d+\.\d+)\.(js|css|json|md|mjs|py)/g)) assert.equal(m[1], VERSION, f + ' references a stale versioned file ' + m[0]);
  }
  const sw = read('sw.js'), html = read('index.html'), app = read(`js/eat2beat_v${VERSION}.js`);
  for (const m of html.matchAll(/(?:src|href)="((?:js|css|data)\/[^"]+)"/g)) assert.ok(sw.includes('./' + m[1]), 'sw.js does not precache ' + m[1]);
  for (const m of app.matchAll(/'(data\/[^']+\.json)'/g)) assert.ok(sw.includes('./' + m[1]), 'sw.js does not precache ' + m[1]);
  for (const l of ['es', 'zh']) assert.ok(sw.includes(`./data/i18n_${l}_v${VERSION}.json`));
  for (const m of sw.matchAll(/'\.\/([^']+\.(?:js|css|png|svg|webmanifest|html|json))'/g)) read(m[1]); // every precached file exists
});

test('CSP stays strict; only Open Food Facts is allowed off-origin', () => {
  const csp = read('index.html').match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp, /script-src 'self';/);
  assert.match(csp, /connect-src 'self' https:\/\/world\.openfoodfacts\.org;/);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(csp));
  const app = read(`js/eat2beat_v${VERSION}.js`);
  assert.ok(!/innerHTML\s*=|insertAdjacentHTML|document\.write|eval\(|new Function/.test(app), 'no HTML-string sinks in UI');
});

test('food ids unique, fields valid; data factory rejects bad rows', () => {
  const ids = new Set();
  for (const f of D.FOODS) {
    assert.match(f.id, /^[a-z0-9-]+$/);
    assert.ok(!ids.has(f.id), 'duplicate ' + f.id); ids.add(f.id);
    assert.ok(D.CATEGORIES[f.cat] && D.AISLES[f.aisle], f.id);
    assert.equal(new Set(f.sys).size, f.sys.length, 'dup system in ' + f.id);
    for (const c of f.cautions) assert.ok(D.CAUTIONS[c], 'bad caution ' + c);
  }
  assert.equal(D.FOODS.length, FOODS.rows.length);
  assert.ok(D.FOODS.length >= 150);
  const bad = { rows: [['ok-food', 'Ok', 'fruit', 'AD', '', [], []], ['<x>', 'X', 'fruit', 'A'], ['y', 'Y', 'nope', 'A'], ['z', 'Z', 'fruit', 'Q'], ['ok-food', 'Dup', 'fruit', 'A'], 'junk'] };
  deq(ctx.E2B_DATA_FACTORY.build(bad, null, null).FOODS.map((f) => f.id), ['ok-food']);
  assert.throws(() => ctx.E2B_DATA_FACTORY.build(null, null, null));
});

test('every system and occasion is reachable; illness key foods resolve', () => {
  for (const s of D.SYSTEM_ORDER) assert.ok(D.FOODS.filter((f) => f.sys.includes(s)).length >= 10, s);
  for (const o of C.OCC_IDS) assert.ok(D.FOODS.some((f) => C.fitsFor(f).includes(o)), o);
  for (const ill of D.ILLNESSES) {
    for (const [id] of ill.keyFoods) assert.ok(C.FOOD_BY_ID.has(id), ill.id + ' -> ' + id);
    assert.ok(C.foodsForIllness(ill, 12).length > 0);
  }
});

test('date helpers are local, rollover- and DST-safe', () => {
  assert.equal(C.addDays('2026-03-08', 1), '2026-03-09');
  assert.equal(C.addDays('2026-11-01', 1), '2026-11-02');
  assert.equal(C.addDays('2026-03-29', 1), '2026-03-30'); // EU DST start
  assert.equal(C.addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.addDays('2027-01-01', -1), '2026-12-31');
  for (let k = '2026-01-01', i = 0; i < 400; i++) { const n = C.addDays(k, 1); assert.equal(C.addDays(n, -1), k); k = n; }
  assert.equal(C.parseKey('2026-02-31'), null);
  assert.equal(C.parseKey('__proto__'), null);
  assert.equal(C.todayKey(), C.keyOf(new Date()));
});

test('planner always yields a complete 5x5x5 day (incl. partial days)', () => {
  const rand = lcg(42);
  for (const base of [{}, { favorites: ['walnuts', 'salmon', 'coffee'] }, { focus: ['cancer', 'heart'] }, { favorites: ['beer'], focus: ['mood'] }, { avoidCautions: true }]) {
    for (let i = 0; i < 200; i++) {
      const slots = C.planDay({ ...base, rand });
      assert.ok(C.scoreDay(slots).complete, 'incomplete plan ' + JSON.stringify(slots));
      const all = Object.values(slots).flat();
      assert.equal(new Set(all).size, all.length, 'duplicate food in plan');
      if (!(base.favorites || []).includes('beer')) assert.ok(!all.includes('beer') && !all.includes('red-wine'), 'alcohol auto-suggested');
      for (const o of C.OCC_IDS) for (const id of slots[o]) assert.ok(C.fitsFor(C.FOOD_BY_ID.get(id)).includes(o), id + ' misplaced');
    }
  }
  const ids = D.FOODS.map((f) => f.id);
  for (let i = 0; i < 500; i++) {
    const existing = C.emptyDay();
    for (let j = 0, n = Math.floor(rand() * 7); j < n; j++) {
      const o = C.OCC_IDS[Math.floor(rand() * 5)], id = ids[Math.floor(rand() * ids.length)];
      if (!existing[o].includes(id)) existing[o].push(id);
    }
    const add = C.planDay({ existing, rand });
    const merged = C.emptyDay();
    for (const o of C.OCC_IDS) merged[o] = [...existing[o], ...add[o]];
    assert.ok(C.scoreDay(merged).complete);
    const before = new Set(Object.values(existing).flat());
    for (const id of Object.values(add).flat()) assert.ok(!before.has(id), 're-suggested ' + id);
  }
  assert.equal(Object.values(C.planDay({ existing: FULL })).flat().length, 0);
});

test('week plan: 7 complete days, calendar-correct keys, rotates foods', () => {
  for (const start of ['2026-03-05', '2026-10-28', '2026-12-29']) {
    const w = C.planWeek({ start, rand: lcg(3) });
    const keys = Object.keys(w.days).sort();
    assert.equal(keys.length, 7);
    assert.equal(keys[0], start);
    assert.equal(keys[6], C.addDays(start, 6));
    for (const k of keys) assert.ok(C.scoreDay(w.days[k]).complete, k);
    assert.ok(C.weekFoodIds(w).size >= 20, 'week should rotate foods, got ' + C.weekFoodIds(w).size);
  }
  // Logged days count: a fully logged first day is kept, not re-planned.
  const w = C.planWeek({ start: '2026-12-01', log: { '2026-12-01': FULL }, rand: lcg(5) });
  assert.ok(C.scoreDay(w.days['2026-12-01']).complete);
});

test('weekly variety, recents and nudges', () => {
  const log = { '2026-11-25': FULL, '2026-11-30': { b: ['oats', 'kefir'], d: ['kale', 'salmon'] }, '2026-12-01': { l: ['lentils', 'kale'] } };
  const v = C.weeklyVariety(log, '2026-12-01');
  // plants: blueberries walnuts dark-chocolate broccoli oats kale lentils (salmon/kefir are animal foods)
  assert.equal(v.plants, 7);
  assert.equal(v.foods, 9);
  assert.equal(v.target, 30);
  assert.equal(C.weeklyVariety(log, '2026-12-10').foods, 0);
  deq(C.recentFoods(log, '2026-12-01', 4), ['kale', 'lentils', 'salmon', 'kefir']);
  assert.equal(C.recentFoods({}, '2026-12-01', 10).length, 0);
  const day = { b: ['salmon'] }; // salmon covers A R D only? check missing via core
  const miss = new Set(C.missingSystems(day));
  const picks = C.nudgeFoods(day, ['green-tea'], 3);
  assert.ok(picks.length > 0 && picks.length <= 3);
  const cover = new Set(); picks.forEach((id) => C.FOOD_BY_ID.get(id).sys.forEach((s) => cover.add(s)));
  for (const s of miss) assert.ok(cover.has(s), 'nudge leaves ' + s + ' uncovered');
  assert.ok(!picks.includes('salmon') && !picks.some((id) => C.FOOD_BY_ID.get(id).cautions.includes('alcohol')));
  deq(C.nudgeFoods(FULL, [], 3), []);
  deq([0, 9, 10, 12, 14, 17, 23].map(C.occasionForHour), ['b', 'b', 's1', 'l', 's2', 'd', 'd']);
});

test('grocery groups by aisle in store order', () => {
  const g = C.groceryGroups(['salmon', 'kale', 'sourdough', 'tofu', 'green-tea', 'bogus', 'apples']);
  deq(g.map((x) => x.aisle), ['produce', 'bakery', 'seafood', 'dairy', 'spices']);
  deq(g[0].foods.map((f) => f.id), ['apples', 'kale']);
  deq(C.groceryGroups([]), []);
});

test('recipes: valid ingredients, >=3 systems, favorites ranked first', () => {
  assert.ok(D.RECIPES.length >= 20);
  for (const r of D.RECIPES) {
    assert.ok(r.ingredients.every((id) => C.FOOD_BY_ID.has(id)), r.id);
    assert.ok(r.steps.length >= 1 && r.minutes > 0, r.id);
  }
  const all = C.matchRecipes({ minSystems: 3 });
  assert.ok(all.every((x) => x.systems.length >= 3));
  const fav = C.matchRecipes({ favorites: ['salmon'], onlyFav: true });
  assert.ok(fav.length >= 1 && fav.every((x) => x.favHits.includes('salmon')));
  assert.ok(C.matchRecipes({ occ: 'b' }).every((x) => x.recipe.occ.includes('b')));
});

test('store: v1 migration, sanitising hostile input, caps', () => {
  const v1 = { favorites: ['walnuts'], focus: ['cancer'], log: { '2026-11-30': FULL } };
  const s = C.sanitizeStore(v1);
  assert.equal(s.schema, 2);
  deq([...s.order], ['p1']);
  deq([...s.profiles.p1.favorites], ['walnuts']);
  assert.ok(C.scoreDay(s.profiles.p1.log['2026-11-30']).complete);
  const hostile = JSON.parse(`{"schema":2,"active":"nope","order":["p1","__proto__","p1","p2"],
    "profiles":{"__proto__":{"x":1},"p1":{"name":"<b>A</b>${'x'.repeat(100)}","favorites":["walnuts","walnuts","<img>",5],"family":["heart","bad"],
      "log":{"2026-02-31":{"b":["walnuts"]},"2026-11-30":{"b":["walnuts","bogus"],"d":"str"}},"week":{"start":"bad","days":{}}},
      "p2":{"name":"B"}},
    "shared":{"templates":[{"id":"t1","name":"T","foods":["salmon","bogus"]},{"id":"bad id","name":"X","foods":["salmon"]},{"id":"t2","name":"","foods":[]}],
      "grocery":{"checked":["kale","nope"],"extra":[{"id":"x1","text":"Paper","done":true},{"id":"x3","text":"Foil","done":1},{"id":"x2","text":""}],"scope":"weird"}},
    "settings":{"lang":"fr","nudgeHour":99,"reminders":{"enabled":"yes","times":{"b":"25:00","d":"19:15"}}}}`);
  const h = C.sanitizeStore(hostile);
  deq([...h.order], ['p1', 'p2']);
  assert.equal(h.active, 'p1');
  assert.ok(h.profiles.p1.name.length <= 24); // names render via textContent, so length is the only constraint
  deq([...h.profiles.p1.favorites], ['walnuts']);
  deq([...h.profiles.p1.family], ['heart']);
  deq(Object.keys(h.profiles.p1.log), ['2026-11-30']);
  assert.equal(h.profiles.p1.week, null);
  deq(h.shared.templates.map((t) => [t.id, [...t.foods]]), [['t1', ['salmon']]]);
  deq([...h.shared.grocery.checked], ['kale']);
  deq(h.shared.grocery.extra.map((x) => [x.id, x.done]), [['x1', true], ['x3', false]]); // only a real boolean counts
  assert.equal(h.shared.grocery.scope, 'me');
  assert.equal(h.settings.lang, 'en');
  assert.ok(h.settings.nudgeHour >= 0 && h.settings.nudgeHour <= 23);
  assert.equal(h.settings.reminders.enabled, false);
  assert.equal(h.settings.reminders.times.b, C.DEFAULT_TIMES.b);
  assert.equal(h.settings.reminders.times.d, '19:15');
  assert.equal(({}).x, undefined, 'prototype polluted');
  for (const bad of [null, 1, 'x', [], { profiles: [] }]) assert.equal(C.sanitizeStore(bad).order.length, 1);
  const many = { schema: 2, order: [], profiles: {} };
  for (let i = 0; i < 20; i++) { many.order.push('p' + i); many.profiles['p' + i] = { name: 'P' + i }; }
  assert.equal(C.sanitizeStore(many).order.length, C.MAX_PROFILES);
  const big = { log: {} };
  for (let i = 0; i < 1000; i++) big.log[C.addDays('2020-01-01', i)] = { b: ['walnuts'] };
  assert.equal(Object.keys(C.sanitizeStore(big).profiles.p1.log).length, C.MAX_DAYS);
  deq(C.effectiveFocus({ focus: ['cancer'], family: ['heart', 'cancer'] }).sort(), ['cancer', 'heart']);
});

test('scoreDay, streak, bestStreak', () => {
  assert.ok(C.scoreDay(FULL).complete);
  assert.ok(!C.scoreDay({ b: ['walnuts', 'salmon', 'coffee', 'oats', 'kale'] }).complete);
  const log = { '2026-11-28': FULL, '2026-11-29': FULL, '2026-11-30': FULL, '2026-11-20': FULL, '2026-11-21': FULL };
  assert.equal(C.streak(log, '2026-11-30'), 3);
  assert.equal(C.streak(log, '2026-12-01'), 3);
  assert.equal(C.streak(log, '2026-12-02'), 0);
  assert.equal(C.bestStreak(log), 3);
  assert.equal(C.bestStreak({ '2026-12-31': FULL, '2027-01-01': FULL }), 2);
});

test('insights: month grid, range stats, risk summary', () => {
  const g = C.monthGrid({ '2026-12-01': FULL }, 2026, 11); // Dec 2026 starts on Tuesday
  assert.equal(g.length % 7, 0);
  assert.equal(g[0], null);
  assert.equal(g[1].key, '2026-12-01');
  assert.ok(g[1].complete && g[1].systems === 5);
  assert.equal(g.filter(Boolean).length, 31);
  assert.equal(C.monthGrid({}, 2026, 1).filter(Boolean).length, 28);
  const log = { '2026-11-29': FULL, '2026-11-30': { b: ['grapefruit', 'kale'] } };
  const st = C.rangeStats(log, '2026-11-01', '2026-11-30');
  assert.equal(st.days, 30);
  assert.equal(st.logged, 2);
  assert.equal(st.complete, 1);
  assert.equal(st.cautionDays.grapefruit, 1);
  assert.equal(st.cautionDays.vitk, 2); // broccoli (FULL) and kale
  assert.equal(st.topFoods.length, 7);
  assert.equal(C.rangeStats({}, '2026-12-01', '2026-11-01').days, 0); // inverted range is empty, not infinite
  const heart = C.ILL_BY_ID.get('heart');
  const rs = C.riskSummary(heart, { '2026-12-01': FULL, '2026-11-30': { d: ['salmon', 'evoo'] }, '2026-11-29': { b: ['oats'] }, '2026-11-20': FULL }, '2026-12-01');
  assert.equal(rs.daysCovered, 2); // FULL and evoo (all 5 systems) cover heart's systems; oats alone doesn't; 11-20 is outside the week
  deq(rs.keyEaten.sort(), ['dark-chocolate', 'evoo', 'oats', 'salmon', 'walnuts']);
  assert.equal(rs.perSystem.A, 2);
  assert.equal(rs.keyTotal, heart.keyFoods.length);
});

test('ingredient label matching (EN, ES, ZH) ignores additive fractions', () => {
  const ids = C.matchIngredients('INGREDIENTS: Cooked chickpeas, tahini (sesame seeds), extra virgin olive oil, garlic, lemon juice, soy lecithin, sunflower oil.');
  assert.ok(['chickpeas', 'evoo', 'garlic', 'lemons', 'sesame-seeds'].every((id) => ids.includes(id)), ids.join());
  assert.ok(!ids.includes('soybeans') && !ids.includes('sunflower-seeds') && !ids.includes('olives'), ids.join());
  deq(C.matchIngredients('apples, Blueberries; walnut pieces').sort(), ['apples', 'blueberries', 'walnuts']); // case + plural/singular
  assert.ok(!C.matchIngredients('pineapple juice').includes('apples'), 'word boundary');
  deq(C.matchIngredients(''), []);
  const [, Ces] = make(LOC.es.data), [, Czh] = make(LOC.zh.data);
  assert.ok(Ces.matchIngredients('Ingredientes: garbanzos, ajo, aceite de oliva virgen extra').includes('chickpeas'));
  const zh = Czh.matchIngredients('配料：水、鹰嘴豆、大蒜、特级初榨橄榄油、菠菜');
  assert.ok(['chickpeas', 'garlic', 'evoo', 'spinach'].every((id) => zh.includes(id)), zh.join());
  assert.equal(C.validBarcode(' 3017-6204-22003 '), '3017620422003');
  for (const bad of ['1234567', '123456789012345', 'abc', null]) assert.equal(C.validBarcode(bad), null);
});

test('calendar export: 5 daily events with alarms, escaped, folded', () => {
  const ics = C.buildICS({ times: { b: '07:05', s1: 'bad' }, now: new Date(2026, 11, 1, 9), labels: { b: 'Breakfast, early; \\ test' },
    body: 'Registra un alimento que refuerce tus defensas en Eat2Beat — 早餐，记录一种增强防御的食物。' });
  const lines = ics.split('\r\n');
  assert.equal(lines.at(-1), '');
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 5);
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 5);
  assert.ok(ics.includes('DTSTART:20261201T070500'));
  assert.ok(ics.includes('DTSTART:20261201T' + C.DEFAULT_TIMES.s1.replace(':', '') + '00'), 'invalid time falls back');
  assert.ok(ics.includes('Breakfast\\, early\\; \\\\ test'));
  for (const l of lines) assert.ok(Buffer.byteLength(l, 'utf8') <= 75, 'unfolded line: ' + l);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('早餐，记录一种增强防御的食物。'), 'folding must not corrupt multibyte text');
});

test('i18n: es/zh cover every UI key and placeholder; data overlays apply', () => {
  const I = ctx.E2B_I18N;
  for (const [lang, loc] of Object.entries(LOC)) {
    for (const k of I.EN_KEYS) {
      assert.equal(typeof loc.ui[k], 'string', `${lang} missing ui.${k}`);
      const want = (I.t(k).match(/\{\w+\}/g) || []).sort().join();
      assert.equal((loc.ui[k].match(/\{\w+\}/g) || []).sort().join(), want, `${lang}.${k} placeholders`);
    }
    const [Dl] = make(loc.data);
    for (const f of D.FOODS) assert.ok(loc.data.foods[f.id], `${lang} missing food ${f.id}`);
    for (const r of D.RECIPES) assert.ok(loc.data.recipes[r.id], `${lang} missing recipe ${r.id}`);
    for (const ill of Dl.ILLNESSES) {
      const src = loc.data.illnesses[ill.id];
      assert.ok(src && src.keyNotes.length === ill.keyFoods.length && ill.name === src.name, `${lang} illness ${ill.id}`);
    }
    assert.notEqual(Dl.SYSTEMS.A.name, D.SYSTEMS.A.name);
    assert.equal(Dl.FOODS.find((f) => f.id === 'broccoli').nameEn, 'Broccoli');
  }
  I.setLocale('es', LOC.es.ui);
  assert.equal(I.t('foodCount', { n: 3, total: 9 }), '3 de 9 alimentos');
  assert.equal(I.t('noSuchKey'), 'noSuchKey');
  I.setLocale('zh', { today: 5, tomorrow: '明天' }); // non-string values fall back to English
  assert.equal(I.t('today'), 'Today');
  assert.equal(I.t('tomorrow'), '明天');
  I.setLocale('en', null);
});

// ---------- [v1.3.0] Fasting schedule ----------
const ALL7 = [0, 1, 2, 3, 4, 5, 6];
test('fasting: schedule maths, clamping, ordering', () => {
  const k = '2026-12-01'; // a Tuesday (getDay 2) in every TZ, since keys are local dates
  assert.equal(C.fastingFor(C.defaultFast(), k), null, 'off → null');
  assert.equal(C.fastingFor({ mode: 'lunch', start: '12:30', hours: 8, days: [1] }, k), null, 'not a fasting weekday');
  const b = C.fastingFor({ mode: 'breakfast', start: '10:00', hours: 8, days: ALL7 }, k);
  deq(b.occasions, ['b', 'l', 's2', 'd']); deq(b.skipped, ['s1']);
  assert.equal(b.start, '10:00'); assert.equal(b.end, '18:00'); assert.equal(b.fastHours, 16);
  const l = C.fastingFor({ mode: 'lunch', start: '12:30', hours: 8, days: [2] }, k);
  deq(l.occasions, ['l', 's2', 'd']); deq(l.skipped, ['b', 's1']); assert.equal(l.end, '20:30');
  // Out-of-range start clamps to the mode's range; a late window is trimmed to end by 22:00.
  assert.equal(C.fastingFor({ mode: 'breakfast', start: '05:00', hours: 8, days: ALL7 }, k).start, '08:00');
  const late = C.fastingFor({ mode: 'lunch', start: '15:00', hours: 12, days: ALL7 }, k);
  assert.equal(late.end, '22:00'); assert.ok(late.hours >= 6 && late.hours <= 7);
  const toM = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
  for (const mode of ['breakfast', 'lunch']) for (let st = 6 * 60; st <= 16 * 60; st += 15) for (let hrs = 6; hrs <= 12; hrs++) {
    const hh = String(Math.floor(st / 60)).padStart(2, '0') + ':' + String(st % 60).padStart(2, '0');
    const f = C.fastingFor({ mode, start: hh, hours: hrs, days: ALL7 }, k);
    const ts = f.occasions.map((o) => toM(f.times[o]));
    for (let i = 1; i < ts.length; i++) assert.ok(ts[i] > ts[i - 1], `${mode} ${hh} ${hrs}h not increasing`);
    assert.ok(ts[0] === f.startMin && ts[ts.length - 1] < f.endMin, `${mode} ${hh} ${hrs}h outside window`);
    assert.ok(f.endMin <= 22 * 60 && f.fastHours >= 12 && f.fastHours <= 18, `${mode} ${hh} ${hrs}h fast length`);
  }
  assert.equal(C.occasionForHour(8, ['l', 's2', 'd']), 'l');
  assert.equal(C.occasionForHour(11, ['b', 'l', 's2', 'd']), 'l');
  assert.equal(C.occasionForHour(20, ['b', 'l', 's2', 'd']), 'd');
  assert.equal(C.occasionForHour(11), 's1');
  const st = (hm) => C.fastStatus({ mode: 'lunch', start: '12:30', hours: 8, days: ALL7 }, new Date(2026, 11, 1, hm[0], hm[1]));
  deq([st([9, 0]).state, st([9, 0]).minutes], ['before', 210]);
  deq([st([13, 0]).state, st([13, 0]).minutes], ['open', 450]);
  assert.equal(st([21, 0]).state, 'after');
});

test('fasting: scoring needs fewer occasions; planner fills only active meals', () => {
  const four = { b: ['blueberries'], s1: [], l: ['salmon', 'walnuts'], s2: ['dark-chocolate'], d: ['broccoli'] };
  assert.equal(C.scoreDay(four).complete, false, 'normal day still needs 5 occasions');
  assert.equal(C.scoreDay({ ...four, need: 4 }).complete, true);
  assert.equal(C.scoreDay({ ...four, need: 4, l: ['salmon'] }).complete, false, 'still 5 foods');
  for (const occ of [['b', 'l', 's2', 'd'], ['l', 's2', 'd']]) {
    const rand = lcg(7);
    for (let i = 0; i < 150; i++) {
      const add = C.planDay({ rand, occasions: occ });
      for (const o of C.OCC_IDS) if (!occ.includes(o)) assert.equal(add[o].length, 0, `food planned into skipped ${o}`);
      assert.ok(C.scoreDay({ ...add, need: occ.length }).complete, 'fasting plan incomplete');
    }
  }
  const w = C.planWeek({ start: '2026-12-01', log: {}, rand: lcg(3), fast: { mode: 'lunch', start: '12:30', hours: 8, days: [2, 4] } });
  for (const k of Object.keys(w.days)) {
    const dow = C.parseKey(k).getDay(), d = w.days[k];
    if (dow === 2 || dow === 4) { assert.equal(d.need, 3); assert.equal(d.b.length + d.s1.length, 0); }
    else assert.equal(d.need, undefined);
    assert.ok(C.scoreDay(d).complete, k + ' incomplete');
  }
});

test('fasting: sanitising profile schedule and day.need', () => {
  deq(C.sanitizeFast(null), C.defaultFast());
  deq(C.sanitizeFast({ mode: 'dinner', start: '25:00', hours: 20, days: [9, 1, 1, '2'] }), { mode: 'off', start: '10:00', hours: 8, days: [1], ramp: C.defaultRamp(), over: {} });
  deq(C.sanitizeFast({ mode: 'lunch', start: '13:00', hours: 7, days: [5, 3] }), { mode: 'lunch', start: '13:00', hours: 7, days: [3, 5], ramp: C.defaultRamp(), over: {} });
  assert.equal(C.sanitizeFast({ mode: 'lunch', days: [] }).mode, 'off', 'no days → off');
  const st = C.sanitizeStore({ schema: 2, active: 'p1', order: ['p1'], profiles: { p1: { name: 'A', fast: { mode: 'breakfast', start: '09:30', hours: 9, days: [1] },
    log: { '2026-12-01': { b: ['blueberries'], need: 3 }, '2026-12-02': { b: ['blueberries'], need: 1 }, '2026-12-03': { b: ['blueberries'], need: 3.5 } } } } });
  const p = st.profiles.p1;
  assert.equal(p.fast.mode, 'breakfast');
  assert.equal(p.log['2026-12-01'].need, 3);
  assert.equal(p.log['2026-12-02'].need, undefined);
  assert.equal(p.log['2026-12-03'].need, undefined);
});

test('fasting: calendar export splits weekdays and shifts times', () => {
  const ics = C.buildICS({ now: new Date(2026, 11, 1, 9), fast: { mode: 'lunch', start: '12:30', hours: 8, days: [1, 2, 3, 4, 5] }, labels: { windowCloses: 'Closes' } });
  const ev = ics.split('BEGIN:VEVENT').slice(1);
  assert.equal(ev.length, 9, '5 weekend + 3 fasting meals + window close');
  const uids = ev.map((e) => e.match(/UID:(\S+)/)[1]);
  assert.equal(new Set(uids).size, uids.length, 'UIDs unique');
  for (const e of ev) {
    if (/UID:eat2beat-fast/.test(e)) { assert.match(e, /RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR/); assert.match(e, /DTSTART:20261201T/); }
    else { assert.match(e, /RRULE:FREQ=WEEKLY;BYDAY=SU,SA/); assert.match(e, /DTSTART:20261205T/); }
  }
  assert.match(ics, /UID:eat2beat-fast-l@eat2beat\.local[\s\S]*?DTSTART:20261201T123000/);
  assert.match(ics, /UID:eat2beat-fast-close@eat2beat\.local[\s\S]*?DTSTART:20261201T203000[\s\S]*?SUMMARY:⏳ Closes/);
  assert.ok(!/UID:eat2beat-fast-b@/.test(ics), 'skipped meals have no event');
  const all = C.buildICS({ now: new Date(2026, 11, 1, 9), fast: { mode: 'breakfast', start: '10:00', hours: 8, days: ALL7 } });
  assert.equal(all.split('BEGIN:VEVENT').length - 1, 5, '4 meals + close, no normal-day events');
  assert.ok(/RRULE:FREQ=DAILY/.test(all) && !/BYDAY/.test(all));
  const off = C.buildICS({ now: new Date(2026, 11, 1, 9) });
  assert.equal((off.match(/RRULE:FREQ=DAILY/g) || []).length, 5, 'no schedule → v1.2 behaviour');
});

test('v1.10.0: fast.days is capped before de-dup; hostile fast values never throw', () => {
  const big = Array.from({ length: 200000 }, (_, i) => i % 7);
  const t0 = Date.now();
  assert.ok(C.sanitizeFast({ mode: 'lunch', days: big }).days.length <= 7);
  assert.ok(Date.now() - t0 < 200, 'sanitizeFast must be cheap on huge arrays');
  for (const bad of [[], 0, 'x', { mode: {} }, { mode: 'lunch', days: 'mon' }, { mode: 'lunch', start: {}, hours: [], days: [null, -1, 7, 2.5] }, Object.create(null)]) {
    const f = C.sanitizeFast(bad);
    assert.ok(C.FAST_MODES.includes(f.mode) && Number.isInteger(f.hours));
    C.fastingFor(f, '2026-12-01'); C.fastStatus(f, new Date(2026, 11, 1, 12));
  }
  assert.equal(C.fastStatus({ mode: 'lunch', start: '12:30', hours: 8, days: [0, 1, 2, 3, 4, 5, 6] }, new Date(NaN)), null);
});

// ---------- [v1.4.0] Window streak, water & tea, weekly summary ----------
const dayKey = (n) => C.addDays('2026-12-09', -n); // 2026-12-09 is a Wednesday
const eaten = (extra = {}) => ({ b: ['blueberries'], s1: [], l: ['salmon', 'walnuts'], s2: ['dark-chocolate'], d: ['broccoli'], ...extra });
test('v1.10.0: sanitising water/tea/out; water-only days survive', () => {
  const st = C.sanitizeStore({ schema: 2, active: 'p1', order: ['p1'], profiles: { p1: { name: 'A', log: {
    '2026-12-01': { water: 5, tea: 2 }, '2026-12-02': { water: 999, b: ['blueberries'], out: 1 }, '2026-12-03': { water: -3, tea: 1.5, out: 1 },
    '2026-12-04': { b: ['blueberries'], out: 'yes', water: '4' } } } } });
  const L = st.profiles.p1.log;
  deq(L['2026-12-01'], { b: [], s1: [], l: [], s2: [], d: [], water: 5, tea: 2 });
  assert.equal(L['2026-12-02'].water, C.MAX_FLUID); assert.equal(L['2026-12-02'].out, 1);
  assert.equal(L['2026-12-03'], undefined, 'invalid counters and out without food → dropped');
  assert.equal(L['2026-12-04'].out, undefined); assert.equal(L['2026-12-04'].water, undefined);
  assert.equal(C.scoreDay(L['2026-12-01']).foods, 0);
  assert.equal(C.streak({ '2026-12-01': L['2026-12-01'] }, '2026-12-01'), 0);
});
test('v1.10.0: fasting window streak skips non-fasting days, breaks on misses and marks', () => {
  // 2026-12-09 is a Wednesday. Schedule Mon–Fri; kept (food logged) on Tue, Mon, Sun, Thu, Wed(-7); Fri is missing.
  const fast = { mode: 'lunch', start: '12:30', hours: 8, days: [1, 2, 3, 4, 5] };
  const log = {};
  for (const n of [1, 2, 3, 6, 7]) log[dayKey(n)] = eaten();
  let a = C.fastAdherence(fast, log, dayKey(0), true);
  assert.equal(a.streak, 2, 'Tue + Mon kept; weekend skipped; the missing Fri breaks it');
  assert.equal(a.scheduled7, 4); assert.equal(a.kept7, 3, 'open today is pending, not counted');
  a = C.fastAdherence(fast, log, dayKey(0), false);
  assert.equal(a.streak, 0, 'closed window with nothing logged breaks it');
  log[dayKey(0)] = eaten();
  a = C.fastAdherence(fast, log, dayKey(0), false);
  assert.equal(a.streak, 3); assert.equal(a.scheduled7, 5); assert.equal(a.kept7, 4);
  log[dayKey(1)].out = 1;
  a = C.fastAdherence(fast, log, dayKey(0), false);
  assert.equal(a.streak, 1, 'marked outside the window breaks it'); assert.equal(a.kept7, 3);
  deq(C.fastAdherence({ mode: 'off', start: '10:00', hours: 8, days: [1] }, log, dayKey(0), true), { streak: 0, scheduled7: 0, kept7: 0 });
  assert.equal(C.windowKept(null), false);
});
test('v1.10.0: fluidStats and weeklySummary', () => {
  const full = () => JSON.parse(JSON.stringify(FULL));
  const log = {}; for (let n = 0; n < 7; n++) log[dayKey(n)] = full();
  log[dayKey(0)].water = 8; log[dayKey(1)].water = 4; log[dayKey(1)].tea = 1;
  const f = C.fluidStats(log, dayKey(6), dayKey(0));
  assert.equal(f.days, 2); assert.equal(f.avgWater, 6); assert.equal(f.avgTea, 0.5);
  const none = C.weeklySummary({}, null, [], dayKey(0), true);
  assert.equal(none.logged, 0); assert.equal(none.weakest, null); deq(none.suggest, []);
  const s = C.weeklySummary(log, null, [], dayKey(0), true);
  assert.equal(s.logged, 7); assert.equal(s.complete, 7); assert.equal(s.fluids.days, 2);
  assert.equal(s.weakest, null, 'all systems covered every day → no weakest system'); deq(s.suggest, []);
  // Thin out 4 of 7 days (blueberries only) so some system is clearly weakest.
  const thin = JSON.parse(JSON.stringify(log));
  for (const k of Object.keys(thin).slice(0, 4)) thin[k] = { b: ['blueberries'], s1: [], l: [], s2: [], d: [] };
  const ts = C.weeklySummary(thin, null, [], dayKey(0), true);
  assert.ok(ts.weakest && ts.perSystem[ts.weakest] === Math.min(...Object.values(ts.perSystem)) && ts.perSystem[ts.weakest] < 7);
  const seen = new Set(Object.values(FULL).flat()); seen.add('blueberries');
  assert.equal(ts.suggest.length, 4);
  for (const id of ts.suggest) {
    const food = C.FOOD_BY_ID.get(id);
    assert.ok(food.sys.includes(ts.weakest) && !seen.has(id) && !food.cautions.includes('alcohol'), id);
  }
  // A favorite that supports the weakest system jumps the queue.
  const pick = D.FOODS.filter((x) => x.sys.includes(ts.weakest) && !seen.has(x.id) && !x.cautions.includes('alcohol')).pop();
  assert.equal(C.weeklySummary(thin, null, [pick.id], dayKey(0), true).suggest[0], pick.id);
  const fs = C.weeklySummary(log, { mode: 'lunch', start: '12:30', hours: 8, days: [0, 1, 2, 3, 4, 5, 6] }, [], dayKey(0), false);
  assert.equal(fs.fast.streak, 7); assert.equal(fs.fast.kept7, 7);
});

// ---------- [v1.4.1] Hot-path predicates, backup reminder ----------
test('v1.10.0: isComplete/hasFood match scoreDay; streak and fastAdherence match a reference walk', () => {
  const rand = lcg(11), ids = D.FOODS.map((f) => f.id).concat(['nope', '__proto__', '']);
  const pickN = (n) => Array.from({ length: n }, () => ids[Math.floor(rand() * ids.length)]);
  const mk = () => { const d = {}; for (const o of C.OCC_IDS) d[o] = rand() < 0.4 ? [] : pickN(1 + Math.floor(rand() * 3)); if (rand() < 0.3) d.need = [3, 4, 5, 1, 'x', 4.5][Math.floor(rand() * 6)]; if (rand() < 0.2) d.out = 1; return d; };
  for (let i = 0; i < 4000; i++) {
    const d = mk(), sc = C.scoreDay(d);
    assert.equal(C.isComplete(d), sc.complete, JSON.stringify(d));
    assert.equal(C.hasFood(d), sc.foods > 0, JSON.stringify(d));
  }
  assert.equal(C.isComplete(null), false); assert.equal(C.isComplete({}), false); assert.equal(C.hasFood(undefined), false);
  // Reference implementations = the v1.4.0 algorithms.
  const refStreak = (log, tKey) => { let k = tKey; if (!C.scoreDay(log[k]).complete) k = C.addDays(k, -1); let n = 0; while (k && n <= 730 && C.scoreDay(log[k]).complete) { n++; k = C.addDays(k, -1); } return n; };
  const refAdh = (fast, log, tKey, open) => {
    const r = { streak: 0, scheduled7: 0, kept7: 0 }; if (!fast || fast.mode === 'off') return r; let broke = false;
    for (let i = 0; i < 400; i++) {
      const k = C.addDays(tKey, -i);
      if (!k || !C.fastingFor(fast, k)) { if (!k || (broke && i >= 7)) break; continue; }
      if (i === 0 && open) continue;
      const ok = C.scoreDay(log[k]).foods > 0 && !(log[k] && log[k].out === 1);
      if (i < 7) { r.scheduled7++; if (ok) r.kept7++; }
      if (!broke) { if (ok) r.streak++; else broke = true; }
      if (broke && i >= 7) break;
    }
    return r;
  };
  for (let round = 0; round < 40; round++) {
    const log = {}, today = '2026-12-09';
    for (let n = 0; n < 60; n++) if (rand() < 0.85) log[C.addDays(today, -n)] = rand() < 0.7 ? JSON.parse(JSON.stringify(FULL)) : mk();
    const days = [0, 1, 2, 3, 4, 5, 6].filter(() => rand() < 0.6);
    const fast = { mode: rand() < 0.5 ? 'lunch' : 'breakfast', start: '12:30', hours: 8, days: days.length ? days : [2] };
    for (const t of [today, C.addDays(today, -3)]) {
      assert.equal(C.streak(log, t), refStreak(log, t));
      for (const open of [true, false]) deq(C.fastAdherence(fast, log, t, open), refAdh(fast, log, t, open));
    }
  }
  assert.equal(C.streak({}, 'garbage'), 0);
  assert.equal(C.bestStreak({ '2026-12-01': FULL, '2026-12-02': FULL, '2026-12-04': FULL }), 2);
});
test('v1.10.0: backup reminder sanitising and due logic', () => {
  const mkStore = (nDays, backup) => {
    const log = {}; for (let n = 0; n < nDays; n++) log[C.addDays('2026-12-09', -n)] = { b: ['blueberries'], s1: [], l: [], s2: [], d: [] };
    return C.sanitizeStore({ schema: 2, active: 'p1', order: ['p1'], profiles: { p1: { name: 'A', log } }, settings: { backup } });
  };
  const today = '2026-12-09';
  assert.equal(C.sanitizeStore(null).settings.backup.last, null);
  deq(mkStore(0, { last: '2026-02-30', snooze: {} }).settings.backup, { last: null, snooze: null }, 'invalid dates dropped');
  assert.equal(C.backupDue(mkStore(4, {}), today), false, 'too little data to bother');
  assert.equal(C.backupDue(mkStore(5, {}), today), true, 'data but never backed up');
  assert.equal(C.daysBetween('2026-11-11', today), 28);
  assert.equal(C.backupDue(mkStore(9, { last: '2026-11-11' }), today), true, 'exactly 28 days → due');
  assert.equal(C.backupDue(mkStore(9, { last: '2026-11-12' }), today), false, '27 days → not due');
  assert.equal(C.backupDue(mkStore(9, { last: '2026-12-20' }), today), false, 'a backup dated in the future (clock change) is never due');
  assert.equal(C.backupDue(mkStore(9, { last: '2026-10-01', snooze: '2026-12-10' }), today), false, 'snoozed until tomorrow');
  assert.equal(C.backupDue(mkStore(9, { last: '2026-10-01', snooze: today }), today), true, 'snooze ends on its date');
  assert.equal(C.daysBetween('2026-03-28', '2026-03-30'), 2); // DST-safe (UTC day arithmetic)
  assert.ok(Number.isNaN(C.daysBetween('x', today)));
});

// ---------- [v1.5.0] Ramp-up ----------
test('v1.10.0: ramp-up steps down weekly to the target, and only inside its range', () => {
  const base = { mode: 'breakfast', start: '10:00', hours: 8, days: [0, 1, 2, 3, 4, 5, 6] };
  const ramp = (r) => ({ ...base, ramp: { start: '2026-12-07', from: 12, weeks: 2, ...r } });
  const at = (f, n) => C.rampFor(f, C.addDays('2026-12-07', n));
  deq([0, 6, 7, 13].map((n) => at(ramp({}), n)?.hours), [12, 12, 10, 10]);
  assert.equal(at(ramp({}), 14), null, 'finished → target window');
  assert.equal(at(ramp({}), -1), null, 'not started → target window');
  deq([0, 7, 14, 21].map((n) => at(ramp({ weeks: 3 }), n)?.hours), [12, 11, 9, undefined]);
  deq([0, 7, 14, 21].map((n) => at(ramp({ weeks: 4 }), n)?.hours), [12, 11, 10, 9]);
  assert.equal(at(ramp({ from: 8 }), 0), null, 'from not wider than target → no ramp');
  assert.equal(C.rampFor({ ...base, ramp: { start: null, from: 12, weeks: 2 } }, '2026-12-07'), null, 'off');
  assert.equal(C.rampFor(null, '2026-12-07'), null);
  assert.equal(at(ramp({}), 0).week, 1); assert.equal(at(ramp({}), 7).week, 2); assert.equal(at(ramp({}), 7).target, 8);
  // Applied to the window; weeks are calendar-based, so DST never shifts a step.
  const wk1 = C.fastingFor(ramp({}), '2026-12-07'), wk2 = C.fastingFor(ramp({}), '2026-12-14'), done = C.fastingFor(ramp({}), '2026-12-21');
  deq([wk1.end, wk2.end, done.end], ['22:00', '20:00', '18:00']);
  deq([wk1.fastHours, wk2.fastHours, done.fastHours], [12, 14, 16]);
  assert.equal(wk1.ramp.week, 1); assert.equal(done.ramp, null);
  // Lunch starts late, so the 22:00 cap trims the wide early weeks instead of overrunning.
  const lunch = C.fastingFor({ mode: 'lunch', start: '12:30', hours: 8, days: [0, 1, 2, 3, 4, 5, 6], ramp: { start: '2026-12-07', from: 12, weeks: 2 } }, '2026-12-07');
  assert.equal(lunch.end, '21:30'); assert.equal(lunch.hours, 9); // 12 h from 12:30 would pass 22:00 → whole hours that fit
  const noOverlap = C.fastingFor(ramp({}), '2026-12-07'), t = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
  const ts = noOverlap.occasions.map((o) => t(noOverlap.times[o])); for (let i = 1; i < ts.length; i++) assert.ok(ts[i] > ts[i - 1]);
  // The calendar file can't change weekly: it uses the target window.
  const ics = C.buildICS({ now: new Date(2026, 11, 7, 9), fast: ramp({}) });
  assert.match(ics, /UID:eat2beat-fast-close@eat2beat\.local[\s\S]*?DTSTART:20261207T180000/);
  // Hostile input is clamped or dropped.
  deq(C.sanitizeFast({ mode: 'lunch', days: [1], ramp: { start: '2026-02-30', from: 99, weeks: 1 } }).ramp, C.defaultRamp());
  deq(C.sanitizeFast({ mode: 'lunch', days: [1], ramp: { start: '2026-12-07', from: '10', weeks: 3.5 } }).ramp, { start: '2026-12-07', from: 10, weeks: 2 });
  deq(C.sanitizeFast({ mode: 'lunch', days: [1], ramp: [] }).ramp, C.defaultRamp());
  const st = C.sanitizeStore({ schema: 2, active: 'p1', order: ['p1'], profiles: { p1: { name: 'A', fast: { mode: 'breakfast', days: [1], ramp: { start: '2026-12-07', from: 12, weeks: 4 } } } } });
  assert.equal(st.profiles.p1.fast.ramp.weeks, 4);
  deq(C.sanitizeStore({ schema: 2, active: 'p1', order: ['p1'], profiles: { p1: { name: 'A' } } }).profiles.p1.fast.ramp, C.defaultRamp(), 'older stores gain the default');
});

// ---------- [v1.6.0] Fasting overlay on the month grid ----------
test('v1.10.0: monthGrid marks kept/missed fasting days and respects bounds', () => {
  const fast = { mode: 'lunch', start: '12:30', hours: 8, days: [1, 2, 3, 4, 5], ramp: C.defaultRamp() }; // Mon–Fri
  // November 2026 (month 10). Today = Wed 2026-11-18; first logged day = Mon 2026-11-02.
  const log = {};
  for (const k of ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-09', '2026-11-16', '2026-11-17']) log[k] = eaten();
  log['2026-11-04'].out = 1;
  const grid = (open) => Object.fromEntries(C.monthGrid(log, 2026, 10, fast, '2026-11-18', open).filter(Boolean).map((c) => [c.key, c.fast]));
  let g = grid(true);
  assert.equal(g['2026-11-02'], 'kept'); assert.equal(g['2026-11-03'], 'kept');
  assert.equal(g['2026-11-04'], 'missed', 'marked outside the window');
  assert.equal(g['2026-11-05'], 'missed', 'a scheduled day with nothing logged');
  assert.equal(g['2026-11-07'], null, 'Saturday is not a fasting day');
  assert.equal(g['2026-11-18'], 'pending', 'today while the window is open');
  assert.equal(g['2026-11-19'], null, 'future');
  g = grid(false);
  assert.equal(g['2026-11-18'], 'missed', 'today after the window with nothing logged');
  // Nothing before the first logged day is judged (the app wasn't in use yet).
  const early = Object.fromEntries(C.monthGrid({ '2026-11-10': eaten() }, 2026, 10, fast, '2026-11-18', false).filter(Boolean).map((c) => [c.key, c.fast]));
  assert.equal(early['2026-11-09'], null); assert.equal(early['2026-11-10'], 'kept');
  // Off / no schedule → no overlay, and the old signature still works.
  assert.ok(C.monthGrid(log, 2026, 10).every((c) => !c || c.fast === null));
  assert.ok(C.monthGrid(log, 2026, 10, C.defaultFast(), '2026-11-18', false).every((c) => !c || c.fast === null));
  // Agrees with the streak's definition of "kept".
  assert.equal(C.fastDayStatus(fast, log, '2026-11-17', { today: '2026-11-18', todayOpen: true, first: '2026-11-02' }), 'kept');
  assert.equal(C.fastDayStatus(fast, log, '2026-11-17', null), null);
});

// ---------- [v1.7.0] Per-day windows ----------
test('v1.10.0: sanitizeFast keeps only valid per-weekday overrides', () => {
  const f = C.sanitizeFast({ mode: 'lunch', start: '12:30', hours: 8, days: [0, 1, 2, 3, 4, 5, 6],
    over: { 6: { start: '13:00', hours: 9 }, 0: { start: 'bad', hours: 99 }, 3: { hours: '7' }, 9: { start: '12:00' }, 2: 'x', 4: { start: '11:30', hours: null }, 5: {} } });
  deq(f.over, { 6: { start: '13:00', hours: 9 }, 3: { hours: 7 }, 4: { start: '11:30' } });
  deq(C.sanitizeFast({ mode: 'lunch', days: [1], over: 'junk' }).over, {});
  deq(C.sanitizeFast(null).over, {});
  deq(C.sanitizeFast({ mode: 'lunch', days: [1], over: { __proto__: { 1: { hours: 7 } } } }).over, {}, 'inherited keys ignored');
});
test('v1.10.0: fastingFor honours weekday overrides, clamps them and exempts them from the ramp', () => {
  const fast = C.sanitizeFast({ mode: 'lunch', start: '12:00', hours: 8, days: [1, 2, 3, 4, 5, 6, 0],
    over: { 6: { start: '14:00' }, 0: { start: '14:30', hours: 12 }, 3: { hours: 6 } },
    ramp: { start: '2026-11-02', from: 12, weeks: 2 } });
  const sat = C.fastingFor(fast, '2026-11-07'), sun = C.fastingFor(fast, '2026-11-08'), wed = C.fastingFor(fast, '2026-11-04'), mon = C.fastingFor(fast, '2026-11-02');
  assert.equal(sat.start, '14:00'); assert.equal(sat.custom, true);
  assert.equal(sat.end, '22:00', 'window cannot run past 22:00');
  assert.equal(sun.start, '14:30'); assert.equal(sun.end, '21:30', '12 h from 14:30 is floored to fit before 22:00'); assert.equal(sun.ramp, null, 'own length → no ramp');
  assert.equal(wed.hours, 6); assert.equal(wed.ramp, null); assert.equal(wed.start, '12:00');
  assert.equal(mon.custom, false); assert.ok(mon.ramp, 'ordinary days still ramp');
  // Clamp to the mode's start range; other weekdays are untouched.
  const lo = C.sanitizeFast({ mode: 'lunch', start: '12:00', hours: 8, days: [1, 6], over: { 6: { start: '08:00' } } });
  assert.equal(C.fastingFor(lo, '2026-11-07').start, '11:00'); assert.equal(C.fastingFor(lo, '2026-11-02').start, '12:00');
  // A day that isn't a fasting day is never affected by its override.
  assert.equal(C.fastingFor(C.sanitizeFast({ mode: 'lunch', days: [1], over: { 6: { start: '13:00' } } }), '2026-11-07'), null);
  // Meal times stay strictly increasing and inside the window for every override combination.
  for (const st of ['11:00', '12:30', '15:00']) for (let h = 6; h <= 12; h++) {
    const x = C.fastingFor(C.sanitizeFast({ mode: 'lunch', days: [6], over: { 6: { start: st, hours: h } } }), '2026-11-07');
    const ts = x.occasions.map((o) => x.times[o]);
    deq(ts, ts.slice().sort()); assert.ok(x.endMin <= 22 * 60 && ts[0] >= x.start);
  }
});
test('v1.10.0: fastSig tracks calendar-relevant changes only', () => {
  const base = { mode: 'lunch', start: '12:30', hours: 8, days: [1, 2, 3, 4, 5], ramp: C.defaultRamp(), over: {} };
  const s0 = C.fastSig(base);
  assert.equal(C.fastSig(C.defaultFast()), 'off');
  assert.notEqual(C.fastSig({ ...base, over: { 3: { start: '13:00' } } }), s0);
  assert.notEqual(C.fastSig({ ...base, days: [1, 2, 3, 4] }), s0);
  assert.equal(C.fastSig({ ...base, ramp: { start: '2026-11-02', from: 12, weeks: 3 } }), s0, 'ramp is not in the calendar file');
  assert.equal(C.fastSig({ ...base, over: { 6: { start: '13:00' } } }), s0, 'override on a non-fasting day changes nothing');
  assert.match(s0, /^[A-Za-z0-9:|\-]{1,200}$/);
});
test('v1.10.0: buildICS emits one event set per distinct window, original UIDs kept', () => {
  const fast = C.sanitizeFast({ mode: 'lunch', start: '12:30', hours: 8, days: [1, 2, 3, 4, 5, 6, 0], over: { 6: { start: '14:00' }, 0: { start: '14:00' } } });
  const ics = C.buildICS({ now: new Date(2026, 10, 4, 9, 0), fast, labels: {} });
  const ev = ics.split('BEGIN:VEVENT').slice(1).map((e) => ({ uid: /UID:(.*)@/.exec(e)[1], rr: /RRULE:(.*)/.exec(e)[1].trim(), dt: /DTSTART:(\d{8})T(\d{4})/.exec(e) }));
  const uids = ev.map((e) => e.uid);
  assert.equal(new Set(uids).size, uids.length, 'UIDs unique');
  assert.ok(uids.includes('eat2beat-fast-l') && uids.includes('eat2beat-fast-close'), 'first group keeps original UIDs');
  assert.ok(uids.includes('eat2beat-fast-l-g2') && uids.includes('eat2beat-fast-close-g2'));
  const main = ev.find((e) => e.uid === 'eat2beat-fast-close'), wk = ev.find((e) => e.uid === 'eat2beat-fast-close-g2');
  assert.equal(main.rr, 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'); assert.equal(main.dt[2], '2030');
  assert.equal(wk.rr, 'FREQ=WEEKLY;BYDAY=SU,SA'); assert.equal(wk.dt[2], '2200'); // weekend window = 14:00 + 8 h
  // Each DTSTART falls on a weekday its own rule names (RFC 5545).
  for (const e of ev) { const y = +e.dt[1].slice(0, 4), m = +e.dt[1].slice(4, 6) - 1, d = +e.dt[1].slice(6); const code = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][new Date(y, m, d).getDay()]; assert.ok(e.rr === 'FREQ=DAILY' || e.rr.includes(code), e.uid); }
  // No overrides → exactly the old output shape (no -g2 UIDs).
  const plain = C.buildICS({ now: new Date(2026, 10, 4), fast: C.sanitizeFast({ mode: 'lunch', days: [1, 2, 3, 4, 5, 6, 0] }) });
  assert.ok(!plain.includes('-g2'));
});
test('v1.10.0: settings.calSig is validated per profile', () => {
  const s = C.sanitizeStore({ schema: 2, active: 'p1', order: ['p1'], profiles: { p1: { name: 'Me' } }, shared: {},
    settings: { calSig: { p1: 'lunch|1:12:30-20:30', pbad: '<script>', 'x y': 'off', p2: 5 } } });
  deq(s.settings.calSig, { p1: 'lunch|1:12:30-20:30' });
  deq(C.defaultStore().settings.calSig, {});
});

// ---------- [v1.8.0] Share a schedule ----------
test('v1.10.0: encodePlan/decodePlan round-trip and carry no ramp or personal data', () => {
  const fast = C.sanitizeFast({ mode: 'lunch', start: '12:30', hours: 8, days: [1, 2, 3, 4, 5, 6, 0], over: { 6: { start: '14:00' }, 0: { hours: 7 }, 3: { start: '13:00', hours: 9 } },
    ramp: { start: '2026-11-02', from: 12, weeks: 3 } });
  const tok = C.encodePlan(fast);
  assert.equal(tok, 'p1.l.1230.8.0123456.0:-:7_3:1300:9_6:1400:-');
  const back = C.decodePlan(tok);
  deq({ ...back, ramp: null }, { ...fast, ramp: null });
  deq(back.ramp, C.defaultRamp());
  assert.equal(C.encodePlan(C.defaultFast()), null, 'an off schedule is not shareable');
  assert.equal(C.encodePlan(C.sanitizeFast({ mode: 'breakfast', start: '09:30', hours: 10, days: [2] })), 'p1.b.0930.10.2');
  // Overrides on days that are not fasting days are not shared.
  assert.equal(C.encodePlan(C.sanitizeFast({ mode: 'lunch', start: '12:30', days: [1], over: { 6: { start: '13:00' } } })), 'p1.l.1230.8.1');
});
test('v1.10.0: decodePlan rejects malformed, out-of-range and hostile tokens', () => {
  const bad = ['', 'p1', 'p2.l.1230.8.1', 'p1.x.1230.8.1', 'p1.l.1260.8.1', 'p1.l.2530.8.1', 'p1.l.1230.5.1', 'p1.l.1230.13.1', 'p1.l.1230.8.', 'p1.l.1230.8.11',
    'p1.l.1230.8.7', 'p1.l.1230.8.1.6:1400:-_6:1500:-', 'p1.l.1230.8.1.6:2500:-', 'p1.l.1230.8.1.6:1400:99', 'p1.l.1230.8.1.7:1400:-', 'p1.l.1230.8.1.6:-:-',
    'p1.l.1230.8.1<script>', '<img src=x onerror=alert(1)>', 'p1.l.1230.8.1\n', ' p1.l.1230.8.1', 'p1.l.1230.8.1.6:1400:-.extra', '__proto__', 'p1.l.1230.8.' + '1'.repeat(200),
    null, undefined, 5, {}, ['p1.l.1230.8.1']];
  for (const b of bad) assert.equal(C.decodePlan(b), null, JSON.stringify(b));
  assert.ok(C.decodePlan('p1.l.1230.8.1'), 'minimal valid token');
  assert.ok(C.decodePlan('p1.b.0800.12.0123456.0:0800:6_6:-:12'));
});
test('v1.10.0: decodePlan output is always a sanitised, usable schedule (fuzz)', () => {
  const r = lcg(8);
  for (let n = 0; n < 400; n++) {
    const days = [...new Set(Array.from({ length: 1 + Math.floor(r() * 7) }, () => Math.floor(r() * 7)))];
    const f = C.sanitizeFast({ mode: r() < .5 ? 'breakfast' : 'lunch', start: (r() < .5 ? '11:30' : '12:00'), hours: 6 + Math.floor(r() * 7), days,
      over: Object.fromEntries(days.filter(() => r() < .5).map((d) => [d, r() < .5 ? { start: '13:00' } : { hours: 6 + Math.floor(r() * 7) }])) });
    const tok = C.encodePlan(f);
    const g = C.decodePlan(tok);
    assert.ok(g, tok);
    deq({ ...g, ramp: null }, { ...f, ramp: null });
    assert.equal(C.encodePlan(g), tok, 'stable');
    for (let d = 0; d < 7; d++) { const x = C.fastingFor(g, C.addDays('2026-01-04', d)); if (x) assert.ok(x.endMin <= 22 * 60 && x.startMin < x.endMin); }
  }
});

// ---------- [v1.9.0] QR code encoder ----------
// The fixtures were decoded back to their text with OpenCV (tools/qr_verify_v1.10.0.py) before being pinned here.
import { createHash } from 'node:crypto';
const Q = ctx.E2B_QR;
const hashOf = (q) => createHash('sha256').update(q.modules.map((r) => r.map((b) => (b ? 1 : 0)).join('')).join('\n')).digest('hex').slice(0, 16);
test('v1.10.0: QR output is pinned for known inputs (decoder-verified)', () => {
  const cases = [
    ['p1.l.1230.8.1', 1, 'M', 0, '1eb3fa022a899c14'],
    ['https://evalrjcom.github.io/eat2beat-sickness/#plan=p1.l.1230.8.0123456.0:-:7_3:1300:9_6:1400:-', 6, 'M', 6, 'e7d13bc48c8d3957'],
    ['héllo wörld ✓ 日本語 🍎', 3, 'M', 3, '7b91fe19e557e3b9'],
    ['a'.repeat(213), 10, 'M', 1, '15c53ebe74e54b2f']
  ];
  for (const [text, ver, ecl, mask, h] of cases) {
    const q = Q.encode(text);
    assert.deepEqual([q.version, q.ecl, q.mask, hashOf(q)], [ver, ecl, mask, h], text.slice(0, 20));
  }
  assert.equal(hashOf(Q.encode('p1.l.1230.8.1')), hashOf(Q.encode('p1.l.1230.8.1')), 'deterministic');
});
test('v1.10.0: QR structure — finders, timing, dark module, format and version info', () => {
  for (const n of [1, 20, 60, 100, 150, 200, 260]) {
    const q = Q.encode('z'.repeat(n)), m = q.modules, size = q.size;
    assert.equal(size, 17 + 4 * q.version); assert.equal(m.length, size); assert.ok(m.every((r) => r.length === size));
    for (const [ox, oy] of [[0, 0], [size - 7, 0], [0, size - 7]]) for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      const d = Math.max(Math.abs(x - 3), Math.abs(y - 3));
      assert.equal(m[oy + y][ox + x], d !== 2, `finder ${ox},${oy} @${x},${y}`);
    }
    for (let i = 8; i < size - 8; i++) { assert.equal(m[6][i], i % 2 === 0); assert.equal(m[i][6], i % 2 === 0); }
    assert.equal(m[size - 8][8], true, 'dark module');
    // Format info: both copies equal, a valid BCH(15,5) codeword, and matching the level/mask we report.
    const copy1 = [], copy2 = [];
    for (let i = 0; i <= 5; i++) copy1.push(m[i][8]); copy1.push(m[7][8], m[8][8], m[8][7]); for (let i = 9; i < 15; i++) copy1.push(m[8][14 - i]);
    for (let i = 0; i < 8; i++) copy2.push(m[8][size - 1 - i]); for (let i = 8; i < 15; i++) copy2.push(m[size - 15 + i][8]);
    assert.deepEqual(copy1, copy2, 'format copies agree');
    const raw = copy1.reduce((a, b, i) => a | ((b ? 1 : 0) << i), 0) ^ 0x5412;
    const fdata = raw >>> 10; // 5 data bits: level (2) + mask (3)
    assert.equal(fdata & 7, q.mask); assert.equal(fdata >>> 3, q.ecl === 'M' ? 0 : 1);
    let r = raw >>> 10; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    assert.equal(r & 0x3ff, raw & 0x3ff, 'format BCH');
    if (q.version >= 7) { // version info: two copies of an (18,6) BCH codeword
      let a = 0, b = 0;
      for (let i = 0; i < 18; i++) { a |= (m[Math.floor(i / 3)][size - 11 + (i % 3)] ? 1 : 0) << i; b |= (m[size - 11 + (i % 3)][Math.floor(i / 3)] ? 1 : 0) << i; }
      assert.equal(a, b); assert.equal(a >>> 12, q.version);
      let v = q.version; for (let i = 0; i < 12; i++) v = (v << 1) ^ ((v >>> 11) * 0x1f25);
      assert.equal(a & 0xfff, v & 0xfff, 'version BCH');
    }
  }
});
test('v1.10.0: QR capacity — every length encodes, versions never shrink, over-long and bad input give null', () => {
  const last = { M: 0, L: 0 }; // version grows with length within a level (L takes over past 213 bytes, at a smaller version)
  for (let n = 1; n <= 271; n++) { const q = Q.encode('k'.repeat(n)); assert.ok(q, 'len ' + n); assert.ok(q.version >= last[q.ecl], 'len ' + n); last[q.ecl] = q.version; }
  assert.equal(Q.encode('k'.repeat(272)), null);
  assert.equal(Q.encode('é'.repeat(135)).ecl, 'L', '270 UTF-8 bytes needs level L');
  assert.equal(Q.encode('é'.repeat(136)), null, '272 UTF-8 bytes is too long (counted in bytes, not characters)');
  for (const bad of ['', null, undefined, 5, {}, []]) assert.equal(Q.encode(bad), null);
  assert.equal(Q.encode('k'.repeat(213)).ecl, 'M'); assert.equal(Q.encode('k'.repeat(214)).ecl, 'L');
  assert.equal(Q.MAX_VERSION, 10);
});

// ---------- [v1.10.0] Colour contrast (parsed from the real CSS) ----------
test('v1.10.0: text and indicator colours meet WCAG AA in light and dark', () => {
  const css = read(`css/eat2beat_v${VERSION}.css`);
  const rgb = (hex) => { let h = hex.replace('#', ''); if (h.length === 3) h = [...h].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const mix = (a, b, p) => a.map((v, i) => Math.round(p * v + (1 - p) * b[i]));
  const vars = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], rgb(m[2])]));
  const base = css.replace(/@media \(prefers-color-scheme: dark\)\s*\{(?:[^{}]*\{[^}]*\})*\s*\}/g, ''); // rules that apply regardless of scheme
  const light = vars(base.match(/:root\s*\{([^}]*)\}/)[1]);
  const dark = { ...light, ...vars(css.match(/prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/)[1]) };
  const darkMedia = [...css.matchAll(/@media \(prefers-color-scheme: dark\)\s*\{([^@]*?\})\s*\}/g)].map((m) => m[1]).join('\n');
  const colourOf = (tok, pal) => tok.startsWith('#') ? rgb(tok) : pal[tok.match(/var\(--([\w-]+)\)/)[1]];
  for (const [name, pal, extra] of [['light', light, ''], ['dark', dark, darkMedia]]) {
    const need = (label, fg, bg, min) => assert.ok(ratio(fg, bg) >= min, `${name}: ${label} is ${ratio(fg, bg).toFixed(2)}:1 (need ${min}:1)`);
    need('muted on bg', pal.muted, pal.bg, 4.5); need('muted on card', pal.muted, pal.card, 4.5); need('muted on brand-soft', pal.muted, pal['brand-soft'], 4.5);
    need('brand on card', pal.brand, pal.card, 4.5); need('brand on brand-soft', pal.brand, pal['brand-soft'], 4.5);
    need('primary button', pal['brand-ink'], pal.brand, 4.5); need('danger on card', pal.danger, pal.card, 4.5); need('ink on warn', pal.ink, pal['warn-bg'], 4.5);
    // Heatmap day numbers: each level's text colour on its background.
    for (let n = 1; n <= 5; n++) {
      const rule = base.match(new RegExp(`\\.hm-cell\\.l${n}\\s*\\{([^}]*)\\}`, 'g')).join(' ');
      const pct = rule.match(/color-mix\(in srgb, var\(--brand\) (\d+)%, var\(--card\)\)/);
      const bg = pct ? mix(pal.brand, pal.card, Number(pct[1]) / 100) : n === 5 ? pal.brand : pal.line;
      let tok = (rule.match(/[^-]color:\s*([^;}]+)/g) || []).pop();
      tok = tok ? tok.replace(/^[^c]*color:\s*/, '').trim() : 'var(--ink)';
      const o = extra && extra.match(new RegExp(`\\.hm-cell\\.l${n}\\s*\\{\\s*color:\\s*([^;}]+)`)); // dark-only override
      need(`heatmap level ${n} number`, colourOf(o ? o[1].trim() : tok, pal), bg, 4.5);
    }
    // The "complete day" ring sits on level 5 and is a non-text indicator (3:1).
    const ring = name === 'dark' ? pal['brand-ink'] : rgb(base.match(/\.hm-cell\.full\s*\{[^}]*#([0-9a-fA-F]{6})/)[1]);
    need('complete-day ring on level 5', ring, pal.brand, 3);
  }
  assert.ok(/\.hm-cell\.fm::after \{ content: '✕'; \}/.test(css), 'missed-window glyph is not faded');
});

console.log(`\n${passed} passed, ${failed} failed — ${D.FOODS.length} foods, ${D.ILLNESSES.length} illnesses, ${D.RECIPES.length} recipes.`);
if (failed) process.exit(1);
