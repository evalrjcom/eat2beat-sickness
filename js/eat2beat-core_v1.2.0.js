/*!
 * eat2beat-core_v1.2.0.js — Eat2Beat Sickness pure logic (v1.2.0)
 * No DOM access. [v1.2.0] Now a factory: E2B_CORE_FACTORY(D) is called once the
 * dataset has been built from the on-demand JSON files, and by the Node tests.
 *
 * Covers: local-date keys, household store (schema 2) + v1 migration and
 * sanitising, 5x5x5 scoring/streaks, day & week planner, weekly variety,
 * recent foods, "missing today" nudges, grocery list, recipes, monthly
 * heatmap, range stats for the doctor report, risk-profile summaries,
 * ingredient-label matching and the reminders calendar (.ics) export.
 */
(function (root) {
  'use strict';

  function factory(D) {
    if (!D || !Array.isArray(D.FOODS)) throw new Error('eat2beat-core: dataset missing');

    const SCHEMA = 2;
    const MAX_DAYS = 730;          // retain two years of logs per profile
    const MAX_PER_OCCASION = 25;   // hard cap per meal (guards imports/bloat)
    const MAX_PROFILES = 8;
    const MAX_TEMPLATES = 50;
    const MAX_TEMPLATE_FOODS = 15;
    const MAX_EXTRA = 100;
    const VARIETY_TARGET = 30;     // "30 different plants a week" (American Gut Project)
    const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
    const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
    const PID_RE = /^p[a-z0-9]{1,15}$/;
    const TID_RE = /^t[a-z0-9]{1,15}$/;
    const XID_RE = /^x[a-z0-9]{1,15}$/;
    const LANGS = ['en', 'es', 'zh'];

    // O(1) lookups built once.
    const FOOD_BY_ID = new Map(D.FOODS.map(function (f) { return [f.id, f]; }));
    const ILL_BY_ID = new Map(D.ILLNESSES.map(function (i) { return [i.id, i]; }));
    const RECIPE_BY_ID = new Map((D.RECIPES || []).map(function (r) { return [r.id, r]; }));
    const OCC_IDS = D.OCCASIONS.map(function (o) { return o.id; });
    const DEFAULT_TIMES = { b: '08:00', s1: '10:30', l: '12:30', s2: '15:30', d: '18:30' };
    const own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
    const isObj = function (v) { return !!v && typeof v === 'object' && !Array.isArray(v); };
    const cleanText = function (v, max) {
      // Strip control chars; collapse whitespace; cap length.
      return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
    };

    // ---------- Dates (local time — never toISOString, which is UTC) ----------
    const pad = function (n) { return (n < 10 ? '0' : '') + n; };
    function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
    function parseKey(k) {
      if (typeof k !== 'string' || !DATE_RE.test(k)) return null;
      const p = k.split('-').map(Number);
      const d = new Date(p[0], p[1] - 1, p[2]);
      return (d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2]) ? d : null; // rejects 2026-02-31
    }
    function addDays(k, n) {
      const d = parseKey(k);
      if (!d) return null;
      d.setDate(d.getDate() + n); // DST-safe: calendar days, not ms
      return keyOf(d);
    }
    function todayKey(now) { return keyOf(now || new Date()); }

    // ---------- Store (schema 2: household) ----------
    function emptyDay() { const o = {}; OCC_IDS.forEach(function (id) { o[id] = []; }); return o; }
    function defaultProfile(name) { return { name: cleanText(name, 24) || 'Me', favorites: [], focus: [], family: [], log: {}, week: null }; }
    function defaultSettings() {
      return { lang: 'en', nudgeHour: 15, reminders: { enabled: false, times: Object.assign({}, DEFAULT_TIMES) } };
    }
    function defaultStore() {
      return {
        schema: SCHEMA, active: 'p1', order: ['p1'],
        profiles: { p1: defaultProfile('Me') },
        shared: { templates: [], grocery: { checked: [], extra: [], scope: 'me' } },
        settings: defaultSettings()
      };
    }
    function uniqueValid(arr, valid, cap) {
      if (!Array.isArray(arr)) return [];
      const seen = new Set(), out = [];
      for (let i = 0; i < arr.length && out.length < cap; i++) {
        const v = arr[i];
        if (typeof v === 'string' && valid(v) && !seen.has(v)) { seen.add(v); out.push(v); }
      }
      return out;
    }
    const isFood = function (v) { return FOOD_BY_ID.has(v); };
    const isIll = function (v) { return ILL_BY_ID.has(v); };
    function sanitizeDay(day) {
      if (!isObj(day)) return null;
      const clean = emptyDay();
      let any = false;
      OCC_IDS.forEach(function (o) {
        clean[o] = uniqueValid(day[o], isFood, MAX_PER_OCCASION);
        if (clean[o].length) any = true;
      });
      return any ? clean : null;
    }
    function sanitizeLog(log) {
      const out = {};
      if (!isObj(log)) return out;
      // Only own, real calendar dates survive (blocks __proto__ & friends).
      Object.keys(log).filter(function (k) { return parseKey(k) !== null; }).sort().slice(-MAX_DAYS)
        .forEach(function (k) { const d = sanitizeDay(log[k]); if (d) out[k] = d; });
      return out;
    }
    function sanitizeWeek(w) {
      if (!isObj(w) || !parseKey(w.start) || !isObj(w.days)) return null;
      const days = {};
      for (let i = 0; i < 7; i++) {
        const k = addDays(w.start, i);
        const d = own(w.days, k) ? sanitizeDay(w.days[k]) : null;
        days[k] = d || emptyDay();
      }
      return { start: w.start, days: days };
    }
    function sanitizeProfile(raw) {
      const p = defaultProfile(raw && raw.name);
      if (!isObj(raw)) return p;
      p.favorites = uniqueValid(raw.favorites, isFood, D.FOODS.length);
      p.focus = uniqueValid(raw.focus, isIll, D.ILLNESSES.length);
      p.family = uniqueValid(raw.family, isIll, D.ILLNESSES.length);
      p.log = sanitizeLog(raw.log);
      p.week = sanitizeWeek(raw.week);
      return p;
    }
    /** v1.x single-user state → profile (kept for migration & legacy backups). */
    const sanitizeState = sanitizeProfile;
    function sanitizeSettings(raw) {
      const s = defaultSettings();
      if (!isObj(raw)) return s;
      if (LANGS.indexOf(raw.lang) !== -1) s.lang = raw.lang;
      const nh = Number(raw.nudgeHour);
      if (Number.isInteger(nh) && nh >= 0 && nh <= 23) s.nudgeHour = nh;
      if (isObj(raw.reminders)) {
        s.reminders.enabled = raw.reminders.enabled === true;
        if (isObj(raw.reminders.times)) OCC_IDS.forEach(function (o) {
          if (TIME_RE.test(raw.reminders.times[o])) s.reminders.times[o] = raw.reminders.times[o];
        });
      }
      return s;
    }
    function sanitizeShared(raw) {
      const out = { templates: [], grocery: { checked: [], extra: [], scope: 'me' } };
      if (!isObj(raw)) return out;
      const tids = new Set();
      (Array.isArray(raw.templates) ? raw.templates : []).forEach(function (t) {
        if (out.templates.length >= MAX_TEMPLATES || !isObj(t) || !TID_RE.test(t.id) || tids.has(t.id)) return;
        const name = cleanText(t.name, 40);
        const foods = uniqueValid(t.foods, isFood, MAX_TEMPLATE_FOODS);
        if (!name || !foods.length) return;
        tids.add(t.id);
        out.templates.push({ id: t.id, name: name, foods: foods });
      });
      const g = isObj(raw.grocery) ? raw.grocery : {};
      out.grocery.checked = uniqueValid(g.checked, isFood, D.FOODS.length);
      out.grocery.scope = g.scope === 'all' ? 'all' : 'me';
      const xids = new Set();
      (Array.isArray(g.extra) ? g.extra : []).forEach(function (x) {
        if (out.grocery.extra.length >= MAX_EXTRA || !isObj(x) || !XID_RE.test(x.id) || xids.has(x.id)) return;
        const text = cleanText(x.text, 60);
        if (!text) return;
        xids.add(x.id);
        out.grocery.extra.push({ id: x.id, text: text, done: x.done === true });
      });
      return out;
    }
    /**
     * Validate an untrusted store (localStorage, cross-tab event, imported backup).
     * Never throws. Migrates v1 single-user state into profile "p1".
     */
    function sanitizeStore(raw) {
      const s = defaultStore();
      if (!isObj(raw)) return s;
      if (raw.schema !== SCHEMA) {
        // v1 shape: { favorites, focus, log } at the top level.
        if (isObj(raw.log) || Array.isArray(raw.favorites) || Array.isArray(raw.focus)) {
          s.profiles.p1 = sanitizeProfile(Object.assign({ name: 'Me' }, raw));
        }
        return s;
      }
      const profiles = {}, order = [];
      const srcOrder = Array.isArray(raw.order) ? raw.order : [];
      const keys = isObj(raw.profiles) ? Object.keys(raw.profiles) : [];
      srcOrder.concat(keys).forEach(function (id) {
        if (order.length >= MAX_PROFILES || typeof id !== 'string' || !PID_RE.test(id) || own(profiles, id) || !own(raw.profiles, id)) return;
        profiles[id] = sanitizeProfile(raw.profiles[id]);
        order.push(id);
      });
      if (order.length) { s.profiles = profiles; s.order = order; }
      s.active = order.indexOf(raw.active) !== -1 ? raw.active : s.order[0];
      s.shared = sanitizeShared(raw.shared);
      s.settings = sanitizeSettings(raw.settings);
      return s;
    }
    function pruneLog(profile) {
      const keys = Object.keys(profile.log).sort();
      for (let i = 0; i < keys.length - MAX_DAYS; i++) delete profile.log[keys[i]];
    }
    /** Family-history conditions are always part of the focus (set automatically). */
    function effectiveFocus(profile) {
      const s = new Set(profile.focus);
      profile.family.forEach(function (f) { s.add(f); });
      return Array.from(s);
    }

    // ---------- Scoring ----------
    function scoreDay(day) {
      const foods = new Set(), systems = new Set();
      let occasions = 0;
      if (day) OCC_IDS.forEach(function (o) {
        const list = day[o] || [];
        if (list.length) occasions++;
        list.forEach(function (id) {
          const f = FOOD_BY_ID.get(id);
          if (!f) return;
          foods.add(id);
          f.sys.forEach(function (x) { systems.add(x); });
        });
      });
      const r = { foods: foods.size, foodSet: foods, systems: systems, systemCount: systems.size, occasions: occasions };
      r.complete = r.foods >= 5 && r.systemCount === 5 && r.occasions === 5;
      return r;
    }
    function missingSystems(day) {
      const have = scoreDay(day).systems;
      return D.SYSTEM_ORDER.filter(function (s) { return !have.has(s); });
    }
    /** Consecutive complete days ending today (or yesterday if today isn't done yet). */
    function streak(log, tKey) {
      let k = tKey;
      if (!scoreDay(log[k]).complete) k = addDays(k, -1);
      let n = 0;
      while (k && n <= MAX_DAYS && scoreDay(log[k]).complete) { n++; k = addDays(k, -1); }
      return n;
    }
    /** Longest run of complete days anywhere in the log. O(days). */
    function bestStreak(log) {
      const keys = Object.keys(log).filter(function (k) { return scoreDay(log[k]).complete; }).sort();
      let best = 0, run = 0, prev = null;
      keys.forEach(function (k) {
        run = prev && addDays(prev, 1) === k ? run + 1 : 1;
        if (run > best) best = run;
        prev = k;
      });
      return best;
    }

    // ---------- Variety, recents, nudges ----------
    /** Rolling 7 days ending at tKey: distinct foods and distinct plant foods. */
    function weeklyVariety(log, tKey) {
      const foods = new Set(), plants = new Set();
      for (let i = 0; i < 7; i++) {
        const d = log[addDays(tKey, -i)];
        if (!d) continue;
        OCC_IDS.forEach(function (o) { (d[o] || []).forEach(function (id) {
          const f = FOOD_BY_ID.get(id);
          if (!f) return;
          foods.add(id);
          if (f.plant) plants.add(id);
        }); });
      }
      return { foods: foods.size, plants: plants.size, target: VARIETY_TARGET, plantSet: plants };
    }
    /** Most recently logged distinct foods (newest day first, later meals first). */
    function recentFoods(log, tKey, n, lookback) {
      const out = [], seen = new Set();
      const max = n || 10;
      for (let i = 0; i < (lookback || 45) && out.length < max; i++) {
        const d = log[addDays(tKey, -i)];
        if (!d) continue;
        for (let j = OCC_IDS.length - 1; j >= 0 && out.length < max; j--) {
          const list = d[OCC_IDS[j]] || [];
          for (let x = list.length - 1; x >= 0 && out.length < max; x--) {
            if (!seen.has(list[x]) && FOOD_BY_ID.has(list[x])) { seen.add(list[x]); out.push(list[x]); }
          }
        }
      }
      return out;
    }
    /** Best occasion to log a snack-style quick add at a given hour. */
    function occasionForHour(h) {
      if (h < 10) return 'b';
      if (h < 12) return 's1';
      if (h < 14) return 'l';
      if (h < 17) return 's2';
      return 'd';
    }
    /**
     * Up to n foods that close today's missing systems, favorites first, never
     * already eaten today, no alcohol. Each pick maximises newly covered systems.
     */
    function nudgeFoods(day, favorites, n) {
      const missing = new Set(missingSystems(day));
      if (!missing.size) return [];
      const eaten = scoreDay(day).foodSet;
      const fav = new Set(favorites || []);
      const picks = [];
      const remaining = new Set(missing);
      const pool = D.FOODS.filter(function (f) { return !eaten.has(f.id) && f.cautions.indexOf('alcohol') === -1; });
      while (picks.length < (n || 3)) {
        let best = null, bestScore = -1;
        for (let i = 0; i < pool.length; i++) {
          const f = pool[i];
          if (picks.indexOf(f) !== -1) continue;
          let gain = 0;
          f.sys.forEach(function (s) { if (remaining.has(s)) gain += 10; else if (missing.has(s)) gain += 1; });
          if (!gain) continue;
          const sc = gain + (fav.has(f.id) ? 6 : 0) + f.sys.length * 0.1;
          if (sc > bestScore) { bestScore = sc; best = f; }
        }
        if (!best) break;
        picks.push(best);
        best.sys.forEach(function (s) { remaining.delete(s); });
        // Once every missing system is covered, later picks still aim at the missing set (backups/alternatives).
        if (!remaining.size) missing.forEach(function (s) { remaining.add(s); });
      }
      return picks.map(function (f) { return f.id; });
    }

    // ---------- Planner ----------
    function fitsFor(f) {
      if (f.cautions.indexOf('alcohol') !== -1) return ['d'];
      return D.CATEGORY_FIT[f.cat] || OCC_IDS;
    }
    /**
     * Build/complete a 5x5x5 day: >=5 distinct foods covering all 5 systems,
     * every occasion filled. Greedy weighted set cover — O(F·k), F≈170.
     * opts: { favorites, focus, rand, avoidCautions, existing:day,
     *         penalize:Set (v1.2.0 — foods already planned this week, for variety) }
     * Returns only the suggested additions.
     */
    function planDay(opts) {
      opts = opts || {};
      const rand = typeof opts.rand === 'function' ? opts.rand : Math.random;
      const fav = new Set(opts.favorites || []);
      const existing = opts.existing || null;
      const penal = opts.penalize instanceof Set ? opts.penalize : null;
      const focusIll = (opts.focus || []).map(function (id) { return ILL_BY_ID.get(id); }).filter(Boolean);
      const keyFood = new Set(), focusSys = new Set();
      focusIll.forEach(function (ill) {
        ill.keyFoods.forEach(function (kf) { keyFood.add(kf[0]); });
        ill.systems.forEach(function (s) { focusSys.add(s); });
      });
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
        if (penal && penal.has(f.id)) s -= 5; // [v1.2.0] weekly variety
        s += rand() * 3;
        base.set(f.id, s);
      });

      const chosen = [], chosenSet = new Set(), covered = new Set();
      const pick = function (f) { chosen.push(f); chosenSet.add(f.id); f.sys.forEach(function (x) { covered.add(x); }); };
      const slots = emptyDay();
      const usedOcc = new Set();
      let existingCount = 0;
      if (existing) OCC_IDS.forEach(function (o) {
        const list = Array.isArray(existing[o]) ? existing[o] : [];
        if (list.length) usedOcc.add(o);
        list.forEach(function (id) {
          const f = FOOD_BY_ID.get(id);
          if (!f || chosenSet.has(id)) return;
          chosenSet.add(id); existingCount++;
          f.sys.forEach(function (x) { covered.add(x); });
        });
      });
      const totalFoods = function () { return existingCount + chosen.length; };
      const occFilled = function (o) { return usedOcc.has(o) || slots[o].length > 0; };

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
        if (!best) break;
        pick(best);
      }
      const byScore = pool.slice().sort(function (a, b) { return base.get(b.id) - base.get(a.id); });
      const load = function (o) { return slots[o].length + (usedOcc.has(o) ? 1 : 0); };
      const assign = function (f) {
        const fits = fitsFor(f);
        let target = fits[0], min = Infinity;
        fits.forEach(function (o) { if (load(o) < min) { min = load(o); target = o; } });
        slots[target].push(f.id);
      };
      chosen.slice().sort(function (a, b) { return fitsFor(a).length - fitsFor(b).length; }).forEach(assign);
      OCC_IDS.forEach(function (o) {
        if (occFilled(o)) return;
        const f = byScore.find(function (x) { return !chosenSet.has(x.id) && fitsFor(x).indexOf(o) !== -1; });
        if (f) { pick(f); slots[o].push(f.id); }
      });
      for (let i = 0; totalFoods() < 5 && i < byScore.length; i++) {
        const f = byScore[i];
        if (chosenSet.has(f.id)) continue;
        pick(f); assign(f);
      }
      return slots;
    }
    /**
     * [v1.2.0] Plan 7 days from `start`. Days already partly logged are completed
     * rather than replaced; foods used earlier in the week are penalised so the
     * week reaches the variety goal.
     */
    function planWeek(opts) {
      opts = opts || {};
      const log = opts.log || {};
      const start = parseKey(opts.start) ? opts.start : todayKey();
      const used = new Set();
      const days = {};
      for (let i = 0; i < 7; i++) {
        const k = addDays(start, i);
        const existing = log[k] || null;
        const add = planDay({ favorites: opts.favorites, focus: opts.focus, rand: opts.rand, existing: existing, penalize: used });
        const merged = emptyDay();
        OCC_IDS.forEach(function (o) {
          merged[o] = ((existing && existing[o]) || []).concat(add[o]);
          merged[o].forEach(function (id) { used.add(id); });
        });
        days[k] = merged;
      }
      return { start: start, days: days };
    }
    function weekFoodIds(week) {
      const s = new Set();
      if (week && week.days) Object.keys(week.days).forEach(function (k) {
        OCC_IDS.forEach(function (o) { (week.days[k][o] || []).forEach(function (id) { s.add(id); }); });
      });
      return s;
    }

    // ---------- Grocery ----------
    /** Group food ids by aisle in store-walk order; foods alphabetical within an aisle. */
    function groceryGroups(ids) {
      const by = {};
      ids.forEach(function (id) {
        const f = FOOD_BY_ID.get(id);
        if (!f) return;
        (by[f.aisle] = by[f.aisle] || []).push(f);
      });
      return D.AISLE_ORDER.filter(function (a) { return by[a]; }).map(function (a) {
        return { aisle: a, foods: by[a].sort(function (x, y) { return x.name.localeCompare(y.name); }) };
      });
    }

    // ---------- Recipes ----------
    function recipeSystems(r) {
      const s = new Set();
      r.ingredients.forEach(function (id) { const f = FOOD_BY_ID.get(id); if (f) f.sys.forEach(function (x) { s.add(x); }); });
      return D.SYSTEM_ORDER.filter(function (x) { return s.has(x); });
    }
    /** Recipes covering >= minSystems, ranked by favorite overlap, then systems, then speed. */
    function matchRecipes(opts) {
      opts = opts || {};
      const fav = new Set(opts.favorites || []);
      const min = opts.minSystems || 3;
      return (D.RECIPES || []).map(function (r) {
        const favHits = r.ingredients.filter(function (id) { return fav.has(id); });
        return { recipe: r, systems: recipeSystems(r), favHits: favHits };
      }).filter(function (x) {
        return x.systems.length >= min && (!opts.onlyFav || x.favHits.length > 0) && (!opts.occ || x.recipe.occ.indexOf(opts.occ) !== -1);
      }).sort(function (a, b) {
        return b.favHits.length - a.favHits.length || b.systems.length - a.systems.length || a.recipe.minutes - b.recipe.minutes;
      });
    }

    // ---------- Insights ----------
    /** Calendar grid for a month (Monday-first weeks). */
    function monthGrid(log, year, month) {
      const first = new Date(year, month, 1);
      const lead = (first.getDay() + 6) % 7; // Monday = 0
      const days = new Date(year, month + 1, 0).getDate();
      const cells = [];
      for (let i = 0; i < lead; i++) cells.push(null);
      for (let d = 1; d <= days; d++) {
        const k = keyOf(new Date(year, month, d));
        const sc = scoreDay(log[k]);
        cells.push({ key: k, day: d, systems: sc.systemCount, complete: sc.complete, foods: sc.foods });
      }
      while (cells.length % 7) cells.push(null);
      return cells;
    }
    /** Aggregate stats for [fromKey, toKey] inclusive — powers insights & the doctor report. */
    function rangeStats(log, fromKey, toKey) {
      const perSys = {}; D.SYSTEM_ORDER.forEach(function (s) { perSys[s] = 0; });
      const foodCount = new Map(), cautionDays = {};
      let days = 0, logged = 0, complete = 0, sysSum = 0;
      for (let k = fromKey; k && k <= toKey; k = addDays(k, 1)) {
        days++;
        if (days > MAX_DAYS + 1) break; // defensive bound
        const d = log[k];
        if (!d) continue;
        const sc = scoreDay(d);
        if (!sc.foods) continue;
        logged++; sysSum += sc.systemCount;
        if (sc.complete) complete++;
        sc.systems.forEach(function (s) { perSys[s]++; });
        const dayCautions = new Set();
        sc.foodSet.forEach(function (id) {
          foodCount.set(id, (foodCount.get(id) || 0) + 1);
          FOOD_BY_ID.get(id).cautions.forEach(function (c) { dayCautions.add(c); });
        });
        dayCautions.forEach(function (c) { cautionDays[c] = (cautionDays[c] || 0) + 1; });
      }
      const top = Array.from(foodCount.entries()).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); }).slice(0, 15);
      return {
        from: fromKey, to: toKey, days: days, logged: logged, complete: complete,
        avgSystems: logged ? sysSum / logged : 0, perSystem: perSys, distinctFoods: foodCount.size,
        topFoods: top, cautionDays: cautionDays
      };
    }
    /** [v1.2.0] Weekly summary for one condition: days its systems were all covered, key foods eaten. */
    function riskSummary(ill, log, tKey) {
      let covered = 0;
      const perSys = {}; ill.systems.forEach(function (s) { perSys[s] = 0; });
      const keyIds = new Set(ill.keyFoods.map(function (k) { return k[0]; }));
      const keyEaten = new Set();
      for (let i = 0; i < 7; i++) {
        const sc = scoreDay(log[addDays(tKey, -i)]);
        if (ill.systems.every(function (s) { return sc.systems.has(s); })) covered++;
        ill.systems.forEach(function (s) { if (sc.systems.has(s)) perSys[s]++; });
        sc.foodSet.forEach(function (id) { if (keyIds.has(id)) keyEaten.add(id); });
      }
      return { illness: ill, daysCovered: covered, perSystem: perSys, keyEaten: Array.from(keyEaten), keyTotal: keyIds.size };
    }

    // ---------- Ingredient-label matching (barcode / pasted labels) ----------
    function norm(x) {
      // Unicode-aware: keeps letters/digits in any script (Chinese, accented Spanish).
      return String(x).normalize('NFD').replace(/[\u0300-\u036f'\u2019]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    }
    const MATCH_KEYS = (function () {
      const keys = new Map(); // key -> food id (first wins; longer keys tried first)
      // [v1.2.0] CJK words are often 2 characters (大蒜 garlic, 菠菜 spinach); Latin keys need 3+.
      const add = function (k, id) { k = norm(k); if (k.length >= (/[\u3400-\u9fff]/.test(k) ? 2 : 3) && !keys.has(k)) keys.set(k, id); };
      D.FOODS.forEach(function (f) {
        const names = [f.nameEn, f.name].concat(f.aliases);
        names.forEach(function (n) {
          String(n).replace(/\([^)]*\)/g, ' ').split('/').forEach(function (part) {
            const k = norm(part);
            if (!k) return;
            add(k, f.id);
            if (/[a-z]s$/.test(k)) add(k.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1'), f.id); // plural -> singular
          });
        });
      });
      return Array.from(keys.entries()).sort(function (a, b) { return b[0].length - a[0].length; });
    })();
    /**
     * Map free text (a product's ingredients label) to food ids. Longest keys
     * match first and consume their span, so "olive oil" doesn't also match
     * "olives". Latin keys need word boundaries; CJK keys match as substrings.
     */
    // Additives/refined fractions that mention a food but carry none of its benefits.
    const STOP_PHRASES = ['soy lecithin', 'soya lecithin', 'soybean oil', 'soya oil', 'soy oil', 'cocoa butter',
      'sunflower lecithin', 'sunflower oil', 'garlic powder flavour', 'natural flavor', 'natural flavour', 'artificial flavor']
      .map(function (p) { return ' ' + norm(p) + ' '; });
    function matchIngredients(text) {
      let hay = ' ' + norm(cleanText(text, 8000)) + ' ';
      STOP_PHRASES.forEach(function (p) { hay = hay.split(p).join('  '); });
      const found = [], seen = new Set();
      const cjk = /[\u3400-\u9fff]/;
      for (let i = 0; i < MATCH_KEYS.length; i++) {
        const k = MATCH_KEYS[i][0], id = MATCH_KEYS[i][1];
        const needle = cjk.test(k) ? k : ' ' + k + ' ';
        if (hay.indexOf(needle) === -1) continue;
        hay = hay.split(needle).join(cjk.test(k) ? ' ' : '  ');
        if (!seen.has(id)) { seen.add(id); found.push(id); }
      }
      return found;
    }
    function validBarcode(code) {
      const c = String(code || '').replace(/\D/g, '');
      return c.length >= 8 && c.length <= 14 ? c : null;
    }

    // ---------- Reminders calendar (.ics) ----------
    /** RFC 5545 §3.1: fold content lines longer than 75 octets (UTF-8), never splitting a code point. */
    function icsFold(line) {
      const out = [];
      let cur = '', bytes = 0;
      for (const ch of line) { // iterates by code point
        const cp = ch.codePointAt(0);
        const n = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
        if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; } // continuation lines carry a leading space
        cur += ch; bytes += n;
      }
      out.push(cur);
      return out.join('\r\n ');
    }
    function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
    /**
     * Five daily recurring events with an on-time alarm. Floating local times
     * (no TZID) so the phone fires them at the same wall-clock time anywhere.
     */
    function buildICS(opts) {
      const times = (opts && opts.times) || DEFAULT_TIMES;
      const now = (opts && opts.now) || new Date();
      const startKey = keyOf(now).replace(/-/g, '');
      const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const label = (opts && opts.labels) || {};
      const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Eat2Beat Sickness//5x5x5 v1.2.0//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
      OCC_IDS.forEach(function (o) {
        const t = TIME_RE.test(times[o]) ? times[o] : DEFAULT_TIMES[o];
        const name = icsEscape(cleanText(label[o] || o, 60));
        lines.push('BEGIN:VEVENT', 'UID:eat2beat-' + o + '@eat2beat.local', 'DTSTAMP:' + stamp,
          'DTSTART:' + startKey + 'T' + t.replace(':', '') + '00', 'DURATION:PT10M', 'RRULE:FREQ=DAILY',
          'SUMMARY:🥦 ' + name + ' — 5×5×5', 'DESCRIPTION:' + icsEscape(cleanText((opts && opts.body) || 'Log a 5x5x5 food in Eat2Beat.', 200)),
          'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + name, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
      });
      lines.push('END:VCALENDAR');
      return lines.map(icsFold).join('\r\n') + '\r\n';
    }

    // ---------- Lookups used by detail sheets ----------
    function illnessesForFood(food) {
      return D.ILLNESSES.map(function (ill) {
        const key = ill.keyFoods.find(function (kf) { return kf[0] === food.id; });
        let overlap = 0;
        food.sys.forEach(function (s) { if (ill.systems.indexOf(s) !== -1) overlap++; });
        return { ill: ill, key: key ? key[1] : '', score: (key ? 10 : 0) + overlap };
      }).filter(function (x) { return x.score > 0; })
        .sort(function (a, b) { return b.score - a.score || a.ill.name.localeCompare(b.ill.name); });
    }
    function foodsForIllness(ill, limit) {
      const key = new Set(ill.keyFoods.map(function (k) { return k[0]; }));
      return D.FOODS.filter(function (f) { return !key.has(f.id); })
        .map(function (f) { let o = 0; f.sys.forEach(function (s) { if (ill.systems.indexOf(s) !== -1) o++; }); return { f: f, o: o }; })
        .filter(function (x) { return x.o > 0; })
        .sort(function (a, b) { return b.o - a.o || b.f.sys.length - a.f.sys.length || a.f.name.localeCompare(b.f.name); })
        .slice(0, limit || 12).map(function (x) { return x.f; });
    }

    return Object.freeze({
      SCHEMA: SCHEMA, MAX_DAYS: MAX_DAYS, MAX_PER_OCCASION: MAX_PER_OCCASION, MAX_PROFILES: MAX_PROFILES,
      MAX_TEMPLATES: MAX_TEMPLATES, MAX_TEMPLATE_FOODS: MAX_TEMPLATE_FOODS, MAX_EXTRA: MAX_EXTRA,
      VARIETY_TARGET: VARIETY_TARGET, LANGS: LANGS, TIME_RE: TIME_RE, DEFAULT_TIMES: DEFAULT_TIMES,
      FOOD_BY_ID: FOOD_BY_ID, ILL_BY_ID: ILL_BY_ID, RECIPE_BY_ID: RECIPE_BY_ID, OCC_IDS: OCC_IDS,
      keyOf: keyOf, parseKey: parseKey, addDays: addDays, todayKey: todayKey,
      emptyDay: emptyDay, defaultProfile: defaultProfile, defaultStore: defaultStore,
      sanitizeState: sanitizeState, sanitizeProfile: sanitizeProfile, sanitizeStore: sanitizeStore, sanitizeDay: sanitizeDay,
      pruneLog: pruneLog, effectiveFocus: effectiveFocus, cleanText: cleanText, norm: norm,
      scoreDay: scoreDay, missingSystems: missingSystems, streak: streak, bestStreak: bestStreak,
      weeklyVariety: weeklyVariety, recentFoods: recentFoods, occasionForHour: occasionForHour, nudgeFoods: nudgeFoods,
      fitsFor: fitsFor, planDay: planDay, planWeek: planWeek, weekFoodIds: weekFoodIds,
      groceryGroups: groceryGroups, recipeSystems: recipeSystems, matchRecipes: matchRecipes,
      monthGrid: monthGrid, rangeStats: rangeStats, riskSummary: riskSummary,
      matchIngredients: matchIngredients, validBarcode: validBarcode, buildICS: buildICS,
      illnessesForFood: illnessesForFood, foodsForIllness: foodsForIllness
    });
  }

  root.E2B_CORE_FACTORY = factory;
})(typeof window !== 'undefined' ? window : globalThis);
