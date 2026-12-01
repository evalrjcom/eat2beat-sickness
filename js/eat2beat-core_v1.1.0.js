/*!
 * eat2beat-core_v1.1.0.js — Eat2Beat Sickness pure logic (v1.1.0)
 * No DOM access: date keys, scoring, streaks, state sanitising, day planner.
 * Loaded by the UI and by tests/validate_v1.1.0.mjs.
 */
(function (root) {
  'use strict';

  const D = root.E2B_DATA;
  if (!D) throw new Error('eat2beat-core: E2B_DATA not loaded');

  const SCHEMA = 1;
  const MAX_DAYS = 730;          // retain two years of logs
  const MAX_PER_OCCASION = 25;   // hard cap per meal (guards imports/bloat)
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  // O(1) lookups built once.
  const FOOD_BY_ID = new Map(D.FOODS.map(function (f) { return [f.id, f]; }));
  const ILL_BY_ID = new Map(D.ILLNESSES.map(function (i) { return [i.id, i]; }));
  const OCC_IDS = D.OCCASIONS.map(function (o) { return o.id; });

  // ---------- Dates (local time — never toISOString, which is UTC) ----------
  const pad = function (n) { return (n < 10 ? '0' : '') + n; };
  function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseKey(k) {
    if (typeof k !== 'string' || !DATE_RE.test(k)) return null;
    const p = k.split('-').map(Number);
    const d = new Date(p[0], p[1] - 1, p[2]);
    // Reject rollovers such as 2026-02-31.
    return (d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2]) ? d : null;
  }
  function addDays(k, n) {
    const d = parseKey(k);
    if (!d) return null;
    d.setDate(d.getDate() + n); // DST-safe: works on calendar days, not ms
    return keyOf(d);
  }
  function todayKey(now) { return keyOf(now || new Date()); }

  // ---------- State ----------
  function emptyDay() {
    const o = {};
    OCC_IDS.forEach(function (id) { o[id] = []; });
    return o;
  }
  function defaultState() {
    return { schema: SCHEMA, favorites: [], focus: [], log: {} };
  }
  function uniqueValid(arr, validMap, cap) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < arr.length && out.length < cap; i++) {
      const v = arr[i];
      if (typeof v === 'string' && validMap.has(v) && !seen.has(v)) { seen.add(v); out.push(v); }
    }
    return out;
  }
  /** Validate untrusted state (localStorage or imported file). Never throws. */
  function sanitizeState(raw) {
    const s = defaultState();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return s;
    s.favorites = uniqueValid(raw.favorites, FOOD_BY_ID, D.FOODS.length);
    s.focus = uniqueValid(raw.focus, ILL_BY_ID, D.ILLNESSES.length);
    const log = raw.log;
    if (log && typeof log === 'object' && !Array.isArray(log)) {
      // Only own, well-formed, real calendar dates survive (blocks __proto__ etc.).
      const keys = Object.keys(log).filter(function (k) { return parseKey(k) !== null; }).sort();
      keys.slice(-MAX_DAYS).forEach(function (k) {
        const day = log[k];
        if (!day || typeof day !== 'object' || Array.isArray(day)) return;
        const clean = emptyDay();
        let any = false;
        OCC_IDS.forEach(function (o) {
          clean[o] = uniqueValid(day[o], FOOD_BY_ID, MAX_PER_OCCASION);
          if (clean[o].length) any = true;
        });
        if (any) s.log[k] = clean;
      });
    }
    return s;
  }
  function pruneLog(state) {
    const keys = Object.keys(state.log).sort();
    for (let i = 0; i < keys.length - MAX_DAYS; i++) delete state.log[keys[i]];
  }

  // ---------- Scoring ----------
  /** 5x5x5 score for one day: distinct foods, systems covered, occasions used. */
  function scoreDay(day) {
    const foods = new Set();
    const systems = new Set();
    let occasions = 0;
    if (day) {
      OCC_IDS.forEach(function (o) {
        const list = day[o] || [];
        if (list.length) occasions++;
        list.forEach(function (id) {
          const f = FOOD_BY_ID.get(id);
          if (!f) return;
          foods.add(id);
          f.sys.forEach(function (x) { systems.add(x); });
        });
      });
    }
    const r = { foods: foods.size, systems: systems, systemCount: systems.size, occasions: occasions };
    r.complete = r.foods >= 5 && r.systemCount === 5 && r.occasions === 5;
    return r;
  }
  /** Consecutive complete days ending today (or yesterday if today isn't done yet). */
  function streak(state, tKey) {
    let k = tKey;
    if (!scoreDay(state.log[k]).complete) k = addDays(k, -1);
    let n = 0;
    while (k && n <= MAX_DAYS && scoreDay(state.log[k]).complete) { n++; k = addDays(k, -1); }
    return n;
  }

  // ---------- Planner ----------
  function fitsFor(f) {
    if (f.cautions.indexOf('alcohol') !== -1) return ['d'];
    return D.CATEGORY_FIT[f.cat] || OCC_IDS;
  }
  /**
   * Build a 5x5x5 day: >=5 distinct foods covering all 5 systems, with every
   * occasion filled. Greedy weighted set cover — O(F * picks), F≈170.
   * opts: { favorites:[], focus:[], rand:fn, avoidCautions:bool, existing:day }
   * [v1.1.0] `existing` = what's already logged today. The plan now only ADDS
   * what's missing (systems, occasions, food count) instead of ignoring the log,
   * so "Plan my day" at 3 pm completes the day rather than duplicating it.
   * Returns slots containing only the suggested additions.
   */
  function planDay(opts) {
    opts = opts || {};
    const rand = typeof opts.rand === 'function' ? opts.rand : Math.random;
    const fav = new Set(opts.favorites || []);
    const existing = opts.existing || null; // [v1.1.0]
    const focusIll = (opts.focus || []).map(function (id) { return ILL_BY_ID.get(id); }).filter(Boolean);
    const keyFood = new Set();
    const focusSys = new Set();
    focusIll.forEach(function (ill) {
      ill.keyFoods.forEach(function (kf) { keyFood.add(kf[0]); });
      ill.systems.forEach(function (s) { focusSys.add(s); });
    });

    // Alcohol and other flagged foods are only auto-suggested if the user favourited them.
    const pool = D.FOODS.filter(function (f) {
      if (fav.has(f.id)) return true;
      if (f.cautions.indexOf('alcohol') !== -1) return false;
      if (opts.avoidCautions && f.cautions.length) return false;
      return true;
    });
    const base = new Map();
    pool.forEach(function (f) {
      let s = f.sys.length * 2;
      if (fav.has(f.id)) s += 6;
      if (keyFood.has(f.id)) s += 4;
      f.sys.forEach(function (x) { if (focusSys.has(x)) s += 1; });
      s += rand() * 3; // variety between plans
      base.set(f.id, s);
    });

    const chosen = [];
    const chosenSet = new Set();
    const covered = new Set();
    const pick = function (f) { chosen.push(f); chosenSet.add(f.id); f.sys.forEach(function (x) { covered.add(x); }); };

    // [v1.1.0] Seed coverage from the existing log: already-eaten foods count
    // toward systems and the 5-food total, and are never re-suggested.
    const slots = emptyDay();
    const usedOcc = new Set();
    let existingCount = 0;
    if (existing) {
      OCC_IDS.forEach(function (o) {
        const list = Array.isArray(existing[o]) ? existing[o] : [];
        if (list.length) usedOcc.add(o);
        list.forEach(function (id) {
          const f = FOOD_BY_ID.get(id);
          if (!f || chosenSet.has(id)) return;
          chosenSet.add(id); existingCount++;
          f.sys.forEach(function (x) { covered.add(x); });
        });
      });
    }
    const totalFoods = function () { return existingCount + chosen.length; };
    const occFilled = function (o) { return usedOcc.has(o) || slots[o].length > 0; };

    // 1) Cover all five systems.
    while (covered.size < 5) {
      let best = null, bestScore = -Infinity;
      for (let i = 0; i < pool.length; i++) {
        const f = pool[i];
        if (chosenSet.has(f.id)) continue;
        let gain = 0;
        f.sys.forEach(function (x) { if (!covered.has(x)) gain++; });
        if (!gain) continue;
        const sc = gain * 10 + base.get(f.id);
        if (sc > bestScore) { bestScore = sc; best = f; }
      }
      if (!best) break; // dataset guarantees coverage; defensive exit
      pick(best);
    }

    // 2) Ensure every occasion can be filled, then top up to 5 foods.
    const byScore = pool.slice().sort(function (a, b) { return base.get(b.id) - base.get(a.id); });
    // Assign most-constrained foods first; [v1.1.0] prefer still-empty occasions
    // (counting the existing log) before stacking onto used ones.
    const load = function (o) { return slots[o].length + (usedOcc.has(o) ? 1 : 0); };
    const assign = function (f) {
      const fits = fitsFor(f);
      let target = fits[0], min = Infinity;
      fits.forEach(function (o) { if (load(o) < min) { min = load(o); target = o; } });
      slots[target].push(f.id);
    };
    chosen.slice().sort(function (a, b) { return fitsFor(a).length - fitsFor(b).length; }).forEach(assign);

    OCC_IDS.forEach(function (o) {
      if (occFilled(o)) return; // [v1.1.0] occasions already logged count as filled
      const f = byScore.find(function (x) { return !chosenSet.has(x.id) && fitsFor(x).indexOf(o) !== -1; });
      if (f) { pick(f); slots[o].push(f.id); }
    });
    for (let i = 0; totalFoods() < 5 && i < byScore.length; i++) { // [v1.1.0] count existing foods
      const f = byScore[i];
      if (chosenSet.has(f.id)) continue;
      pick(f); assign(f);
    }
    return slots;
  }

  /** Illnesses ranked by how well a food supports them. */
  function illnessesForFood(food) {
    return D.ILLNESSES.map(function (ill) {
      const key = ill.keyFoods.find(function (kf) { return kf[0] === food.id; });
      let overlap = 0;
      food.sys.forEach(function (s) { if (ill.systems.indexOf(s) !== -1) overlap++; });
      return { ill: ill, key: key ? key[1] : '', score: (key ? 10 : 0) + overlap };
    }).filter(function (x) { return x.score > 0; })
      .sort(function (a, b) { return b.score - a.score || a.ill.name.localeCompare(b.ill.name); });
  }

  /** Foods ranked by support for an illness's systems (excluding its key foods). */
  function foodsForIllness(ill, limit) {
    const key = new Set(ill.keyFoods.map(function (k) { return k[0]; }));
    return D.FOODS.filter(function (f) { return !key.has(f.id); })
      .map(function (f) {
        let o = 0;
        f.sys.forEach(function (s) { if (ill.systems.indexOf(s) !== -1) o++; });
        return { f: f, o: o };
      })
      .filter(function (x) { return x.o > 0; })
      .sort(function (a, b) { return b.o - a.o || b.f.sys.length - a.f.sys.length || a.f.name.localeCompare(b.f.name); })
      .slice(0, limit || 12)
      .map(function (x) { return x.f; });
  }

  root.E2B_CORE = Object.freeze({
    SCHEMA: SCHEMA, MAX_DAYS: MAX_DAYS, MAX_PER_OCCASION: MAX_PER_OCCASION,
    FOOD_BY_ID: FOOD_BY_ID, ILL_BY_ID: ILL_BY_ID, OCC_IDS: OCC_IDS,
    keyOf: keyOf, parseKey: parseKey, addDays: addDays, todayKey: todayKey,
    emptyDay: emptyDay, defaultState: defaultState, sanitizeState: sanitizeState, pruneLog: pruneLog,
    scoreDay: scoreDay, streak: streak, planDay: planDay, fitsFor: fitsFor,
    illnessesForFood: illnessesForFood, foodsForIllness: foodsForIllness
  });
})(typeof window !== 'undefined' ? window : globalThis);
