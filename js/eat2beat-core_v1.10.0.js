/*!
 * eat2beat-core_v1.10.0.js — Eat2Beat Sickness pure logic (v1.10.0)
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
    const MAX_FLUID = 30, WATER_GOAL = 8, FAST_LOOKBACK = 400; // [v1.4.0]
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
    // [v1.3.0] Fasting schedules (time-restricted eating). "breakfast" delays breakfast and drops the
    // morning snack; "lunch" skips breakfast + morning snack and delays lunch. Windows are 6–12 h
    // (a 12–18 h overnight fast) — longer fasts are deliberately not offered.
    const FAST_MODES = ['off', 'breakfast', 'lunch'];
    const FAST_SPEC = {
      breakfast: { occ: ['b', 'l', 's2', 'd'], min: 8 * 60, max: 12 * 60, def: '10:00' },
      lunch:     { occ: ['l', 's2', 'd'],      min: 11 * 60, max: 15 * 60, def: '12:30' }
    };
    const FAST_HOURS_MIN = 6, FAST_HOURS_MAX = 12, LATEST_END = 22 * 60;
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
    // [v1.5.0] Ramp-up: ease into the target window. `start` (YYYY-MM-DD or null = off), `from` = first-week window
    // in hours, `weeks` = how many weeks the ease-in lasts before the target window applies.
    const RAMP_WEEKS_MIN = 2, RAMP_WEEKS_MAX = 4;
    function defaultRamp() { return { start: null, from: 12, weeks: 2 }; }
    // [v1.7.0] `over`: optional per-weekday overrides { [0..6]: { start?: 'HH:MM', hours?: 6..12 } } on top of the default window.
    function defaultFast() { return { mode: 'off', start: '10:00', hours: 8, days: [0, 1, 2, 3, 4, 5, 6], ramp: defaultRamp(), over: {} }; }
    function defaultProfile(name) { return { name: cleanText(name, 24) || 'Me', favorites: [], focus: [], family: [], log: {}, week: null, fast: defaultFast() }; }
    function defaultSettings() {
      // [v1.4.1] backup: last export date and an optional "remind me later" date (both YYYY-MM-DD or null).
      return { lang: 'en', nudgeHour: 15, reminders: { enabled: false, times: Object.assign({}, DEFAULT_TIMES) }, backup: { last: null, snooze: null }, calSig: {} };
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
      // [v1.3.0] `need`: eating occasions required on that day (3–4 on a fasting day; absent = 5).
      if (any && Number.isInteger(day.need) && day.need >= 3 && day.need < 5) clean.need = day.need;
      // [v1.4.0] `out` = 1: user marked "ate outside my fasting window" (only meaningful with food).
      if (any && day.out === 1) clean.out = 1;
      // [v1.4.0] Water / unsweetened-tea counters (whole cups, 0–MAX_FLUID). A day may hold only these.
      let fluid = false;
      ['water', 'tea'].forEach(function (f) {
        const n = day[f];
        if (Number.isInteger(n) && n > 0) { clean[f] = Math.min(n, MAX_FLUID); fluid = true; }
      });
      return any || fluid ? clean : null;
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
        if (!d && own(w.days, k) && isObj(w.days[k]) && Number.isInteger(w.days[k].need) && w.days[k].need >= 3 && w.days[k].need < 5) days[k].need = w.days[k].need;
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
      p.fast = sanitizeFast(raw.fast);
      return p;
    }
    /** [v1.3.0] Validate a fasting schedule; out-of-range start falls back to the mode's default. */
    function sanitizeFast(raw) {
      const f = defaultFast();
      if (!isObj(raw)) return f;
      if (FAST_MODES.indexOf(raw.mode) !== -1) f.mode = raw.mode;
      if (TIME_RE.test(raw.start)) f.start = raw.start;
      const h = Number(raw.hours);
      if (Number.isInteger(h) && h >= FAST_HOURS_MIN && h <= FAST_HOURS_MAX) f.hours = h;
      if (Array.isArray(raw.days)) {
        // [v1.3.1] cap the length before the O(n²) de-dup
        const d = raw.days.slice(0, 14).filter(function (x, i, a) { return Number.isInteger(x) && x >= 0 && x <= 6 && a.indexOf(x) === i; }).sort(function (a, b) { return a - b; });
        f.days = d;
      }
      if (f.mode !== 'off' && !f.days.length) f.mode = 'off'; // a schedule with no days is off
      if (isObj(raw.over)) for (let d = 0; d <= 6; d++) { // [v1.7.0] only weekdays 0–6, only valid fields, nothing empty
        const o = own(raw.over, d) ? raw.over[d] : null;
        if (!isObj(o)) continue;
        const e = {};
        if (typeof o.start === 'string' && TIME_RE.test(o.start)) e.start = o.start;
        const oh = Number(o.hours);
        if (o.hours !== null && o.hours !== '' && Number.isInteger(oh) && oh >= FAST_HOURS_MIN && oh <= FAST_HOURS_MAX) e.hours = oh;
        if (e.start || e.hours) f.over[d] = e;
      }
      if (isObj(raw.ramp)) {
        const r = f.ramp;
        if (parseKey(raw.ramp.start)) r.start = raw.ramp.start;
        const from = Number(raw.ramp.from), wk = Number(raw.ramp.weeks);
        if (Number.isInteger(from) && from >= FAST_HOURS_MIN && from <= FAST_HOURS_MAX) r.from = from;
        if (Number.isInteger(wk) && wk >= RAMP_WEEKS_MIN && wk <= RAMP_WEEKS_MAX) r.weeks = wk;
      }
      return f;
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
      if (isObj(raw.backup)) ['last', 'snooze'].forEach(function (f) { if (parseKey(raw.backup[f])) s.backup[f] = raw.backup[f]; });
      // [v1.7.0] calSig: profile id → fingerprint of the schedule in the last calendar file saved for it.
      if (isObj(raw.calSig)) Object.keys(raw.calSig).slice(0, 16).forEach(function (id) {
        if (PID_RE.test(id) && typeof raw.calSig[id] === 'string' && /^[A-Za-z0-9:|\-]{1,200}$/.test(raw.calSig[id])) s.calSig[id] = raw.calSig[id];
      });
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
      // [v1.3.0] Fasting days need fewer eating occasions (stored per day as `need`); foods/systems stay 5.
      r.need = day && Number.isInteger(day.need) && day.need >= 3 && day.need < 5 ? day.need : 5;
      r.complete = r.foods >= 5 && r.systemCount === 5 && r.occasions >= r.need;
      return r;
    }
    // [v1.4.1] Allocation-free predicates for hot loops (streaks run over up to 730 days on every render).
    // System bit per food, built once; `isComplete` must agree with scoreDay(day).complete (fuzz-tested).
    const SYS_BIT = {}; D.SYSTEM_ORDER.forEach(function (s, i) { SYS_BIT[s] = 1 << i; });
    const FOOD_MASK = new Map(D.FOODS.map(function (f) { return [f.id, f.sys.reduce(function (m, s) { return m | SYS_BIT[s]; }, 0)]; }));
    const ALL_SYS = (1 << D.SYSTEM_ORDER.length) - 1;
    function hasFood(day) {
      if (!day) return false;
      for (let i = 0; i < OCC_IDS.length; i++) {
        const list = day[OCC_IDS[i]];
        if (list) for (let j = 0; j < list.length; j++) if (FOOD_BY_ID.has(list[j])) return true;
      }
      return false;
    }
    function isComplete(day) {
      if (!day) return false;
      const ids = []; let mask = 0, occ = 0;
      for (let i = 0; i < OCC_IDS.length; i++) {
        const list = day[OCC_IDS[i]];
        if (!list || !list.length) continue;
        occ++;
        for (let j = 0; j < list.length; j++) {
          const m = FOOD_MASK.get(list[j]);
          if (m === undefined) continue;
          if (ids.indexOf(list[j]) === -1) ids.push(list[j]);
          mask |= m;
        }
      }
      const need = Number.isInteger(day.need) && day.need >= 3 && day.need < 5 ? day.need : 5;
      return ids.length >= 5 && mask === ALL_SYS && occ >= need;
    }
    function missingSystems(day) {
      const have = scoreDay(day).systems;
      return D.SYSTEM_ORDER.filter(function (s) { return !have.has(s); });
    }
    /** Consecutive complete days ending today (or yesterday if today isn't done yet). */
    function streak(log, tKey) {
      const d = parseKey(tKey);
      if (!d) return 0;
      // [v1.4.1] One Date cursor instead of parse→format per step, and the allocation-free isComplete.
      let k = tKey;
      if (!isComplete(log[k])) { d.setDate(d.getDate() - 1); k = keyOf(d); }
      let n = 0;
      while (n <= MAX_DAYS && isComplete(log[k])) { n++; d.setDate(d.getDate() - 1); k = keyOf(d); }
      return n;
    }
    /** Longest run of complete days anywhere in the log. O(days). */
    function bestStreak(log) {
      const keys = Object.keys(log).filter(function (k) { return isComplete(log[k]); }).sort(); // [v1.4.1]
      let best = 0, run = 0, prev = null;
      keys.forEach(function (k) {
        run = prev && addDays(prev, 1) === k ? run + 1 : 1;
        if (run > best) best = run;
        prev = k;
      });
      return best;
    }

    // ---------- [v1.4.0] Fasting adherence, fluids, weekly summary ----------
    /** A scheduled fasting day counts as "window kept" when food was logged and it isn't marked `out`. */
    function windowKept(day) { return hasFood(day) && !(day && day.out === 1); } // [v1.4.1] no Set allocation
    /**
     * Consecutive scheduled fasting days kept, newest first, skipping non-fasting days (they neither
     * add nor break it). `todayOpen` = today's window hasn't closed yet, so today can't break it.
     * Uses the *current* schedule to decide which past days count — noted in the docs.
     * Returns { streak, scheduled7, kept7 } over the 7 days ending at tKey.
     */
    function fastAdherence(fast, log, tKey, todayOpen) {
      const r = { streak: 0, scheduled7: 0, kept7: 0 };
      if (!fast || fast.mode === 'off') return r;
      let broke = false;
      // [v1.4.1] Walk a single Date cursor and test the weekday directly (fastingFor re-parsed the key twice
      // per step: ~800 date parses per render for a long streak).
      if (!FAST_SPEC[fast.mode] || !Array.isArray(fast.days)) return r;
      const cur = parseKey(tKey);
      if (!cur) return r;
      for (let i = 0; i < FAST_LOOKBACK; i++, cur.setDate(cur.getDate() - 1)) {
        if (fast.days.indexOf(cur.getDay()) === -1) { if (broke && i >= 7) break; continue; }
        const k = keyOf(cur);
        if (i === 0 && todayOpen) continue; // still in progress
        const ok = windowKept(log[k]);
        if (i < 7) { r.scheduled7++; if (ok) r.kept7++; }
        if (!broke) { if (ok) r.streak++; else broke = true; }
        if (broke && i >= 7) break;
      }
      return r;
    }
    /** Water/tea averages over the days (in range) where either was logged. */
    function fluidStats(log, fromKey, toKey) {
      let days = 0, water = 0, tea = 0, n = 0;
      for (let k = fromKey; k && k <= toKey && n++ <= MAX_DAYS; k = addDays(k, 1)) {
        const d = log[k];
        if (!d || !(d.water > 0 || d.tea > 0)) continue;
        days++; water += d.water || 0; tea += d.tea || 0;
      }
      return { days: days, avgWater: days ? water / days : 0, avgTea: days ? tea / days : 0 };
    }
    /**
     * Seven-day summary ending at endKey: variety, system coverage, weakest system with foods to
     * fix it (favorites first, never alcohol or foods already eaten this week), window adherence, fluids.
     */
    function weeklySummary(log, fast, favorites, endKey, todayOpen) {
      const from = addDays(endKey, -6);
      const st = rangeStats(log, from, endKey);
      let weakest = null;
      if (st.logged) D.SYSTEM_ORDER.forEach(function (s) { if (weakest === null || st.perSystem[s] < st.perSystem[weakest]) weakest = s; });
      // Nothing is "weakest" when every system was covered on every logged day.
      if (weakest !== null && st.perSystem[weakest] >= st.logged) weakest = null;
      const eaten = new Set();
      for (let k = from; k <= endKey; k = addDays(k, 1)) scoreDay(log[k]).foodSet.forEach(function (id) { eaten.add(id); });
      const fav = new Set(favorites || []);
      const suggest = weakest === null ? [] : D.FOODS.filter(function (f) {
        return f.sys.indexOf(weakest) !== -1 && !eaten.has(f.id) && f.cautions.indexOf('alcohol') === -1;
      }).sort(function (a, b) {
        return (fav.has(b.id) ? 1 : 0) - (fav.has(a.id) ? 1 : 0) || b.sys.length - a.sys.length || a.name.localeCompare(b.name);
      }).slice(0, 4).map(function (f) { return f.id; });
      const fa = fastAdherence(fast, log, endKey, todayOpen);
      return {
        from: from, to: endKey, logged: st.logged, complete: st.complete, avgSystems: st.avgSystems, perSystem: st.perSystem,
        variety: weeklyVariety(log, endKey), weakest: weakest, suggest: suggest, fast: fa, fluids: fluidStats(log, from, endKey)
      };
    }

    // ---------- [v1.4.1] Backup reminder ----------
    const BACKUP_EVERY_DAYS = 28, BACKUP_SNOOZE_DAYS = 14, BACKUP_MIN_DAYS = 5;
    function daysBetween(a, b) {
      const x = parseKey(a), y = parseKey(b);
      if (!x || !y) return NaN;
      return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 864e5);
    }
    /** True when there is something worth saving (≥5 logged days anywhere) and no backup in the last 28 days. */
    function backupDue(store, tKey) {
      const b = store.settings.backup;
      let days = 0;
      store.order.forEach(function (id) { days += Object.keys(store.profiles[id].log).length; });
      if (days < BACKUP_MIN_DAYS) return false;
      if (b.snooze && daysBetween(tKey, b.snooze) > 0) return false;          // snoozed until a future date
      if (!b.last) return true;
      const since = daysBetween(b.last, tKey);
      return since >= BACKUP_EVERY_DAYS;                                       // a future `last` (clock change) is never due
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
    function occasionForHour(h, active) {
      const o = h < 10 ? 'b' : h < 12 ? 's1' : h < 14 ? 'l' : h < 17 ? 's2' : 'd';
      if (!Array.isArray(active) || !active.length || active.indexOf(o) !== -1) return o;
      // [v1.3.0] On a fasting day map to the next active occasion (or the last one late in the day).
      for (let i = OCC_IDS.indexOf(o); i < OCC_IDS.length; i++) if (active.indexOf(OCC_IDS[i]) !== -1) return OCC_IDS[i];
      return active[active.length - 1];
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

    // ---------- [v1.3.0] Fasting schedule ----------
    const toMin = function (t) { const p = t.split(':'); return Number(p[0]) * 60 + Number(p[1]); };
    const toHHMM = function (m) { m = Math.max(0, Math.min(23 * 60 + 59, Math.round(m))); return (m < 600 ? '0' : '') + Math.floor(m / 60) + ':' + (m % 60 < 10 ? '0' : '') + (m % 60); };
    const round15 = function (m) { return Math.round(m / 15) * 15; };
    /**
     * Schedule for one date, or null when it is not a fasting day.
     * Returns { mode, occasions[], skipped[], times{occ:'HH:MM'}, start, end, startMin, endMin, hours, fastHours }.
     * Start is clamped to the mode's range and the window always ends by 22:00, so the
     * overnight fast is 12–18 h. Meal times are spread across the window on a 15-min grid,
     * strictly increasing, dinner 45 min before the window closes.
     */
    /**
     * [v1.5.0] Ramp-up state for a date: { week (1-based), weeks, hours (planned window), target } or null when
     * there is no ramp, it hasn't started, it is already finished, or `from` isn't wider than the target.
     * Linear steps, one per calendar week since `ramp.start` (DST-safe via daysBetween).
     */
    function rampFor(fast, key) {
      const r = fast && fast.ramp;
      if (!r || !r.start) return null;
      const target = Number.isInteger(fast.hours) ? Math.max(FAST_HOURS_MIN, Math.min(FAST_HOURS_MAX, fast.hours)) : 8;
      if (!(r.from > target)) return null;
      const days = daysBetween(r.start, key);
      if (!(days >= 0)) return null;
      const w = Math.floor(days / 7);
      if (w >= r.weeks) return null;
      return { week: w + 1, weeks: r.weeks, hours: r.from - Math.round((r.from - target) * w / r.weeks), target: target };
    }
    function fastingFor(fast, key) {
      if (!fast || fast.mode === 'off' || !FAST_SPEC[fast.mode]) return null;
      const d = parseKey(key);
      if (!d || !Array.isArray(fast.days) || fast.days.indexOf(d.getDay()) === -1) return null;
      const spec = FAST_SPEC[fast.mode];
      // [v1.7.0] A weekday override replaces the start and/or length for that weekday only.
      const ov = isObj(fast.over) && own(fast.over, d.getDay()) && isObj(fast.over[d.getDay()]) ? fast.over[d.getDay()] : null;
      const ovStart = ov && typeof ov.start === 'string' && TIME_RE.test(ov.start) ? ov.start : null;
      const ovHours = ov && Number.isInteger(ov.hours) ? ov.hours : null;
      let start = ovStart ? toMin(ovStart) : TIME_RE.test(fast.start) ? toMin(fast.start) : toMin(spec.def);
      start = Math.max(spec.min, Math.min(spec.max, start));
      let hours = ovHours !== null ? ovHours : Number.isInteger(fast.hours) ? fast.hours : 8;
      hours = Math.max(FAST_HOURS_MIN, Math.min(FAST_HOURS_MAX, hours));
      const ramp = ovHours !== null ? null : rampFor(fast, key); // [v1.5.0] ease-in; a day with its own length is exempt
      if (ramp) hours = ramp.hours;
      if (start + hours * 60 > LATEST_END) hours = Math.max(FAST_HOURS_MIN, Math.floor((LATEST_END - start) / 60));
      const end = Math.min(start + hours * 60, LATEST_END);
      const len = end - start;
      const occ = spec.occ;
      // Fractions of the window for each active occasion; the last is dinner.
      const frac = occ.length === 4 ? [0, 0.35, 0.62] : [0, 0.5];
      const times = {};
      let prev = -Infinity;
      occ.forEach(function (o, i) {
        let m = i === occ.length - 1 ? end - 45 : start + (i === 0 ? 0 : round15(len * frac[i]));
        if (m <= prev) m = prev + 30; // keep strictly increasing
        times[o] = toHHMM(m); prev = m;
      });
      return {
        mode: fast.mode, occasions: occ.slice(), skipped: OCC_IDS.filter(function (o) { return occ.indexOf(o) === -1; }),
        times: times, start: toHHMM(start), end: toHHMM(end), startMin: start, endMin: end,
        hours: len / 60, fastHours: 24 - len / 60, ramp: ramp, custom: !!(ovStart || ovHours !== null)
      };
    }
    /**
     * [v1.7.0] Calendar-relevant fingerprint of a schedule (mode + each weekday's target window, ramp ignored),
     * e.g. 'lunch|1:12:30-20:30|…'. Used to tell when the exported calendar file is out of date.
     */
    function fastSig(fast) {
      if (!fast || fast.mode === 'off' || !FAST_SPEC[fast.mode]) return 'off';
      const nr = Object.assign({}, fast, { ramp: null }), parts = [fast.mode];
      for (let d = 0; d < 7; d++) { const f = fastingFor(nr, addDays('2026-01-04', d)); parts.push(d + ':' + (f ? f.start + '-' + f.end : 'x')); } // 2026-01-04 is a Sunday
      return parts.join('|');
    }
    /**
     * [v1.8.0] Share a schedule as a short text token (no JSON, no log data):
     *   p1.<b|l>.<HHMM>.<hours>.<days>[.<d>:<HHMM|->:<hours|->_…]   e.g. p1.l.1230.8.1234560.6:1400:-
     * decodePlan() is strict: any malformed or out-of-range part rejects the whole token (returns null).
     */
    const PLAN_RE = /^p1\.[bl]\.\d{4}\.\d{1,2}\.[0-6]{1,7}(\.[0-6]:(\d{4}|-):(\d{1,2}|-)(_[0-6]:(\d{4}|-):(\d{1,2}|-)){0,6})?$/;
    function encodePlan(fast) {
      const f = sanitizeFast(fast);
      if (f.mode === 'off') return null;
      let s = 'p1.' + (f.mode === 'breakfast' ? 'b' : 'l') + '.' + f.start.replace(':', '') + '.' + f.hours + '.' + f.days.join('');
      const ov = [];
      for (let d = 0; d <= 6; d++) if (own(f.over, d) && f.days.indexOf(d) !== -1) ov.push(d + ':' + (f.over[d].start ? f.over[d].start.replace(':', '') : '-') + ':' + (f.over[d].hours || '-'));
      return ov.length ? s + '.' + ov.join('_') : s;
    }
    function decodePlan(tok) {
      if (typeof tok !== 'string' || tok.length > 120 || !PLAN_RE.test(tok)) return null;
      const p = tok.split('.');
      const time = function (x) { const t = x.slice(0, 2) + ':' + x.slice(2); return TIME_RE.test(t) ? t : null; };
      const f = { mode: p[1] === 'b' ? 'breakfast' : 'lunch', start: time(p[2]), hours: Number(p[3]), days: [], over: {} };
      if (!f.start || f.hours < FAST_HOURS_MIN || f.hours > FAST_HOURS_MAX) return null;
      for (const c of p[4]) { const d = Number(c); if (f.days.indexOf(d) !== -1) return null; f.days.push(d); }
      f.days.sort(function (a, b) { return a - b; });
      if (p[5]) for (const part of p[5].split('_')) {
        const q = part.split(':'), d = Number(q[0]), e = {};
        if (own(f.over, d)) return null;
        if (q[1] !== '-') { e.start = time(q[1]); if (!e.start) return null; }
        if (q[2] !== '-') { e.hours = Number(q[2]); if (e.hours < FAST_HOURS_MIN || e.hours > FAST_HOURS_MAX) return null; }
        if (!e.start && !e.hours) return null; // an override that changes nothing is not a valid token
        f.over[d] = e;
      }
      const out = sanitizeFast(f);
      return out.mode === 'off' ? null : out;
    }
    /** Active occasions for a date (all five when not fasting). */
    function activeOccasions(fast, key) { const f = fastingFor(fast, key); return f ? f.occasions : OCC_IDS.slice(); }
    /** Eating occasions a day needs to count as complete (5, or fewer on a fasting day). */
    function needFor(fast, key) { const f = fastingFor(fast, key); return f ? f.occasions.length : 5; }
    /**
     * Status of the eating window at `now` for today's schedule:
     * { state: 'before'|'open'|'after', minutes } — minutes until it opens/closes (0 when after).
     */
    function fastStatus(fast, now) {
      now = now || new Date();
      const f = fastingFor(fast, keyOf(now));
      if (!f) return null;
      const m = now.getHours() * 60 + now.getMinutes();
      if (m < f.startMin) return { state: 'before', minutes: f.startMin - m, sched: f };
      if (m < f.endMin) return { state: 'open', minutes: f.endMin - m, sched: f };
      return { state: 'after', minutes: 0, sched: f };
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
     *         penalize:Set (v1.7.0 — foods already planned this week, for variety) }
     * Returns only the suggested additions.
     */
    function planDay(opts) {
      opts = opts || {};
      const rand = typeof opts.rand === 'function' ? opts.rand : Math.random;
      const fav = new Set(opts.favorites || []);
      const existing = opts.existing || null;
      const penal = opts.penalize instanceof Set ? opts.penalize : null;
      // [v1.3.0] Only plan into active occasions (fasting days skip breakfast and/or the morning snack).
      const active = Array.isArray(opts.occasions) && opts.occasions.length
        ? OCC_IDS.filter(function (o) { return opts.occasions.indexOf(o) !== -1; }) : OCC_IDS;
      const fitsActive = function (f) { const x = fitsFor(f).filter(function (o) { return active.indexOf(o) !== -1; }); return x.length ? x : null; };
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
        return !!fitsActive(f);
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
        const fits = fitsActive(f) || active;
        let target = fits[0], min = Infinity;
        fits.forEach(function (o) { if (load(o) < min) { min = load(o); target = o; } });
        slots[target].push(f.id);
      };
      chosen.slice().sort(function (a, b) { return (fitsActive(a) || active).length - (fitsActive(b) || active).length; }).forEach(assign);
      active.forEach(function (o) {
        if (occFilled(o)) return;
        const f = byScore.find(function (x) { return !chosenSet.has(x.id) && (fitsActive(x) || []).indexOf(o) !== -1; });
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
        const occ = activeOccasions(opts.fast, k); // [v1.3.0]
        const add = planDay({ favorites: opts.favorites, focus: opts.focus, rand: opts.rand, existing: existing, penalize: used, occasions: occ });
        const merged = emptyDay();
        if (occ.length < 5) merged.need = occ.length;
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
    /**
     * [v1.6.0] Fasting-window result for one date: 'kept' | 'missed' | 'pending' | null (not a fasting day, before the
     * first logged day, or in the future). Same rule as the streak: food logged and not marked `out`.
     * ctx = { today, todayOpen, first } where `first` is the earliest logged date (nothing earlier is judged).
     */
    function fastDayStatus(fast, log, key, ctx) {
      if (!ctx || !fastingFor(fast, key) || key > ctx.today || (ctx.first && key < ctx.first)) return null;
      if (key === ctx.today && ctx.todayOpen) return 'pending';
      return windowKept(log[key]) ? 'kept' : 'missed';
    }
    function monthGrid(log, year, month, fast, today, todayOpen) {
      let ctx = null;
      if (fast && fast.mode !== 'off') {
        let first = null;
        for (const k in log) if (own(log, k) && (first === null || k < first)) first = k;
        ctx = { today: today, todayOpen: !!todayOpen, first: first };
      }
      const first = new Date(year, month, 1);
      const lead = (first.getDay() + 6) % 7; // Monday = 0
      const days = new Date(year, month + 1, 0).getDate();
      const cells = [];
      for (let i = 0; i < lead; i++) cells.push(null);
      for (let d = 1; d <= days; d++) {
        const k = keyOf(new Date(year, month, d));
        const sc = scoreDay(log[k]);
        cells.push({ key: k, day: d, systems: sc.systemCount, complete: sc.complete, foods: sc.foods, fast: ctx ? fastDayStatus(fast, log, k, ctx) : null });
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
    const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    function buildICS(opts) {
      opts = opts || {};
      const times = opts.times || DEFAULT_TIMES;
      const now = opts.now || new Date();
      const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const label = opts.labels || {};
      const body = icsEscape(cleanText(opts.body || 'Log a 5x5x5 food in Eat2Beat.', 200));
      const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Eat2Beat Sickness//5x5x5 v1.10.0//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
      // [v1.3.0] Fasting: normal-day events recur only on non-fasting weekdays, and fasting-day events
      // (shifted times, skipped meals dropped, plus a "window closes" alarm) only on fasting weekdays.
      const fast = opts.fast && opts.fast.mode !== 'off' && FAST_SPEC[opts.fast.mode] ? opts.fast : null;
      const fastDays = fast ? fast.days.slice() : [];
      const normalDays = [0, 1, 2, 3, 4, 5, 6].filter(function (d) { return fastDays.indexOf(d) === -1; });
      const firstOn = function (days) { // DTSTART must itself be an occurrence (RFC 5545 §3.8.5.3)
        for (let i = 0; i < 7; i++) { const k = addDays(keyOf(now), i); if (days.indexOf(parseKey(k).getDay()) !== -1) return k; }
        return keyOf(now);
      };
      const rrule = function (days) { return days.length === 7 ? 'RRULE:FREQ=DAILY' : 'RRULE:FREQ=WEEKLY;BYDAY=' + days.map(function (d) { return BYDAY[d]; }).join(','); };
      const event = function (uid, day, t, summary, alarm) {
        lines.push('BEGIN:VEVENT', 'UID:' + uid + '@eat2beat.local', 'DTSTAMP:' + stamp,
          'DTSTART:' + day.replace(/-/g, '') + 'T' + t.replace(':', '') + '00', 'DURATION:PT10M', rrule(event.days),
          'SUMMARY:' + summary, 'DESCRIPTION:' + body,
          'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + alarm, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
      };
      if (normalDays.length) {
        event.days = normalDays;
        const day = firstOn(normalDays);
        OCC_IDS.forEach(function (o) {
          const t = TIME_RE.test(times[o]) ? times[o] : DEFAULT_TIMES[o];
          const name = icsEscape(cleanText(label[o] || o, 60));
          event('eat2beat-' + o, day, t, '🥦 ' + name + ' — 5×5×5', name);
        });
      }
      if (fast && fastDays.length) {
        // [v1.7.0] Weekdays with the same window share one set of events; each distinct window gets its own
        // (first group keeps the original UIDs so re-importing updates rather than duplicates).
        // [v1.5.0] A recurring calendar rule can't change weekly, so the file uses the target window (no ramp).
        const nr = Object.assign({}, fast, { ramp: null });
        const groups = [], bySig = {};
        fastDays.slice().sort(function (x, y) { return x - y; }).forEach(function (d) {
          const s = fastingFor(nr, addDays('2026-01-04', d)); // a date on that weekday
          const sig = s.start + '-' + s.end;
          if (!bySig[sig]) { bySig[sig] = { days: [] }; groups.push(bySig[sig]); }
          bySig[sig].days.push(d);
        });
        // The biggest group (the everyday window) keeps the original UIDs; ties go to the earlier weekday.
        groups.sort(function (a, b) { return b.days.length - a.days.length; }); // stable sort keeps weekday order on ties
        groups.forEach(function (g, gi) {
          event.days = g.days;
          const day = firstOn(g.days);
          const sched = fastingFor(nr, day);
          const sfx = gi ? '-g' + (gi + 1) : '';
          sched.occasions.forEach(function (o) {
            const name = icsEscape(cleanText(label[o] || o, 60));
            event('eat2beat-fast-' + o + sfx, day, sched.times[o], '⏳ ' + name + ' — 5×5×5', name);
          });
          const closes = icsEscape(cleanText(label.windowCloses || 'Eating window closes', 60));
          event('eat2beat-fast-close' + sfx, day, sched.end, '⏳ ' + closes, closes);
        });
      }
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
      FAST_MODES: FAST_MODES, FAST_SPEC: FAST_SPEC, FAST_HOURS_MIN: FAST_HOURS_MIN, FAST_HOURS_MAX: FAST_HOURS_MAX,
      defaultFast: defaultFast, defaultRamp: defaultRamp, rampFor: rampFor, RAMP_WEEKS_MIN: RAMP_WEEKS_MIN, RAMP_WEEKS_MAX: RAMP_WEEKS_MAX, sanitizeFast: sanitizeFast, fastingFor: fastingFor, activeOccasions: activeOccasions,
      needFor: needFor, fastStatus: fastStatus,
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
      backupDue: backupDue, daysBetween: daysBetween, BACKUP_SNOOZE_DAYS: BACKUP_SNOOZE_DAYS, BACKUP_EVERY_DAYS: BACKUP_EVERY_DAYS,
      fastDayStatus: fastDayStatus, fastSig: fastSig, encodePlan: encodePlan, decodePlan: decodePlan,
      hasFood: hasFood, isComplete: isComplete, windowKept: windowKept, fastAdherence: fastAdherence, fluidStats: fluidStats, weeklySummary: weeklySummary, MAX_FLUID: MAX_FLUID, WATER_GOAL: WATER_GOAL,
      matchIngredients: matchIngredients, validBarcode: validBarcode, buildICS: buildICS,
      illnessesForFood: illnessesForFood, foodsForIllness: foodsForIllness
    });
  }

  root.E2B_CORE_FACTORY = factory;
})(typeof window !== 'undefined' ? window : globalThis);
