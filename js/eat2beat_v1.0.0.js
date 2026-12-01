/*!
 * eat2beat_v1.0.0.js — Eat2Beat Sickness UI (v1.0.0)
 * Vanilla JS, no dependencies. All DOM is built with createElement/textContent
 * (no innerHTML), so the strict CSP in index.html holds.
 */
(function () {
  'use strict';

  const VERSION = '1.0.0';
  const STORE_KEY = 'e2b.state';
  const D = window.E2B_DATA;
  const C = window.E2B_CORE;
  if (!D || !C) { document.body.textContent = 'Failed to load app data. Please reload.'; return; }

  // ---------------- DOM helper ----------------
  function h(tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'style') Object.assign(el.style, v); // CSSOM — allowed under CSP
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { append(el, k); }); return; }
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  const $ = function (sel) { return document.querySelector(sel); };

  // ---------------- State & persistence ----------------
  let storageOk = true;
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      return raw ? C.sanitizeState(JSON.parse(raw)) : C.defaultState();
    } catch (e) {
      storageOk = false; // private mode / blocked storage / corrupt JSON
      return C.defaultState();
    }
  }
  const state = load();
  function save() {
    C.pruneLog(state);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); storageOk = true; }
    catch (e) {
      if (storageOk) toast('Couldn\'t save — storage is full or blocked in this browser.');
      storageOk = false;
    }
  }
  // Keep tabs in sync if the app is open twice.
  window.addEventListener('storage', function (e) {
    if (e.key !== STORE_KEY) return;
    try {
      const next = C.sanitizeState(JSON.parse(e.newValue || 'null'));
      Object.assign(state, next);
      render();
    } catch (err) { /* ignore malformed cross-tab writes */ }
  });

  const ui = {
    tab: 'today',
    dateKey: null,             // null = follow "today" (survives midnight)
    q: '', sysFilter: new Set(), cat: '', favOnly: false, sort: 'az',
    pendingPlan: null
  };
  const curKey = function () { return ui.dateKey || C.todayKey(); };
  function dayOf(k, create) {
    let d = state.log[k];
    if (!d && create) { d = C.emptyDay(); state.log[k] = d; }
    return d;
  }
  function isFav(id) { return state.favorites.indexOf(id) !== -1; }
  function toggleFav(id) {
    const i = state.favorites.indexOf(id);
    if (i === -1) state.favorites.push(id); else state.favorites.splice(i, 1);
    save();
  }
  function toggleFocus(id) {
    const i = state.focus.indexOf(id);
    if (i === -1) state.focus.push(id); else state.focus.splice(i, 1);
    save();
  }
  function addFood(k, occ, id) {
    const day = dayOf(k, true);
    if (day[occ].indexOf(id) !== -1) return false;
    if (day[occ].length >= C.MAX_PER_OCCASION) { toast('That meal is full.'); return false; }
    day[occ].push(id); save(); return true;
  }
  function removeFood(k, occ, id) {
    const day = dayOf(k);
    if (!day) return;
    const i = day[occ].indexOf(id);
    if (i !== -1) day[occ].splice(i, 1);
    if (C.scoreDay(day).foods === 0) delete state.log[k];
    save();
  }

  // ---------------- Small components ----------------
  function sysChip(s, opts) {
    const sys = D.SYSTEMS[s];
    opts = opts || {};
    return h('span', { class: 'chip sys sys-' + s + (opts.off ? ' off' : ''), title: sys.name },
      h('span', { class: 'dot', 'aria-hidden': 'true' }), opts.short ? sys.short : sys.name);
  }
  function sysDots(food) {
    return h('span', { class: 'dots', 'aria-label': 'Supports ' + food.sys.map(function (s) { return D.SYSTEMS[s].name; }).join(', ') },
      D.SYSTEM_ORDER.map(function (s) {
        return h('span', { class: 'dot sys-' + s + (food.sys.indexOf(s) === -1 ? ' off' : ''), 'aria-hidden': 'true' });
      }));
  }
  function grandSlam(food) {
    return food.sys.length >= 4 ? h('span', { class: 'badge gs', title: 'Supports 4–5 defense systems' }, '★ Grand slam') : null;
  }
  function meter(label, value, max, cls) {
    const segs = [];
    for (let i = 0; i < max; i++) segs.push(h('span', { class: 'seg' + (i < value ? ' on' : '') }));
    return h('div', { class: 'meter ' + (cls || ''), role: 'img', 'aria-label': label + ': ' + value + ' of ' + max },
      h('div', { class: 'meter-top' }, h('span', { class: 'meter-label' }, label), h('strong', null, Math.min(value, max) + '/' + max)),
      h('div', { class: 'segs' }, segs));
  }
  function foodRow(f, opts) {
    opts = opts || {};
    return h('button', {
      class: 'row food-row' + (opts.selected ? ' selected' : ''), type: 'button',
      'aria-pressed': opts.selectable ? String(!!opts.selected) : null,
      onclick: function () { opts.onPick ? opts.onPick(f) : openFood(f.id); }
    },
      h('span', { class: 'row-icon', 'aria-hidden': 'true' }, opts.selected ? '✅' : D.CATEGORIES[f.cat].icon),
      h('span', { class: 'row-main' },
        h('span', { class: 'row-title' }, f.name, isFav(f.id) ? h('span', { class: 'fav-mark', 'aria-label': 'favorite' }, ' ♥') : null),
        h('span', { class: 'row-sub' }, D.CATEGORIES[f.cat].name, f.cautions.length ? ' · ⚠︎' : '')),
      sysDots(f));
  }

  // ---------------- Toast ----------------
  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  // ---------------- Sheet (modal dialog) ----------------
  const sheet = $('#sheet');
  const sheetBody = $('#sheet-body');
  let onSheetClose = null;
  function openSheet(title, content, onClose) {
    $('#sheet-title').textContent = title;
    sheetBody.replaceChildren(content);
    sheetBody.scrollTop = 0;
    onSheetClose = onClose || null;
    if (!sheet.open) {
      if (typeof sheet.showModal === 'function') sheet.showModal(); else sheet.setAttribute('open', '');
    }
  }
  function closeSheet() {
    if (sheet.open) { if (typeof sheet.close === 'function') sheet.close(); else sheet.removeAttribute('open'); }
  }
  sheet.addEventListener('close', function () {
    const cb = onSheetClose; onSheetClose = null;
    sheetBody.replaceChildren();
    if (cb) cb();
  });
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); }); // backdrop tap
  $('#sheet-close').addEventListener('click', closeSheet);

  // ---------------- Food detail ----------------
  function openFood(id) {
    const f = C.FOOD_BY_ID.get(id);
    if (!f) return;
    const k = curKey();
    const favBtn = h('button', { class: 'btn ' + (isFav(id) ? 'primary' : ''), type: 'button' });
    const paintFav = function () {
      favBtn.textContent = isFav(id) ? '♥ Favorite — tap to remove' : '♡ Add to my favorites';
      favBtn.className = 'btn ' + (isFav(id) ? 'primary' : '');
    };
    paintFav();
    favBtn.addEventListener('click', function () { toggleFav(id); paintFav(); render(); });

    const ills = C.illnessesForFood(f).slice(0, 8);
    const body = h('div', { class: 'detail' },
      h('p', { class: 'muted' }, D.CATEGORIES[f.cat].icon + ' ' + D.CATEGORIES[f.cat].name, ' ', grandSlam(f)),
      h('h3', null, 'Defense systems supported'),
      h('div', { class: 'chips' }, f.sys.map(function (s) { return sysChip(s); })),
      f.note ? h('p', { class: 'note' }, f.note) : null,
      f.cautions.length ? h('div', { class: 'caution', role: 'note' },
        h('strong', null, '⚠︎ Caution'),
        f.cautions.map(function (c) { return h('p', null, D.CAUTIONS[c]); })) : null,
      h('h3', null, 'Helps guard against'),
      h('ul', { class: 'link-list' }, ills.map(function (x) {
        return h('li', null, h('button', { class: 'linkish', type: 'button', onclick: function () { openIllness(x.ill.id); } },
          x.ill.icon + ' ' + x.ill.name), x.key ? h('span', { class: 'muted small' }, ' — ' + x.key) : null);
      })),
      h('h3', null, 'Add to ' + (k === C.todayKey() ? 'today' : prettyDate(k))),
      h('div', { class: 'occ-buttons' }, D.OCCASIONS.map(function (o) {
        const has = (dayOf(k) || {})[o.id] && dayOf(k)[o.id].indexOf(id) !== -1;
        return h('button', {
          class: 'btn small' + (has ? ' done' : ''), type: 'button', disabled: has,
          onclick: function (e) {
            if (addFood(k, o.id, id)) { e.currentTarget.disabled = true; e.currentTarget.classList.add('done'); toast(f.name + ' → ' + o.name); render(); }
          }
        }, o.icon + ' ' + o.name);
      })),
      h('div', { class: 'actions' }, favBtn)
    );
    openSheet(f.name, body);
  }

  // ---------------- Illness detail ----------------
  function openIllness(id) {
    const ill = C.ILL_BY_ID.get(id);
    if (!ill) return;
    const focusBtn = h('button', { type: 'button' });
    const paint = function () {
      const on = state.focus.indexOf(id) !== -1;
      focusBtn.className = 'btn ' + (on ? 'primary' : '');
      focusBtn.textContent = on ? '🎯 In my focus — planner prioritises it' : '🎯 Add to my focus';
    };
    paint();
    focusBtn.addEventListener('click', function () { toggleFocus(id); paint(); render(); });
    const more = C.foodsForIllness(ill, 15);
    const body = h('div', { class: 'detail' },
      h('p', null, ill.summary),
      h('h3', null, 'Defense systems involved'),
      h('div', { class: 'chips' }, ill.systems.map(function (s) {
        return h('button', { class: 'chip-btn', type: 'button', onclick: function () { openSystem(s); } }, sysChip(s));
      })),
      h('h3', null, 'Key foods'),
      h('div', { class: 'list' }, ill.keyFoods.map(function (kf) {
        const f = C.FOOD_BY_ID.get(kf[0]);
        return f ? h('div', { class: 'key-food' }, foodRow(f), h('p', { class: 'muted small' }, kf[1])) : null;
      })),
      h('h3', null, 'More foods for these systems'),
      h('div', { class: 'list' }, more.map(function (f) { return foodRow(f); })),
      h('h3', null, 'Beyond the plate'),
      h('ul', { class: 'bullets' }, ill.habits.map(function (x) { return h('li', null, x); })),
      h('div', { class: 'actions' }, focusBtn),
      h('p', { class: 'disclaimer small' }, 'Food supports prevention; it doesn\'t replace diagnosis or treatment. Talk to your clinician about your own risks.')
    );
    openSheet(ill.icon + ' ' + ill.name, body);
  }

  // ---------------- System detail ----------------
  function openSystem(s) {
    const sys = D.SYSTEMS[s];
    const foods = D.FOODS.filter(function (f) { return f.sys.indexOf(s) !== -1; });
    const ills = D.ILLNESSES.filter(function (i) { return i.systems.indexOf(s) !== -1; });
    const body = h('div', { class: 'detail' },
      h('p', null, sys.desc),
      sys.tooMuch.length ? [h('h3', null, 'When it runs too hot'), h('ul', { class: 'bullets' }, sys.tooMuch.map(function (x) { return h('li', null, x); }))] : null,
      h('h3', null, 'When it runs too weak'),
      h('ul', { class: 'bullets' }, sys.tooLittle.map(function (x) { return h('li', null, x); })),
      h('p', { class: 'note' }, sys.foodRole),
      h('h3', null, 'Preventable illnesses linked'),
      h('div', { class: 'chips' }, ills.map(function (i) {
        return h('button', { class: 'chip ill', type: 'button', onclick: function () { openIllness(i.id); } }, i.icon + ' ' + i.name);
      })),
      h('div', { class: 'actions' }, h('button', {
        class: 'btn primary', type: 'button',
        onclick: function () { ui.sysFilter = new Set([s]); ui.q = ''; ui.cat = ''; ui.favOnly = false; closeSheet(); go('foods'); }
      }, 'Browse all ' + foods.length + ' ' + sys.name + ' foods'))
    );
    openSheet(sys.icon + ' ' + sys.name, body);
  }

  // ---------------- Food picker (for a meal) ----------------
  function openPicker(k, occ) {
    const o = D.OCCASIONS.find(function (x) { return x.id === occ; });
    let q = '';
    const sysF = new Set();
    const list = h('div', { class: 'list', role: 'list' });
    const input = h('input', { type: 'search', class: 'search', placeholder: 'Search foods…', 'aria-label': 'Search foods', autocomplete: 'off', enterkeyhint: 'search' });
    const chips = h('div', { class: 'chips filter' });
    const paintChips = function () {
      chips.replaceChildren.apply(chips, D.SYSTEM_ORDER.map(function (s) {
        return h('button', {
          class: 'chip-btn', type: 'button', 'aria-pressed': String(sysF.has(s)),
          onclick: function () { if (sysF.has(s)) sysF.delete(s); else sysF.add(s); paintChips(); paint(); }
        }, sysChip(s, { short: true, off: !sysF.has(s) }));
      }));
    };
    // Show foods covering systems still missing today first.
    const paint = function () {
      const day = dayOf(k) || C.emptyDay();
      const inMeal = new Set(day[occ]);
      const missing = D.SYSTEM_ORDER.filter(function (s) { return !C.scoreDay(day).systems.has(s); });
      const items = filterFoods(q, sysF, '', false).sort(function (a, b) {
        const fa = isFav(a.id) ? 1 : 0, fb = isFav(b.id) ? 1 : 0;
        if (fa !== fb) return fb - fa;
        const ma = a.sys.filter(function (s) { return missing.indexOf(s) !== -1; }).length;
        const mb = b.sys.filter(function (s) { return missing.indexOf(s) !== -1; }).length;
        return mb - ma || b.sys.length - a.sys.length || a.name.localeCompare(b.name);
      });
      list.replaceChildren.apply(list, items.length ? items.map(function (f) {
        return foodRow(f, {
          selectable: true, selected: inMeal.has(f.id),
          onPick: function (food) {
            if (inMeal.has(food.id)) removeFood(k, occ, food.id); else addFood(k, occ, food.id);
            paint();
          }
        });
      }) : [h('p', { class: 'empty' }, 'No foods match.')]);
    };
    let raf = 0;
    input.addEventListener('input', function () {
      q = input.value; cancelAnimationFrame(raf); raf = requestAnimationFrame(paint);
    });
    paintChips(); paint();
    openSheet(o.icon + ' ' + o.name, h('div', null,
      h('div', { class: 'sticky-tools' }, input, chips,
        h('p', { class: 'muted small' }, 'Favorites first, then foods that fill today\'s missing systems. Tap to add or remove.')),
      list,
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', onclick: closeSheet }, 'Done'))
    ), render);
  }

  function filterFoods(q, sysF, cat, favOnly) {
    const needle = q.trim().toLowerCase();
    return D.FOODS.filter(function (f) {
      if (needle && f.name.toLowerCase().indexOf(needle) === -1 && D.CATEGORIES[f.cat].name.toLowerCase().indexOf(needle) === -1) return false;
      if (cat && f.cat !== cat) return false;
      if (favOnly && !isFav(f.id)) return false;
      for (const s of sysF) if (f.sys.indexOf(s) === -1) return false;
      return true;
    });
  }

  function prettyDate(k) {
    const d = C.parseKey(k);
    if (!d) return k;
    const t = C.todayKey();
    if (k === t) return 'Today';
    if (k === C.addDays(t, -1)) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }

  // ---------------- Views ----------------
  function viewToday() {
    const k = curKey();
    const t = C.todayKey();
    const day = dayOf(k);
    const sc = C.scoreDay(day);
    const str = C.streak(state, t);

    const nav = h('div', { class: 'date-nav' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous day', onclick: function () { ui.dateKey = C.addDays(k, -1); ui.pendingPlan = null; render(); } }, '‹'),
      h('button', { class: 'date-label', type: 'button', onclick: function () { ui.dateKey = null; ui.pendingPlan = null; render(); }, 'aria-label': 'Jump to today' }, prettyDate(k)),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next day', disabled: k >= t, onclick: function () { const n = C.addDays(k, 1); ui.dateKey = n >= t ? null : n; ui.pendingPlan = null; render(); } }, '›'));

    const score = h('section', { class: 'card score' + (sc.complete ? ' complete' : '') },
      h('div', { class: 'score-head' },
        h('h2', null, sc.complete ? '🎉 5×5×5 complete!' : 'Your 5×5×5'),
        str ? h('span', { class: 'badge streak' }, '🔥 ' + str + '-day streak') : null),
      meter('Foods', sc.foods, 5, 'm-foods'),
      meter('Defense systems', sc.systemCount, 5, 'm-sys'),
      meter('Meals & snacks', sc.occasions, 5, 'm-occ'),
      h('div', { class: 'chips' }, D.SYSTEM_ORDER.map(function (s) {
        return h('button', { class: 'chip-btn', type: 'button', onclick: function () { openSystem(s); } }, sysChip(s, { short: true, off: !sc.systems.has(s) }));
      })));

    // Planner suggestion
    let planCard = null;
    if (ui.pendingPlan && ui.pendingPlan.key === k) {
      const p = ui.pendingPlan.slots;
      planCard = h('section', { class: 'card plan' },
        h('h2', null, '✨ Suggested 5×5×5 day'),
        h('p', { class: 'muted small' }, (state.focus.length ? 'Tuned for your focus: ' + state.focus.map(function (i) { return C.ILL_BY_ID.get(i).name; }).join(', ') + '. ' : '') + 'Favorites are preferred.'),
        D.OCCASIONS.map(function (o) {
          return h('div', { class: 'plan-row' }, h('span', { class: 'plan-occ' }, o.icon + ' ' + o.name),
            h('span', null, p[o.id].map(function (id) { return C.FOOD_BY_ID.get(id).name; }).join(', ')));
        }),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', type: 'button', onclick: function () {
            D.OCCASIONS.forEach(function (o) { p[o.id].forEach(function (id) { addFood(k, o.id, id); }); });
            ui.pendingPlan = null; toast('Plan added'); render();
          } }, 'Add to my day'),
          h('button', { class: 'btn', type: 'button', onclick: makePlan }, '🔀 Shuffle'),
          h('button', { class: 'btn ghost', type: 'button', onclick: function () { ui.pendingPlan = null; render(); } }, 'Dismiss')));
    }
    function makePlan() {
      ui.pendingPlan = { key: k, slots: C.planDay({ favorites: state.favorites, focus: state.focus }) };
      render();
    }

    const meals = D.OCCASIONS.map(function (o) {
      const list = (day && day[o.id]) || [];
      return h('section', { class: 'card meal' + (list.length ? ' has' : '') },
        h('div', { class: 'meal-head' },
          h('h3', null, o.icon + ' ' + o.name),
          h('button', { class: 'btn small primary', type: 'button', onclick: function () { openPicker(k, o.id); }, 'aria-label': 'Add food to ' + o.name }, '+ Add')),
        list.length ? h('div', { class: 'meal-foods' }, list.map(function (id) {
          const f = C.FOOD_BY_ID.get(id);
          return h('span', { class: 'food-chip' },
            h('button', { class: 'food-chip-name', type: 'button', onclick: function () { openFood(id); } }, f.name),
            sysDots(f),
            h('button', { class: 'food-chip-x', type: 'button', 'aria-label': 'Remove ' + f.name, onclick: function () { removeFood(k, o.id, id); render(); } }, '×'));
        })) : h('p', { class: 'muted small' }, 'Nothing logged yet.'));
    });

    return h('div', { class: 'view' }, nav, score,
      planCard || h('button', { class: 'btn block plan-btn', type: 'button', onclick: makePlan }, '✨ Plan my 5×5×5 day for me'),
      meals,
      h('p', { class: 'muted small center' }, 'Goal: at least 5 foods you enjoy, covering all 5 defense systems, spread over 5 meals & snacks.'));
  }

  function viewFoods() {
    const list = h('div', { class: 'list', role: 'list' });
    const count = h('p', { class: 'muted small' });
    const paint = function () {
      const items = filterFoods(ui.q, ui.sysFilter, ui.cat, ui.favOnly);
      if (ui.sort === 'sys') items.sort(function (a, b) { return b.sys.length - a.sys.length || a.name.localeCompare(b.name); });
      else items.sort(function (a, b) { return a.name.localeCompare(b.name); });
      count.textContent = items.length + ' of ' + D.FOODS.length + ' foods';
      list.replaceChildren.apply(list, items.length ? items.map(function (f) { return foodRow(f); }) : [h('p', { class: 'empty' }, 'No foods match these filters.')]);
    };
    const input = h('input', { type: 'search', class: 'search', placeholder: 'Search ' + D.FOODS.length + ' foods…', value: ui.q, 'aria-label': 'Search foods', autocomplete: 'off', enterkeyhint: 'search' });
    let raf = 0;
    input.addEventListener('input', function () { ui.q = input.value; cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); });
    const chips = h('div', { class: 'chips filter' }, D.SYSTEM_ORDER.map(function (s) {
      return h('button', {
        class: 'chip-btn', type: 'button', 'aria-pressed': String(ui.sysFilter.has(s)),
        onclick: function () { if (ui.sysFilter.has(s)) ui.sysFilter.delete(s); else ui.sysFilter.add(s); render(); }
      }, sysChip(s, { short: true, off: !ui.sysFilter.has(s) }));
    }));
    const catSel = h('select', { class: 'select', 'aria-label': 'Category', onchange: function (e) { ui.cat = e.target.value; paint(); } },
      h('option', { value: '' }, 'All categories'),
      Object.keys(D.CATEGORIES).map(function (c) { return h('option', { value: c, selected: ui.cat === c }, D.CATEGORIES[c].icon + ' ' + D.CATEGORIES[c].name); }));
    const sortSel = h('select', { class: 'select', 'aria-label': 'Sort', onchange: function (e) { ui.sort = e.target.value; paint(); } },
      h('option', { value: 'az', selected: ui.sort === 'az' }, 'A–Z'),
      h('option', { value: 'sys', selected: ui.sort === 'sys' }, 'Most systems'));
    const favT = h('button', { class: 'btn small' + (ui.favOnly ? ' primary' : ''), type: 'button', 'aria-pressed': String(ui.favOnly), onclick: function () { ui.favOnly = !ui.favOnly; render(); } }, '♥ Favorites');
    paint();
    return h('div', { class: 'view' },
      h('div', { class: 'sticky-tools' }, input, chips, h('div', { class: 'toolbar' }, catSel, sortSel, favT), count),
      h('p', { class: 'muted small' }, 'Pick at least 5 favorites you genuinely enjoy — the planner builds your days around them. Selecting several systems shows foods that hit all of them.'),
      list);
  }

  function viewIllness() {
    return h('div', { class: 'view' },
      h('p', { class: 'lead' }, 'Most chronic disease is shaped by everyday choices. Tap a condition to see which defense systems guard against it and which foods support them. Add conditions to your focus to tune the day planner.'),
      h('div', { class: 'grid' }, D.ILLNESSES.map(function (ill) {
        const on = state.focus.indexOf(ill.id) !== -1;
        return h('button', { class: 'card ill-card' + (on ? ' focus' : ''), type: 'button', onclick: function () { openIllness(ill.id); } },
          h('span', { class: 'ill-icon', 'aria-hidden': 'true' }, ill.icon),
          h('span', { class: 'ill-name' }, ill.name, on ? h('span', { class: 'badge' }, '🎯 focus') : null),
          h('span', { class: 'dots' }, D.SYSTEM_ORDER.map(function (s) { return h('span', { class: 'dot sys-' + s + (ill.systems.indexOf(s) === -1 ? ' off' : ''), 'aria-hidden': 'true' }); })));
      })),
      h('p', { class: 'disclaimer small' }, 'Educational only — not a diagnosis or treatment plan.'));
  }

  function viewSystems() {
    return h('div', { class: 'view' },
      h('p', { class: 'lead' }, 'Dr. William Li\'s framework: your body has five health defense systems, and each is influenced by what you eat. The goal is balance — not too much, not too little.'),
      D.SYSTEM_ORDER.map(function (s) {
        const sys = D.SYSTEMS[s];
        const n = D.FOODS.filter(function (f) { return f.sys.indexOf(s) !== -1; }).length;
        return h('button', { class: 'card sys-card sys-' + s, type: 'button', onclick: function () { openSystem(s); } },
          h('span', { class: 'sys-title' }, sys.icon + ' ' + sys.name),
          h('span', { class: 'muted small' }, sys.short + ' · ' + n + ' foods'),
          h('span', { class: 'sys-desc' }, sys.desc));
      }),
      h('section', { class: 'card' },
        h('h2', null, 'The 5×5×5 framework'),
        h('ol', { class: 'bullets' },
          h('li', null, h('strong', null, '5 defense systems'), ' — angiogenesis, regeneration, microbiome, DNA protection, immunity.'),
          h('li', null, h('strong', null, '5 foods a day'), ' — at least five health-supporting foods you already like, together touching every system.'),
          h('li', null, h('strong', null, '5 times a day'), ' — spread them across breakfast, lunch, dinner and two snacks.')),
        h('p', { class: 'muted small' }, 'It\'s about adding foods you enjoy, not strict restriction. "Grand slam" foods support four or five systems at once.')));
  }

  function viewMore() {
    const t = C.todayKey();
    const rows = [];
    for (let i = 0; i < 14; i++) {
      const k = C.addDays(t, -i);
      const sc = C.scoreDay(state.log[k]);
      rows.push(h('button', { class: 'row hist-row', type: 'button', onclick: function () { ui.dateKey = k === t ? null : k; go('today'); } },
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, prettyDate(k)),
          h('span', { class: 'row-sub' }, sc.foods + ' foods · ' + sc.systemCount + '/5 systems · ' + sc.occasions + '/5 meals')),
        h('span', { class: 'dots' }, D.SYSTEM_ORDER.map(function (s) { return h('span', { class: 'dot sys-' + s + (sc.systems.has(s) ? '' : ' off'), 'aria-hidden': 'true' }); })),
        sc.complete ? h('span', { 'aria-label': 'complete' }, ' ✅') : null));
    }
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', 'aria-label': 'Import backup file' });
    fileIn.addEventListener('change', function () {
      const file = fileIn.files && fileIn.files[0];
      fileIn.value = '';
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { toast('That file is too large to be an Eat2Beat backup.'); return; }
      const r = new FileReader();
      r.onerror = function () { toast('Couldn\'t read that file.'); };
      r.onload = function () {
        let parsed;
        try { parsed = JSON.parse(String(r.result)); } catch (e) { toast('Not a valid backup (bad JSON).'); return; }
        if (!parsed || parsed.app !== 'eat2beat') { toast('Not an Eat2Beat backup.'); return; }
        const clean = C.sanitizeState(parsed.state);
        if (!window.confirm('Replace your current data with this backup (' + Object.keys(clean.log).length + ' days)?')) return;
        Object.assign(state, clean); save(); toast('Backup restored'); render();
      };
      r.readAsText(file);
    });
    return h('div', { class: 'view' },
      h('section', { class: 'card' }, h('h2', null, 'Last 14 days'), h('div', { class: 'list' }, rows)),
      installCard(),
      h('section', { class: 'card' },
        h('h2', null, 'Your data'),
        h('p', { class: 'muted small' }, 'Everything stays on this device — no account, no tracking, no network calls. Back up to move it to another phone.'),
        storageOk ? null : h('p', { class: 'caution' }, 'Storage is unavailable in this browser mode; changes won\'t persist.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', onclick: exportData }, '⬇︎ Export backup'),
          h('button', { class: 'btn', type: 'button', onclick: function () { fileIn.click(); } }, '⬆︎ Import backup'),
          h('button', { class: 'btn danger', type: 'button', onclick: function () {
            if (!window.confirm('Erase all logs, favorites and focus areas? This can\'t be undone.')) return;
            Object.assign(state, C.defaultState()); save(); ui.pendingPlan = null; toast('All data erased'); render();
          } }, 'Erase all data')),
        fileIn),
      h('section', { class: 'card' },
        h('h2', null, 'About'),
        h('p', null, 'Eat2Beat Sickness puts Dr. William W. Li\'s 5×5×5 framework from ', h('em', null, 'Eat to Beat Disease'), ' (2019) in your pocket: ' + D.FOODS.length + ' foods, 5 defense systems, ' + D.ILLNESSES.length + ' preventable conditions.'),
        h('p', { class: 'muted small' }, 'Independent educational project; not affiliated with or endorsed by Dr. Li or his publishers. Food–system tags summarise his framework and public talks — see the book for the full evidence.'),
        h('p', { class: 'disclaimer small' }, 'Not medical advice. Food complements, and never replaces, care from a qualified clinician. Check cautions (⚠︎) for medicine interactions, and talk to your doctor before major diet changes — especially if you are pregnant, take blood thinners, or manage a chronic condition.'),
        h('p', { class: 'muted small' }, 'Version ' + VERSION)));
  }

  function exportData() {
    const payload = { app: 'eat2beat', version: VERSION, exported: new Date().toISOString(), state: state };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: 'eat2beat-backup-' + C.todayKey() + '.json' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000); // avoid leaking blob memory
  }

  // ---------------- PWA install ----------------
  let deferredInstall = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; if (ui.tab === 'more') render(); });
  window.addEventListener('appinstalled', function () { deferredInstall = null; toast('Installed!'); });
  function installCard() {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (standalone) return null;
    return h('section', { class: 'card' },
      h('h2', null, '📲 Install on your phone'),
      deferredInstall
        ? h('button', { class: 'btn primary', type: 'button', onclick: function () {
            const p = deferredInstall; deferredInstall = null;
            p.prompt(); p.userChoice.finally(render);
          } }, 'Install app')
        : h('p', { class: 'muted small' }, 'iPhone: tap Share → "Add to Home Screen". Android: browser menu → "Install app". Works offline afterwards.'));
  }

  // ---------------- Router ----------------
  const VIEWS = { today: viewToday, foods: viewFoods, illness: viewIllness, systems: viewSystems, more: viewMore };
  const TITLES = { today: 'Today', foods: 'Foods', illness: 'Prevent illness', systems: 'Defense systems', more: 'History & settings' };
  function go(tab) {
    if (location.hash !== '#' + tab) location.hash = tab; else route();
  }
  function route() {
    const t = location.hash.replace(/^#\/?/, '');
    ui.tab = Object.prototype.hasOwnProperty.call(VIEWS, t) ? t : 'today';
    render();
    window.scrollTo(0, 0);
  }
  function render() {
    const main = $('#main');
    const y = window.scrollY;
    main.replaceChildren(VIEWS[ui.tab]());
    window.scrollTo(0, y);
    $('#view-title').textContent = TITLES[ui.tab];
    document.title = TITLES[ui.tab] + ' · Eat2Beat';
    document.querySelectorAll('.tabbar a').forEach(function (a) {
      const on = a.getAttribute('href') === '#' + ui.tab;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  window.addEventListener('hashchange', route);
  // Re-render when returning to the app (e.g. the next morning) so "today" is current.
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !sheet.open) render(); });

  $('#app-version').textContent = 'v' + VERSION;
  route();

  // ---------------- Service worker ----------------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* offline mode unavailable; app still works */ });
    });
  }
})();
