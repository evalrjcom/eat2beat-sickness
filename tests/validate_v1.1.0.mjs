// validate_v1.1.0.mjs — Eat2Beat Sickness v1.1.0 test suite.
// Run: node tests/validate_v1.1.0.mjs   (Node 18+, no dependencies)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const VERSION = '1.1.0';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({});
for (const f of [`js/eat2beat-data_v${VERSION}.js`, `js/eat2beat-core_v${VERSION}.js`]) {
  vm.runInContext(readFileSync(join(root, f), 'utf8'), ctx, { filename: f });
}
const D = ctx.E2B_DATA, C = ctx.E2B_CORE;
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('  ✓', name); };

console.log(`Eat2Beat v${VERSION} tests`);

test('version strings agree across files', () => {
  assert.equal(D.VERSION, VERSION);
  const files = ['index.html', 'sw.js', `js/eat2beat_v${VERSION}.js`, `css/eat2beat_v${VERSION}.css`];
  for (const f of files) assert.ok(readFileSync(join(root, f), 'utf8').includes(VERSION), f + ' missing version');
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)) assert.ok(sw.includes('./' + m[1]), 'sw.js does not precache ' + m[1]);
  for (const m of sw.matchAll(/'\.\/([^']+\.(?:js|css|png|svg|webmanifest|html))'/g)) readFileSync(join(root, m[1])); // every precached file exists
});

test('food ids unique, fields valid', () => {
  const ids = new Set();
  for (const f of D.FOODS) {
    assert.match(f.id, /^[a-z0-9-]+$/);
    assert.ok(!ids.has(f.id), 'duplicate ' + f.id); ids.add(f.id);
    assert.ok(D.CATEGORIES[f.cat], 'bad category ' + f.cat);
    assert.ok(f.sys.length >= 1 && f.sys.length <= 5, f.id);
    assert.equal(new Set(f.sys).size, f.sys.length, 'dup system in ' + f.id);
    for (const s of f.sys) assert.ok(D.SYSTEMS[s], 'bad system ' + s + ' in ' + f.id);
    for (const c of f.cautions) assert.ok(D.CAUTIONS[c], 'bad caution ' + c);
  }
  assert.ok(D.FOODS.length >= 150, 'expected 150+ foods, got ' + D.FOODS.length);
});

test('every system and occasion is reachable', () => {
  for (const s of D.SYSTEM_ORDER) assert.ok(D.FOODS.filter((f) => f.sys.includes(s)).length >= 10, s);
  for (const o of C.OCC_IDS) assert.ok(D.FOODS.some((f) => C.fitsFor(f).includes(o)), o);
});

test('illness key foods and systems resolve', () => {
  for (const ill of D.ILLNESSES) {
    assert.ok(ill.systems.length);
    for (const s of ill.systems) assert.ok(D.SYSTEMS[s]);
    for (const [id] of ill.keyFoods) assert.ok(C.FOOD_BY_ID.has(id), ill.id + ' -> ' + id);
    assert.ok(C.foodsForIllness(ill, 12).length > 0);
  }
});

test('date helpers are local, rollover- and DST-safe', () => {
  assert.equal(C.addDays('2026-03-08', 1), '2026-03-09'); // US DST start
  assert.equal(C.addDays('2026-11-01', 1), '2026-11-02'); // US DST end
  assert.equal(C.addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.parseKey('2026-02-31'), null);
  assert.equal(C.parseKey('2026-2-3'), null);
  assert.equal(C.parseKey('__proto__'), null);
});

test('planner always yields a complete 5x5x5 day', () => {
  let seed = 42;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const combos = [{}, { favorites: ['walnuts', 'salmon', 'coffee'] }, { focus: ['cancer', 'heart'] },
    { favorites: ['beer'], focus: ['mood'] }, { avoidCautions: true }];
  for (const base of combos) for (let i = 0; i < 300; i++) {
    const slots = C.planDay({ ...base, rand });
    const sc = C.scoreDay(slots);
    assert.ok(sc.complete, 'incomplete plan ' + JSON.stringify(slots));
    const all = Object.values(slots).flat();
    assert.equal(new Set(all).size, all.length, 'duplicate food in plan');
    if (!(base.favorites || []).includes('beer')) assert.ok(!all.includes('beer') && !all.includes('red-wine'), 'alcohol auto-suggested');
    for (const o of C.OCC_IDS) for (const id of slots[o]) assert.ok(C.fitsFor(C.FOOD_BY_ID.get(id)).includes(o), id + ' misplaced in ' + o);
  }
});

// [v1.1.0] planner must COMPLETE a partially logged day, never duplicate it.
test('planner completes partial days without duplicates', () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const ids = D.FOODS.map((f) => f.id);
  for (let i = 0; i < 1000; i++) {
    const existing = C.emptyDay();
    const n = Math.floor(rand() * 7);
    for (let j = 0; j < n; j++) {
      const o = C.OCC_IDS[Math.floor(rand() * 5)], id = ids[Math.floor(rand() * ids.length)];
      if (!existing[o].includes(id)) existing[o].push(id);
    }
    const add = C.planDay({ existing, rand });
    const merged = C.emptyDay();
    for (const o of C.OCC_IDS) merged[o] = [...existing[o], ...add[o]];
    assert.ok(C.scoreDay(merged).complete, 'not completed: ' + JSON.stringify({ existing, add }));
    const before = new Set(Object.values(existing).flat());
    for (const id of Object.values(add).flat()) assert.ok(!before.has(id), 're-suggested logged food ' + id);
  }
  const full = { b: ['blueberries'], s1: ['walnuts'], l: ['salmon'], s2: ['dark-chocolate'], d: ['broccoli'] };
  assert.equal(Object.values(C.planDay({ existing: full })).flat().length, 0, 'complete day should need nothing');
});

test('safety cautions present where clinically expected', () => {
  const has = (id, c) => C.FOOD_BY_ID.get(id).cautions.includes(c);
  for (const id of ['kale', 'spinach', 'natto', 'parsley', 'collard-greens']) assert.ok(has(id, 'vitk'), id + ' vitk');
  assert.ok(has('grapefruit', 'grapefruit') && has('seaweed', 'iodine') && has('swordfish', 'mercury'));
  for (const id of ['beer', 'red-wine']) assert.ok(has(id, 'alcohol'));
});

test('sanitizeState rejects hostile / malformed input', () => {
  const hostile = JSON.parse('{"__proto__":{"x":1},"favorites":["walnuts","walnuts","<img src=x>",5],"focus":["cancer","nope"],' +
    '"log":{"__proto__":{"b":["walnuts"]},"2026-02-31":{"b":["walnuts"]},"2026-11-30":{"b":["walnuts","bogus"],"d":"str","zz":["salmon"]}}}');
  const s = C.sanitizeState(hostile);
  assert.deepEqual([...s.favorites], ['walnuts']);
  assert.deepEqual([...s.focus], ['cancer']);
  assert.deepEqual(Object.keys(s.log), ['2026-11-30']);
  assert.deepEqual([...s.log['2026-11-30'].b], ['walnuts']);
  assert.deepEqual([...s.log['2026-11-30'].d], []);
  assert.equal(({}).x, undefined);
  for (const bad of [null, 1, 'x', [], { log: [] }]) assert.deepEqual(Object.keys(C.sanitizeState(bad).log), []);
  const big = { log: {} };
  for (let i = 0; i < 1000; i++) big.log[C.addDays('2020-01-01', i)] = { b: ['walnuts'] };
  assert.equal(Object.keys(C.sanitizeState(big).log).length, C.MAX_DAYS);
});

test('scoreDay and streak', () => {
  const full = { b: ['blueberries'], s1: ['walnuts'], l: ['salmon'], s2: ['dark-chocolate'], d: ['broccoli'] };
  assert.ok(C.scoreDay(full).complete);
  assert.ok(!C.scoreDay({ b: ['walnuts', 'salmon', 'coffee', 'oats', 'kale'] }).complete); // 1 occasion only
  const st = { log: { '2026-11-28': full, '2026-11-29': full, '2026-11-30': full } };
  assert.equal(C.streak(st, '2026-11-30'), 3);
  assert.equal(C.streak(st, '2026-12-01'), 3); // today not done yet keeps the streak
  assert.equal(C.streak(st, '2026-12-02'), 0);
});

console.log(`\n${passed} tests passed — ${D.FOODS.length} foods, ${D.ILLNESSES.length} illnesses.`);
