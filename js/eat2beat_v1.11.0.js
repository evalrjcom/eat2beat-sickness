/*!
 * eat2beat_v1.11.0.js — Eat2Beat Sickness UI (v1.11.0)
 * Vanilla JS, no dependencies. All DOM is built with createElement/textContent
 * (no innerHTML), so the strict CSP in index.html holds.
 *
 * [v1.2.0] Async boot: food/recipe/locale JSON are fetched on demand (and cached
 * offline by sw.js) before the dataset and core are built. New: household
 * profiles, Plan tab (week plan, grocery list, meal templates, recipes),
 * weekly variety score, "missing today" nudge, recent foods + fast picker,
 * risk profile with weekly summaries, insights heatmap, doctor report,
 * reminders (in-app + .ics calendar), barcode/label scanner, en/es/zh.
 */
(function () {
  'use strict';

  const VERSION = '1.11.0';
  const STORE_KEY = 'e2b.v2';          // [v1.2.0] household store (schema 2)
  const LEGACY_KEY = 'e2b.state';      // v1.x single-user state, migrated on first run
  const DATA_FILES = { foods: 'data/foods_v1.11.0.json', recipes: 'data/recipes_v1.11.0.json' };
  const localeFile = function (l) { return 'data/i18n_' + l + '_v1.11.0.json'; };
  const OFF_API = 'https://world.openfoodfacts.org/api/v2/product/';
  const I18N = window.E2B_I18N;
  const t = I18N.t;

  let D = null, C = null, S = null;    // dataset, core, store — set during boot

  // ---------------- DOM helpers ----------------
  function h(tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'style') Object.assign(el.style, v); // CSSOM — allowed under CSP
      else el.setAttribute(k, v === true ? '' : String(v));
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
  function rid(prefix) {
    const a = new Uint32Array(2);
    (window.crypto && crypto.getRandomValues) ? crypto.getRandomValues(a) : (a[0] = Math.random() * 4e9, a[1] = Date.now());
    return prefix + (a[0].toString(36) + a[1].toString(36)).slice(0, 12);
  }
  const fmtLocale = function () { return { en: 'en', es: 'es', zh: 'zh-CN' }[I18N.lang()] || 'en'; };

  // ---------------- Toast ----------------
  let toastTimer = 0;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2800);
  }

  // ---------------- Fetch with timeout + size cap ----------------
  async function getJSON(url, opts) {
    opts = opts || {};
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, opts.timeout || 10000);
    try {
      const res = await fetch(url, { signal: ctrl.signal, credentials: opts.credentials || 'same-origin', cache: opts.cache || 'default' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const len = Number(res.headers.get('content-length') || 0);
      const cap = opts.maxBytes || 3 * 1024 * 1024;
      if (len > cap) throw new Error('response too large');
      // [v1.10.1] Read the body as a capped stream: res.text() buffered the whole response (even a chunked
      // one with no Content-Length) before the cap was checked, so a hostile/huge reply could exhaust memory.
      if (!res.body || !res.body.getReader) {
        const text = await res.text();
        if (text.length > cap) throw new Error('response too large');
        return JSON.parse(text);
      }
      const reader = res.body.getReader(), chunks = [];
      let got = 0;
      for (;;) {
        const r = await reader.read();
        if (r.done) break;
        got += r.value.byteLength;
        if (got > cap) { try { await reader.cancel(); } catch (e) { /* already closed */ } throw new Error('response too large'); }
        chunks.push(r.value);
      }
      const all = new Uint8Array(got);
      let off = 0;
      chunks.forEach(function (c) { all.set(c, off); off += c.byteLength; });
      return JSON.parse(new TextDecoder('utf-8').decode(all));
    } finally { clearTimeout(timer); }
  }

  // ---------------- Store & persistence ----------------
  let storageOk = true;
  let corruptMem = null, corruptKey = null; // [v1.10.0] unreadable saved data, kept so it can be downloaded
  function readRaw() {
    let raw = null, legacy = null;
    try { raw = localStorage.getItem(STORE_KEY); legacy = raw ? null : localStorage.getItem(LEGACY_KEY); }
    catch (e) { storageOk = false; return null; }
    const txt = raw || legacy;
    if (!txt) return null;
    try { return JSON.parse(txt); }
    catch (e) {
      corruptMem = txt; corruptKey = (raw ? STORE_KEY : LEGACY_KEY) + '.corrupt';
      try { localStorage.setItem(corruptKey, txt); } catch (e2) { /* quota: the in-memory copy is still offered this session */ }
      return null;
    }
  }
  // [v1.10.0] A copy kept from an earlier session (or this one) when the saved data couldn't be parsed.
  function findUnreadable() {
    if (corruptMem !== null) return;
    try {
      [STORE_KEY, LEGACY_KEY].forEach(function (k) {
        const v = corruptMem === null ? localStorage.getItem(k + '.corrupt') : null;
        if (v) { corruptMem = v; corruptKey = k + '.corrupt'; }
      });
    } catch (e) { /* storage blocked */ }
  }
  function recoveryCard() {
    if (corruptMem === null) return null;
    return h('section', { class: 'card nudge', id: 'recovery-card' },
      h('h3', null, '🛟 ' + t('corruptTitle')),
      h('p', { class: 'small' }, t('corruptBody')),
      h('div', { class: 'chips' },
        h('button', { class: 'btn small primary', type: 'button', id: 'recovery-download', onclick: function () {
          downloadFile(corruptMem, 'eat2beat-unreadable-' + C.todayKey() + '.json', 'application/json');
        } }, '⬇︎ ' + t('corruptDownload')),
        h('button', { class: 'btn small', type: 'button', id: 'recovery-dismiss', onclick: function () {
          try { localStorage.removeItem(corruptKey); } catch (e) { /* ignore */ }
          corruptMem = null; corruptKey = null; render();
        } }, t('corruptDismiss'))));
  }
  // [v1.10.0] Saving fails (storage full or blocked): a toast once is easy to miss, so keep a warning on screen.
  function storageBanner() {
    if (storageOk) return null;
    return h('section', { class: 'card nudge', id: 'storage-warn' },
      h('h3', null, '⚠︎ ' + t('storageWarnTitle')),
      h('p', { class: 'small' }, t('storageWarnBody')),
      h('button', { class: 'btn small primary', type: 'button', onclick: exportData }, '⬇︎ ' + t('exportBackup')));
  }
  const P = function () { return S.profiles[S.active]; };     // active profile
  let favCache = null;
  function favSet() { return favCache || (favCache = new Set(P().favorites)); }
  function isFav(id) { return favSet().has(id); }
  function save() {
    favCache = null;
    // [v1.4.1] Pruning sorted every profile's 730 keys on every save; only the active profile changes and only
    // needs it once it is over the cap (stores are already bounded by sanitizeStore on load/import).
    if (Object.keys(P().log).length > 730) C.pruneLog(P());
    try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); storageOk = true; }
    catch (e) {
      if (storageOk) toast(t('saveFailed'));
      storageOk = false;
    }
  }
  window.addEventListener('storage', function (e) {
    if (!S || (e.key !== STORE_KEY && e.key !== null)) return;
    try {
      const next = C.sanitizeStore(e.newValue ? JSON.parse(e.newValue) : null);
      const langChanged = next.settings.lang !== S.settings.lang;
      S = next; favCache = null; ui.pendingPlan = null;
      if (langChanged) { location.reload(); return; }
      if (!sheet.open) render();
      scheduleReminders();
    } catch (err) { /* ignore malformed cross-tab writes */ }
  });

  const ui = {
    tab: 'today', dateKey: null,
    q: '', sysFilter: new Set(), cat: '', favOnly: false, sort: 'az',
    pendingPlan: null, planTab: 'week', recipeFav: false, recipeOcc: '',
    month: null, reportDays: 30
  };
  const curKey = function () { return ui.dateKey || C.todayKey(); };
  function dayOf(k, create) {
    let d = P().log[k];
    if (!d && create) { d = C.emptyDay(); P().log[k] = d; }
    return d;
  }
  // [v1.3.0] Stamp a day with how many eating occasions its fasting schedule needs (absent = 5).
  // Done when food is logged (and when the schedule changes, for today only) so past days keep
  // the rule they were eaten under and editing the schedule never rewrites history.
  function syncNeed(k, day) {
    if (!day) return;
    const n = C.needFor(P().fast, k);
    if (n < 5) day.need = n; else delete day.need;
  }
  function addFood(k, occ, id, quiet) {
    const had = C.scoreDay(dayOf(k)).foods > 0; // [v1.4.0] a water-only day has no rule yet
    const day = dayOf(k, true);
    // [v1.3.1] Stamp only brand-new days. Re-stamping on every add let an edit to a past day silently
    // swap its rule (3 meals → 5) and break a streak after the schedule had been turned off.
    if (!had) syncNeed(k, day);
    if (day[occ].indexOf(id) !== -1) return false;
    if (day[occ].length >= C.MAX_PER_OCCASION) { if (!quiet) toast(t('mealFull')); return false; }
    day[occ].push(id); save(); return true;
  }
  function removeFood(k, occ, id) {
    const day = dayOf(k);
    if (!day) return;
    const i = day[occ].indexOf(id);
    if (i !== -1) day[occ].splice(i, 1);
    if (C.scoreDay(day).foods === 0) {
      // [v1.4.0] No food left: drop the food-only flags, and the day itself unless water/tea remain.
      delete day.out; delete day.need;
      if (!(day.water > 0 || day.tea > 0)) delete P().log[k];
    }
    save();
  }
  function toggleIn(arr, v) { const i = arr.indexOf(v); if (i === -1) arr.push(v); else arr.splice(i, 1); }

  // ---------------- Small components ----------------
  function occName(o) { const x = D.OCCASIONS.find(function (y) { return y.id === o; }); return x ? x.icon + ' ' + x.name : o; }
  function foodName(id) { const f = C.FOOD_BY_ID.get(id); return f ? f.name : id; }
  function sysChip(s, opts) {
    const sys = D.SYSTEMS[s];
    opts = opts || {};
    return h('span', { class: 'chip sys sys-' + s + (opts.off ? ' off' : ''), title: sys.name },
      h('span', { class: 'dot', 'aria-hidden': 'true' }), opts.short ? sys.short : sys.name);
  }
  function sysDots(sysArr, label) {
    const set = new Set(sysArr);
    return h('span', { class: 'dots', 'aria-label': label || (t('supports') + ' ' + sysArr.map(function (s) { return D.SYSTEMS[s].name; }).join(', ')) },
      D.SYSTEM_ORDER.map(function (s) { return h('span', { class: 'dot sys-' + s + (set.has(s) ? '' : ' off'), 'aria-hidden': 'true' }); }));
  }
  function grandSlam(food) {
    return food.sys.length >= 4 ? h('span', { class: 'badge gs', title: t('grandSlamTip') }, '★ ' + t('grandSlam')) : null;
  }
  function meter(label, value, max, cls) {
    const v = Math.min(value, max);
    const segs = [];
    for (let i = 0; i < max; i++) segs.push(h('span', { class: 'seg' + (i < value ? ' on' : '') }));
    return h('div', { class: 'meter ' + (cls || ''), role: 'img', 'aria-label': label + ': ' + v + ' / ' + max },
      h('div', { class: 'meter-top' }, h('span', { class: 'meter-label' }, label), h('strong', null, v + '/' + max)),
      h('div', { class: 'segs' }, segs));
  }
  // [v1.11.0] Progress ring for the day's 5x5x5 (decorative: the three meters beside it carry the accessible values).
  function ring(frac, text) {
    const NS = 'http://www.w3.org/2000/svg', R = 34, CIRC = 2 * Math.PI * R;
    const mk = function (tag, attrs) { const e = document.createElementNS(NS, tag); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; };
    const svg = mk('svg', { viewBox: '0 0 80 80', width: '84', height: '84', 'aria-hidden': 'true', focusable: 'false', class: 'ring-svg' });
    svg.appendChild(mk('circle', { cx: '40', cy: '40', r: String(R), class: 'ring-track', fill: 'none', 'stroke-width': '8' }));
    const f = Math.max(0, Math.min(1, frac));
    svg.appendChild(mk('circle', { cx: '40', cy: '40', r: String(R), class: 'ring-fill', fill: 'none', 'stroke-width': '8', 'stroke-linecap': 'round',
      'stroke-dasharray': (CIRC * f).toFixed(1) + ' ' + CIRC.toFixed(1), transform: 'rotate(-90 40 40)' }));
    const label = mk('text', { x: '40', y: '46', 'text-anchor': 'middle', class: 'ring-text' });
    label.textContent = text;
    svg.appendChild(label);
    return h('div', { class: 'ring', 'aria-hidden': 'true' }, svg);
  }
  function bar(value, max, color, label) {
    const pct = max ? Math.round(Math.min(1, value / max) * 100) : 0;
    return h('div', { class: 'bar', role: 'img', 'aria-label': label + ': ' + pct + '%' },
      h('span', { class: 'bar-fill', style: { width: pct + '%', background: color || 'var(--brand)' } }));
  }
  function foodRow(f, opts) {
    opts = opts || {};
    const icon = h('span', { class: 'row-icon', 'aria-hidden': 'true' }, opts.selected ? '✅' : D.CATEGORIES[f.cat].icon);
    const btn = h('button', {
      class: 'row food-row' + (opts.selected ? ' selected' : ''), type: 'button',
      'aria-pressed': opts.selectable ? String(!!opts.selected) : null,
      onclick: function () { opts.onPick ? opts.onPick(f) : openFood(f.id); }
    },
      icon,
      h('span', { class: 'row-main' },
        h('span', { class: 'row-title' }, f.name, isFav(f.id) ? h('span', { class: 'fav-mark', 'aria-label': t('favorite') }, ' ♥') : null),
        h('span', { class: 'row-sub' }, D.CATEGORIES[f.cat].name, f.cautions.length ? ' · ⚠︎' : '')),
      sysDots(f.sys));
    btn._icon = icon; btn._cat = D.CATEGORIES[f.cat].icon;
    return btn;
  }
  function setRowSelected(btn, on) {
    btn.classList.toggle('selected', on);
    btn.setAttribute('aria-pressed', String(on));
    btn._icon.textContent = on ? '✅' : btn._cat;
  }
  function segmented(options, value, onChange, label) {
    return h('div', { class: 'segmented', role: 'tablist', 'aria-label': label },
      options.map(function (o) {
        return h('button', { type: 'button', role: 'tab', class: o[0] === value ? 'on' : '', 'aria-selected': String(o[0] === value), onclick: function () { onChange(o[0]); } }, o[1]);
      }));
  }
  function prettyDate(k, long) {
    const d = C.parseKey(k);
    if (!d) return k;
    const tk = C.todayKey();
    if (k === tk) return t('today');
    if (k === C.addDays(tk, -1)) return t('yesterday');
    if (k === C.addDays(tk, 1)) return t('tomorrow');
    return d.toLocaleDateString(fmtLocale(), long ? { weekday: 'long', month: 'long', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' });
  }

  // ---------------- Sheet (modal dialog) with history integration ----------------
  const sheet = $('#sheet');
  const sheetBody = $('#sheet-body');
  const hasDialog = typeof sheet.showModal === 'function';
  let onSheetClose = null, afterClose = null, sheetHistory = false, closeHandled = true;
  function openSheet(title, content, onClose) {
    if (sheet.open && onSheetClose) { const prev = onSheetClose; onSheetClose = null; prev(); }
    $('#sheet-title').textContent = title;
    sheetBody.replaceChildren(content);
    sheetBody.scrollTop = 0;
    onSheetClose = onClose || null;
    closeHandled = false;
    if (!sheet.open) {
      if (hasDialog) sheet.showModal(); else sheet.setAttribute('open', '');
      try { history.pushState({ e2bSheet: true }, ''); sheetHistory = true; } catch (e) { sheetHistory = false; }
    }
  }
  function finishClose() {
    sheetHistory = false;
    if (!sheet.open) return;
    if (hasDialog) sheet.close(); else sheet.removeAttribute('open');
    // [v1.2.0] Run cleanup synchronously: the dialog 'close' event is queued as a task, so a
    // sheet opened in between would otherwise have its new body wiped by the late event.
    onDialogClosed();
  }
  function closeSheet(then) {
    if (typeof then === 'function') afterClose = then;
    if (!sheet.open) { runAfterClose(); return; }
    if (sheetHistory && history.state && history.state.e2bSheet) history.back();
    else finishClose();
  }
  function runAfterClose() { const fn = afterClose; afterClose = null; if (fn) fn(); }
  function onDialogClosed() {
    if (closeHandled) return; // already cleaned up for this opening
    closeHandled = true;
    const cb = onSheetClose; onSheetClose = null;
    sheetBody.replaceChildren();
    if (cb) cb();
    runAfterClose();
  }
  // [v1.8.1] The dialog's 'close' event is queued as a task. If a new sheet was opened before it fired, the dialog is open again
  // and the event belongs to the previous sheet — running the cleanup would wipe the new sheet's body (seen when a link-opened
  // sheet appeared right after another closed). finishClose() already ran the cleanup synchronously for the old one.
  sheet.addEventListener('close', function () { if (!sheet.open) onDialogClosed(); });
  sheet.addEventListener('cancel', function (e) { e.preventDefault(); closeSheet(); });
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
  $('#sheet-close').addEventListener('click', function () { closeSheet(); });
  window.addEventListener('popstate', function () {
    if (sheet.open && !(history.state && history.state.e2bSheet)) finishClose();
  });

  /** Small reusable text-input sheet (names for templates/profiles). */
  function promptSheet(title, label, initial, onOk, maxLen) {
    const input = h('input', { class: 'search', type: 'text', value: initial || '', maxlength: String(maxLen || 40), 'aria-label': label, autocomplete: 'off' });
    const submit = function () {
      const v = C.cleanText(input.value, maxLen || 40);
      if (!v) { input.focus(); return; }
      closeSheet(function () { onOk(v); });
    };
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    openSheet(title, h('div', { class: 'detail' }, h('label', { class: 'field' }, h('span', null, label), input),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', onclick: submit }, t('save')),
        h('button', { class: 'btn ghost', type: 'button', onclick: function () { closeSheet(); } }, t('cancel')))));
    setTimeout(function () { input.focus(); }, 50);
  }

  // ---------------- Food detail ----------------
  function openFood(id) {
    const f = C.FOOD_BY_ID.get(id);
    if (!f) return;
    const k = curKey();
    const favBtn = h('button', { type: 'button' });
    const paintFav = function () {
      favBtn.textContent = isFav(id) ? '♥ ' + t('favRemove') : '♡ ' + t('favAdd');
      favBtn.className = 'btn ' + (isFav(id) ? 'primary' : '');
    };
    paintFav();
    favBtn.addEventListener('click', function () { toggleIn(P().favorites, id); save(); paintFav(); render(); });
    const ills = C.illnessesForFood(f).slice(0, 8);
    const day = dayOf(k);
    openSheet(f.name, h('div', { class: 'detail' },
      h('p', { class: 'muted' }, D.CATEGORIES[f.cat].icon + ' ' + D.CATEGORIES[f.cat].name, ' ', grandSlam(f)),
      h('h3', null, t('systemsSupported')),
      h('div', { class: 'chips' }, f.sys.map(function (s) { return sysChip(s); })),
      f.note ? h('p', { class: 'note' }, f.note) : null,
      f.cautions.length ? h('div', { class: 'caution', role: 'note' }, h('strong', null, '⚠︎ ' + t('caution')),
        f.cautions.map(function (c) { return h('p', null, D.CAUTIONS[c]); })) : null,
      h('h3', null, t('guardsAgainst')),
      h('ul', { class: 'link-list' }, ills.map(function (x) {
        return h('li', null, h('button', { class: 'linkish', type: 'button', onclick: function () { openIllness(x.ill.id); } }, x.ill.icon + ' ' + x.ill.name),
          x.key ? h('span', { class: 'muted small' }, ' — ' + x.key) : null);
      })),
      h('h3', null, t('addTo', { day: prettyDate(k) })),
      h('div', { class: 'occ-buttons' }, D.OCCASIONS.map(function (o) {
        const has = !!(day && day[o.id].indexOf(id) !== -1);
        return h('button', {
          class: 'btn small' + (has ? ' done' : ''), type: 'button', disabled: has,
          onclick: function (e) {
            if (addFood(k, o.id, id)) { e.currentTarget.disabled = true; e.currentTarget.classList.add('done'); toast(f.name + ' → ' + o.name); render(); }
          }
        }, o.icon + ' ' + o.name);
      })),
      h('div', { class: 'actions' }, favBtn)));
  }

  // ---------------- Illness / system detail ----------------
  function openIllness(id) {
    const ill = C.ILL_BY_ID.get(id);
    if (!ill) return;
    const pr = P();
    const focusBtn = h('button', { type: 'button' });
    const paint = function () {
      const fam = pr.family.indexOf(id) !== -1, on = fam || pr.focus.indexOf(id) !== -1;
      focusBtn.className = 'btn ' + (on ? 'primary' : '');
      focusBtn.textContent = fam ? '🧬 ' + t('inFamily') : on ? '🎯 ' + t('inFocus') : '🎯 ' + t('addFocus');
      focusBtn.disabled = fam;
    };
    paint();
    focusBtn.addEventListener('click', function () { toggleIn(pr.focus, id); save(); paint(); render(); });
    openSheet(ill.icon + ' ' + ill.name, h('div', { class: 'detail' },
      h('p', null, ill.summary),
      h('h3', null, t('systemsInvolved')),
      h('div', { class: 'chips' }, ill.systems.map(function (s) {
        return h('button', { class: 'chip-btn', type: 'button', onclick: function () { openSystem(s); } }, sysChip(s));
      })),
      h('h3', null, t('keyFoods')),
      h('div', { class: 'list' }, ill.keyFoods.map(function (kf) {
        const f = C.FOOD_BY_ID.get(kf[0]);
        return f ? h('div', { class: 'key-food' }, foodRow(f), h('p', { class: 'muted small' }, kf[1])) : null;
      })),
      h('h3', null, t('moreFoods')),
      h('div', { class: 'list' }, C.foodsForIllness(ill, 15).map(function (f) { return foodRow(f); })),
      h('h3', null, t('beyondPlate')),
      h('ul', { class: 'bullets' }, ill.habits.map(function (x) { return h('li', null, x); })),
      h('div', { class: 'actions' }, focusBtn),
      h('p', { class: 'disclaimer small' }, t('illDisclaimer'))));
  }
  function openSystem(s) {
    const sys = D.SYSTEMS[s];
    const foods = D.FOODS.filter(function (f) { return f.sys.indexOf(s) !== -1; });
    const ills = D.ILLNESSES.filter(function (i) { return i.systems.indexOf(s) !== -1; });
    openSheet(sys.icon + ' ' + sys.name, h('div', { class: 'detail' },
      h('p', null, sys.desc),
      sys.tooMuch.length ? [h('h3', null, t('tooHot')), h('ul', { class: 'bullets' }, sys.tooMuch.map(function (x) { return h('li', null, x); }))] : null,
      h('h3', null, t('tooWeak')),
      h('ul', { class: 'bullets' }, sys.tooLittle.map(function (x) { return h('li', null, x); })),
      h('p', { class: 'note' }, sys.foodRole),
      h('h3', null, t('linkedIllnesses')),
      h('div', { class: 'chips' }, ills.map(function (i) {
        return h('button', { class: 'chip ill', type: 'button', onclick: function () { openIllness(i.id); } }, i.icon + ' ' + i.name);
      })),
      h('div', { class: 'actions' }, h('button', {
        class: 'btn primary', type: 'button',
        onclick: function () { ui.sysFilter = new Set([s]); ui.q = ''; ui.cat = ''; ui.favOnly = false; closeSheet(function () { go('foods'); }); }
      }, t('browseSystemFoods', { n: foods.length, name: sys.name })))));
  }

  // ---------------- Search ----------------
  let HAY = null;
  function filterFoods(q, sysF, cat, favOnly) {
    if (!HAY) HAY = new Map(D.FOODS.map(function (f) { return [f.id, C.norm(f.name + ' ' + f.nameEn + ' ' + f.aliases.join(' ') + ' ' + D.CATEGORIES[f.cat].name)]; }));
    const needle = C.norm(q);
    const fav = favOnly ? favSet() : null;
    return D.FOODS.filter(function (f) {
      if (needle && HAY.get(f.id).indexOf(needle) === -1) return false;
      if (cat && f.cat !== cat) return false;
      if (fav && !fav.has(f.id)) return false;
      for (const s of sysF) if (f.sys.indexOf(s) === -1) return false;
      return true;
    });
  }

  // ---------------- Fast picker ----------------
  /**
   * [v1.2.0] One generic picker for meals and templates. Rows are created ONCE
   * per open (Map id -> buttons) and re-ordered by moving existing nodes; a tap
   * only flips that food's selected state (no list rebuild). Sections:
   * templates (meal mode), recent foods (top 10), then all foods.
   * cfg: { title, isSelected(id), toggle(id), extraTop:Node[], showRecent, onClose }
   */
  function openPicker(cfg) {
    let q = '';
    const sysF = new Set();
    const rowsById = new Map();       // id -> [buttons] (a food can appear in Recent and All)
    const makeRow = function (f) {
      const btn = foodRow(f, {
        selectable: true, selected: cfg.isSelected(f.id),
        onPick: function (food) {
          cfg.toggle(food.id);
          const on = cfg.isSelected(food.id);
          (rowsById.get(food.id) || []).forEach(function (b) { setRowSelected(b, on); });
          paintMissing();
        }
      });
      if (!rowsById.has(f.id)) rowsById.set(f.id, []);
      rowsById.get(f.id).push(btn);
      return btn;
    };
    const allRows = new Map(D.FOODS.map(function (f) { return [f.id, makeRow(f)]; }));
    const recentIds = cfg.showRecent ? C.recentFoods(P().log, C.todayKey(), 10) : [];
    const recentBox = h('div', { class: 'list' }, recentIds.map(function (id) { return makeRow(C.FOOD_BY_ID.get(id)); }));
    const recentSec = recentIds.length ? h('section', { class: 'pick-sec' }, h('h3', null, '🕘 ' + t('recent')), recentBox) : null;
    const list = h('div', { class: 'list', role: 'list' });
    const empty = h('p', { class: 'empty', hidden: true }, t('noMatch'));
    const missingNote = h('p', { class: 'muted small' });
    const paintMissing = function () {
      if (!cfg.dayKey) { missingNote.textContent = t('pickerTip'); return; }
      const miss = C.missingSystems(dayOf(cfg.dayKey));
      missingNote.textContent = miss.length ? t('stillMissing') + ': ' + miss.map(function (s) { return D.SYSTEMS[s].short; }).join(', ') : '✓ ' + t('allSystemsCovered');
    };
    const resort = function () {
      const day = cfg.dayKey ? dayOf(cfg.dayKey) : null;
      const missing = new Set(C.missingSystems(day));
      const fav = favSet();
      const items = filterFoods(q, sysF, '', false);
      const gain = new Map(items.map(function (f) { return [f.id, f.sys.reduce(function (n, s) { return n + (missing.has(s) ? 1 : 0); }, 0)]; }));
      items.sort(function (a, b) {
        const fa = fav.has(a.id) ? 1 : 0, fb = fav.has(b.id) ? 1 : 0;
        return fb - fa || gain.get(b.id) - gain.get(a.id) || b.sys.length - a.sys.length || a.name.localeCompare(b.name);
      });
      const frag = document.createDocumentFragment();
      items.forEach(function (f) { frag.append(allRows.get(f.id)); }); // moves existing nodes; no re-creation
      list.replaceChildren(frag);
      empty.hidden = items.length > 0;
      const filtering = !!(q || sysF.size);
      if (recentSec) recentSec.hidden = filtering;
      (cfg.extraTop || []).forEach(function (n) { n.hidden = filtering; });
    };
    const input = h('input', { type: 'search', class: 'search', placeholder: t('searchFoods'), 'aria-label': t('searchFoods'), autocomplete: 'off', enterkeyhint: 'search' });
    let raf = 0;
    input.addEventListener('input', function () { q = input.value; cancelAnimationFrame(raf); raf = requestAnimationFrame(resort); });
    const chips = h('div', { class: 'chips filter' });
    const paintChips = function () {
      chips.replaceChildren.apply(chips, D.SYSTEM_ORDER.map(function (s) {
        return h('button', { class: 'chip-btn', type: 'button', 'aria-pressed': String(sysF.has(s)),
          onclick: function () { if (sysF.has(s)) sysF.delete(s); else sysF.add(s); paintChips(); resort(); } },
          sysChip(s, { short: true, off: !sysF.has(s) }));
      }));
    };
    paintChips(); resort(); paintMissing();
    openSheet(cfg.title, h('div', null,
      h('div', { class: 'sticky-tools' }, input, chips, missingNote),
      cfg.extraTop || null, recentSec,
      h('section', { class: 'pick-sec' }, recentSec || (cfg.extraTop && cfg.extraTop.length) ? h('h3', null, t('allFoods')) : null, list, empty),
      h('div', { class: 'actions sticky-bottom' }, h('button', { class: 'btn primary block', type: 'button', onclick: function () { closeSheet(); } }, t('done')))
    ), cfg.onClose);
  }
  function openMealPicker(k, occ) {
    const tpl = S.shared.templates;
    const tplSec = tpl.length ? h('section', { class: 'pick-sec' }, h('h3', null, '⭐ ' + t('templates')),
      h('div', { class: 'chips' }, tpl.map(function (tp) {
        return h('button', { class: 'chip tpl', type: 'button', onclick: function () {
          let n = 0; tp.foods.forEach(function (id) { if (addFood(k, occ, id, true)) n++; });
          toast(t('templateLogged', { name: tp.name, n: n }));
          closeSheet(render);
        } }, '⭐ ' + tp.name);
      }))) : null;
    openPicker({
      title: occName(occ) + ' · ' + prettyDate(k), dayKey: k, showRecent: true,
      extraTop: tplSec ? [tplSec] : [],
      isSelected: function (id) { const d = dayOf(k); return !!(d && d[occ].indexOf(id) !== -1); },
      toggle: function (id) { const d = dayOf(k); if (d && d[occ].indexOf(id) !== -1) removeFood(k, occ, id); else addFood(k, occ, id); },
      onClose: render
    });
  }

  // ---------------- Templates ----------------
  function saveTemplate(name, foods) {
    if (S.shared.templates.length >= C.MAX_TEMPLATES) { toast(t('templatesFull')); return; }
    S.shared.templates.push({ id: rid('t'), name: name, foods: foods.slice(0, C.MAX_TEMPLATE_FOODS) });
    save(); toast(t('templateSaved', { name: name })); render();
  }
  function newTemplateFlow(initialFoods) {
    const sel = new Set(initialFoods || []);
    openPicker({
      title: t('newTemplate'), showRecent: true,
      isSelected: function (id) { return sel.has(id); },
      toggle: function (id) {
        if (sel.has(id)) sel.delete(id);
        else if (sel.size >= C.MAX_TEMPLATE_FOODS) toast(t('templateMax', { n: C.MAX_TEMPLATE_FOODS }));
        else sel.add(id);
      },
      onClose: function () {
        if (!sel.size) return;
        setTimeout(function () { promptSheet(t('nameTemplate'), t('templateName'), '', function (name) { saveTemplate(name, Array.from(sel)); }); }, 0);
      }
    });
  }

  // ---------------- [v1.3.0] Fasting ----------------
  let fastTicker = 0;
  function dur(min) {
    const hh = Math.floor(min / 60), mm = min % 60;
    return hh ? t('durHM', { h: hh, m: mm }) : t('durM', { m: mm });
  }
  function fastLine(fast, st) {
    if (!st) return t('fastPreview', { start: fast.start, end: fast.end, fast: fmtHours(fast.fastHours) });
    if (st.state === 'before') return '⏳ ' + t('fastBefore', { time: fast.start, left: dur(st.minutes) });
    if (st.state === 'open') return '🍽️ ' + t('fastOpen', { time: fast.end, left: dur(st.minutes) });
    return '🌙 ' + t('fastAfter', { time: fast.end });
  }
  function fmtHours(x) { return (Math.round(x * 4) / 4).toLocaleString(fmtLocale()); }
  /** Today's window card. The status line re-computes every 30 s while it stays on screen. */
  function fastingStatusCard(fast, st, k) {
    // [v1.3.1] role=timer is not a live region, so a screen reader isn't interrupted every 30 s.
    const line = h('p', { class: 'fast-line', role: 'timer' }, fastLine(fast, st));
    clearInterval(fastTicker);
    if (st) fastTicker = setInterval(function () {
      if (!line.isConnected) { clearInterval(fastTicker); return; }
      const now = C.fastStatus(P().fast);
      if (!now) { clearInterval(fastTicker); return; }
      line.textContent = fastLine(now.sched, now); // [v1.3.1] today's schedule, so it stays right across midnight
    }, 30000);
    return h('section', { class: 'card fasting state-' + (st ? st.state : 'plan') },
      h('div', { class: 'score-head' }, h('h3', null, '⏳ ' + t('fastDayTitle')),
        h('span', { class: 'badge' }, fast.start + '–' + fast.end)),
      line,
      fast.ramp ? h('p', { class: 'small fasting-ramp' }, '📈 ' + rampText(fast)) : null, // [v1.5.0]
      h('p', { class: 'muted small' }, t('fastPreview', { start: fast.start, end: fast.end, fast: fmtHours(fast.fastHours) }) + ' · ' +
        t('fastSkips', { list: fast.skipped.map(occName).join(', ') })),
      windowStreakBlock(k));
  }
  // [v1.4.0] Window streak (consecutive fasting days kept) + a one-tap "ate outside my window" mark.
  function windowStreakBlock(k) {
    const pr = P(), cur = C.fastStatus(pr.fast);
    const a = C.fastAdherence(pr.fast, pr.log, C.todayKey(), !cur || cur.state !== 'after');
    const day = dayOf(k);
    const hasFood = !!day && C.scoreDay(day).foods > 0;
    return h('div', { class: 'window-streak' },
      h('p', { class: 'small' }, '🔥 ' + t('windowStreak', { n: a.streak }) + (a.scheduled7 ? ' · ' + t('windowKeptWeek', { k: a.kept7, s: a.scheduled7 }) : '')),
      hasFood ? h('button', { class: 'btn small' + (day.out ? ' danger' : ''), type: 'button', 'aria-pressed': String(!!day.out), onclick: function () {
        if (day.out) delete day.out; else day.out = 1;
        save(); render();
      } }, day.out ? t('windowMarkKept') : t('windowMarkOut')) : null,
      h('p', { class: 'muted small' }, t('windowKeptNote')));
  }
  // [v1.4.0] Water & unsweetened tea counters for the viewed day.
  function setFluid(k, field, delta) {
    const day = dayOf(k, true);
    const v = Math.max(0, Math.min(C.MAX_FLUID, (day[field] || 0) + delta));
    if (v) day[field] = v; else delete day[field];
    if (!C.hasFood(day) && !(day.water > 0 || day.tea > 0)) delete P().log[k];
    save();
    // [v1.4.1] Redraw only the water & tea card (a full Today render re-walks the streaks). Other cards that
    // show fluid averages (Sunday summary) are rare, so fall back to a full render when one is on screen.
    const old = document.querySelector('.fluids');
    if (!old || document.querySelector('.card.summary') || ui.tab !== 'today' || k !== curKey()) { render(); return; }
    const had = document.activeElement && document.activeElement.getAttribute('aria-label');
    const fresh = fluidCard(k, !!C.fastingFor(P().fast, k));
    old.replaceWith(fresh);
    if (had) { const b = fresh.querySelector('button[aria-label="' + had.replace(/"/g, '\\"') + '"]'); if (b && !b.disabled) b.focus(); }
  }
  function fluidRow(k, field, label, value, goal) {
    return h('div', { class: 'fluid-row' },
      h('span', { class: 'fluid-label' }, label, goal ? h('small', { class: 'muted' }, ' ' + value + '/' + goal) : h('small', { class: 'muted' }, ' ' + value)),
      h('div', { class: 'stepper' },
        h('button', { class: 'btn small', type: 'button', disabled: value <= 0, 'aria-label': t('fluidRemove', { what: label }), onclick: function () { setFluid(k, field, -1); } }, '−'),
        h('strong', { 'aria-live': 'polite' }, String(value)),
        h('button', { class: 'btn small primary', type: 'button', disabled: value >= C.MAX_FLUID, 'aria-label': t('fluidAdd', { what: label }), onclick: function () { setFluid(k, field, 1); } }, '+')));
  }
  function fluidCard(k, fasting) {
    const d = dayOf(k) || {};
    const water = d.water || 0, tea = d.tea || 0;
    return h('section', { class: 'card fluids' },
      h('h3', null, '💧 ' + t('fluidsTitle')),
      bar(water, C.WATER_GOAL, 'var(--R, #4a90d9)', t('waterLabel')),
      fluidRow(k, 'water', t('waterLabel'), water, C.WATER_GOAL),
      fluidRow(k, 'tea', t('teaLabel'), tea, 0),
      fasting ? h('p', { class: 'muted small' }, t('fluidFastNote')) : null);
  }
  // [v1.4.0] Weekly summary (7 days ending today). Shown on Today on Sundays and always under More.
  function weeklySummaryCard() {
    const pr = P(), tk = C.todayKey(), cur = C.fastStatus(pr.fast);
    const s = C.weeklySummary(pr.log, pr.fast, pr.favorites, tk, !cur || cur.state !== 'after');
    const head = h('div', { class: 'score-head' }, h('h2', null, '📊 ' + t('weeklySummary')),
      h('span', { class: 'badge' }, prettyDate(s.from) + ' – ' + prettyDate(s.to)));
    if (!s.logged && !s.fluids.days) return h('section', { class: 'card summary' }, head, h('p', { class: 'muted small' }, t('wsEmpty')));
    const rows = [
      h('p', null, '✅ ' + t('wsComplete', { n: s.complete })),
      h('p', null, '🛡️ ' + t('wsAvgSys', { n: s.avgSystems.toFixed(1) })),
      h('p', null, '🌈 ' + t('varietyLine', { plants: s.variety.plants, foods: s.variety.foods, target: s.variety.target })),
      bar(s.variety.plants, s.variety.target, 'var(--M)', t('weeklyVariety'))
    ];
    if (s.fast.scheduled7) rows.push(h('p', null, '⏳ ' + t('wsFast', { k: s.fast.kept7, s: s.fast.scheduled7 }) + ' · 🔥 ' + t('windowStreak', { n: s.fast.streak })));
    if (s.fluids.days) rows.push(h('p', null, '💧 ' + t('wsFluids', { w: s.fluids.avgWater.toFixed(1), t: s.fluids.avgTea.toFixed(1) })));
    if (!s.weakest && s.logged) rows.push(h('p', null, '🎉 ' + t('wsAllCovered')));
    if (s.weakest) {
      rows.push(h('p', null, '🎯 ' + t('wsWeakest', { name: D.SYSTEMS[s.weakest].name, n: s.perSystem[s.weakest] })));
      if (s.suggest.length) rows.push(h('p', { class: 'muted small' }, t('wsTry') + ' ' + s.suggest.map(foodName).join(', ')),
        h('button', { class: 'btn small', type: 'button', onclick: function () {
          const g = S.shared.grocery, have = new Set(g.extra.map(function (x) { return x.text.toLowerCase(); }));
          let n = 0;
          s.suggest.forEach(function (id) {
            const nm = foodName(id);
            if (g.extra.length < 100 && !have.has(nm.toLowerCase())) { g.extra.push({ id: rid('x'), text: nm, done: false }); n++; }
          });
          save(); toast(t('wsAdded', { n: n }));
        } }, '🛒 ' + t('wsAddGrocery')));
    }
    return h('section', { class: 'card summary' }, head, rows);
  }
  function weekdayName(d) {
    // 2023-01-01 was a Sunday; d is a JS getDay() index.
    return new Date(2023, 0, 1 + d).toLocaleDateString(fmtLocale(), { weekday: 'short' });
  }
  function fastModeName(m) { return m === 'breakfast' ? t('fastBreakfast') : m === 'lunch' ? t('fastLunch') : t('fastOff'); }
  // [v1.5.0] Ramp-up: widen the first weeks' window and tighten it step by step to the target window.
  function rampText(fd) {
    const r = fd && fd.ramp;
    return r ? t('rampWeek', { w: r.week, weeks: r.weeks, hours: fmtHours(fd.hours), target: r.target }) : '';
  }
  function rampControls(f, commit) {
    const r = f.ramp, on = !!r.start;
    const roomy = f.hours < C.FAST_HOURS_MAX; // a 12 h target leaves nothing to ease into
    const fromOpts = [];
    for (let n = f.hours + 1; n <= C.FAST_HOURS_MAX; n++) fromOpts.push(h('option', { value: String(n), selected: Math.min(Math.max(r.from, f.hours + 1), C.FAST_HOURS_MAX) === n }, t('fastHoursN', { n: n })));
    const weekOpts = [];
    for (let n = C.RAMP_WEEKS_MIN; n <= C.RAMP_WEEKS_MAX; n++) weekOpts.push(h('option', { value: String(n), selected: r.weeks === n }, t('rampWeeksN', { n: n })));
    const fd = on ? C.fastingFor(f, C.todayKey()) || C.fastingFor(Object.assign({}, f, { days: [0, 1, 2, 3, 4, 5, 6] }), C.todayKey()) : null;
    return h('div', { class: 'field ramp' },
      h('label', { class: 'check-row' },
        h('input', { type: 'checkbox', id: 'ramp-on', checked: on, disabled: !roomy, onchange: function (e) {
          if (e.target.checked) { r.start = C.todayKey(); r.from = Math.min(Math.max(r.from, f.hours + 1), C.FAST_HOURS_MAX); } else r.start = null;
          commit();
        } }), ' ', t('rampEase')),
      !roomy ? h('p', { class: 'muted small' }, t('rampNone')) : null,
      on && roomy ? [
        h('div', { class: 'time-grid' },
          h('label', { class: 'field' }, h('span', null, t('rampFrom')),
            h('select', { class: 'select', id: 'ramp-from', onchange: function (e) { r.from = Number(e.target.value); commit(); } }, fromOpts)),
          h('label', { class: 'field' }, h('span', null, t('rampLength')),
            h('select', { class: 'select', id: 'ramp-weeks', onchange: function (e) { r.weeks = Number(e.target.value); commit(); } }, weekOpts))),
        h('p', { class: 'small fasting-ramp' }, fd && fd.ramp ? '📈 ' + rampText(fd) : '✅ ' + t('rampDone', { target: f.hours })),
        h('p', { class: 'muted small' }, t('rampCalNote'))
      ] : null);
  }
  function fastingCard() {
    const pr = P(), f = pr.fast;
    const commit = function () {
      pr.fast = C.sanitizeFast(f);
      const tk = C.todayKey();
      syncNeed(tk, dayOf(tk)); // today follows the new rule; earlier days keep theirs
      ui.pendingPlan = null;
      save(); scheduleReminders(); render();
    };
    const on = f.mode !== 'off';
    const spec = on ? C.FAST_SPEC[f.mode] : null;
    const opts = [];
    if (spec) for (let m = spec.min; m <= spec.max; m += 30) {
      const v = (m < 600 ? '0' : '') + Math.floor(m / 60) + ':' + (m % 60 ? '30' : '00');
      opts.push(h('option', { value: v, selected: v === f.start }, v));
    }
    const startOpts = function (sel, defLabel) { // [v1.7.0] start-time options; '' = use the default window
      const o = [h('option', { value: '', selected: !sel }, defLabel)];
      for (let m = spec.min; m <= spec.max; m += 30) {
        const v = (m < 600 ? '0' : '') + Math.floor(m / 60) + ':' + (m % 60 ? '30' : '00');
        o.push(h('option', { value: v, selected: v === sel }, v));
      }
      return o;
    };
    // An imported/out-of-grid start is clamped by fastingFor; show what will actually be used.
    if (spec && !opts.some(function (o) { return o.selected; })) {
      const eff = C.fastingFor(Object.assign({}, f, { days: [0, 1, 2, 3, 4, 5, 6] }), C.todayKey()).start;
      opts.forEach(function (o) { o.selected = o.value === eff; });
    }
    const today = C.todayKey();
    // Preview the next fasting day (today if it is one).
    let prev = null;
    if (on) for (let i = 0; i < 7 && !prev; i++) prev = C.fastingFor(f, C.addDays(today, i));
    return h('section', { class: 'card', id: 'fasting-card' },
      h('h2', null, '⏳ ' + t('fasting')),
      h('p', { class: 'muted small' }, t('fastingIntro')),
      h('label', { class: 'field' }, h('span', null, t('fastMode')),
        h('select', { class: 'select', id: 'fast-mode', onchange: function (e) {
          f.mode = e.target.value; f.over = {}; // [v1.7.0] custom days belong to the old mode's time range
          if (f.mode !== 'off') { f.start = C.FAST_SPEC[f.mode].def; if (!f.days.length) f.days = [0, 1, 2, 3, 4, 5, 6]; }
          commit();
        } }, C.FAST_MODES.map(function (m) { return h('option', { value: m, selected: f.mode === m }, fastModeName(m)); }))),
      on ? [
        h('div', { class: 'time-grid' },
          h('label', { class: 'field' }, h('span', null, t('fastFirstMeal')),
            h('select', { class: 'select', id: 'fast-start', onchange: function (e) { f.start = e.target.value; commit(); } }, opts)),
          h('label', { class: 'field' }, h('span', null, t('fastWindow')),
            h('select', { class: 'select', id: 'fast-hours', onchange: function (e) { f.hours = Number(e.target.value); commit(); } },
              [6, 7, 8, 9, 10, 11, 12].map(function (n) { return h('option', { value: String(n), selected: f.hours === n }, t('fastHoursN', { n: n })); })))),
        rampControls(f, commit),
        h('div', { class: 'field' }, h('span', null, t('fastDays')),
          h('div', { class: 'chips' }, [1, 2, 3, 4, 5, 6, 0].map(function (d) {
            const sel = f.days.indexOf(d) !== -1;
            return h('button', { class: 'btn small' + (sel ? ' primary' : ''), type: 'button', 'aria-pressed': String(sel), onclick: function () {
              if (sel && f.days.length === 1) { toast(t('fastNoDays')); return; }
              toggleIn(f.days, d); commit();
            } }, weekdayName(d));
          }))),
        // [v1.7.0] Different times on certain days: one row per fasting day; "Default" follows the settings above.
        h('details', { class: 'fast-custom', open: Object.keys(f.over || {}).length > 0 },
          h('summary', null, t('fastCustom')),
          h('p', { class: 'muted small' }, t('fastCustomHint')),
          [1, 2, 3, 4, 5, 6, 0].filter(function (d) { return f.days.indexOf(d) !== -1; }).map(function (d) {
            const o = (f.over && f.over[d]) || {};
            const set = function (k, v) {
              if (!f.over) f.over = {};
              const e = Object.assign({}, f.over[d]);
              if (v === '' || v === null) delete e[k]; else e[k] = v;
              if (e.start || e.hours) f.over[d] = e; else delete f.over[d];
              commit();
            };
            return h('div', { class: 'time-grid fast-day-row' },
              h('label', { class: 'field' }, h('span', null, weekdayName(d)),
                h('select', { class: 'select', id: 'ov-start-' + d, 'aria-label': weekdayName(d) + ' — ' + t('fastFirstMeal'),
                  onchange: function (e) { set('start', e.target.value); } }, startOpts(o.start, t('fastDefault')))),
              h('label', { class: 'field' }, h('span', { 'aria-hidden': 'true' }, '\u00a0'),
                h('select', { class: 'select', id: 'ov-hours-' + d, 'aria-label': weekdayName(d) + ' — ' + t('fastWindow'),
                  onchange: function (e) { set('hours', e.target.value === '' ? null : Number(e.target.value)); } },
                  [h('option', { value: '', selected: !o.hours }, t('fastDefault'))].concat([6, 7, 8, 9, 10, 11, 12].map(function (n) {
                    return h('option', { value: String(n), selected: o.hours === n }, t('fastHoursN', { n: n }));
                  })))));
          }),
          Object.keys(f.over || {}).some(function (d) { return f.over[d].hours; }) ? h('p', { class: 'muted small' }, t('rampCustomNote')) : null),
        Object.keys(f.over || {}).length ? h('p', { class: 'small fast-glance' }, '🗓 ' + [1, 2, 3, 4, 5, 6, 0].map(function (d) {
          const x = C.fastingFor(f, C.addDays('2026-01-04', d));
          return x ? weekdayName(d) + ' ' + x.start + '–' + x.end : null;
        }).filter(Boolean).join(' · ')) : null,
        calendarStale() ? h('div', { class: 'card nudge', role: 'status', id: 'cal-stale' },
          h('p', { class: 'small' }, '📆 ' + t('calStale')),
          h('button', { class: 'btn small primary', type: 'button', onclick: downloadCalendar }, t('calUpdate'))) : null,
        prev ? h('div', { class: 'fast-preview' },
          h('p', null, h('strong', null, t('fastPreview', { start: prev.start, end: prev.end, fast: fmtHours(prev.fastHours) }))),
          h('ul', { class: 'bullets small' }, prev.occasions.map(function (o) { return h('li', null, prev.times[o] + ' — ' + occName(o)); })),
          h('p', { class: 'muted small' }, t('fastSkips', { list: prev.skipped.map(occName).join(', ') }))) : null,
        h('p', { class: 'muted small' }, t('fastCalNote')),
        h('div', { class: 'chips' }, // [v1.8.0] share link, [v1.9.0] QR code
          h('button', { class: 'btn small', type: 'button', id: 'share-plan', onclick: shareSchedule }, '🔗 ' + t('sharePlan')),
          h('button', { class: 'btn small', type: 'button', id: 'show-qr', onclick: showScheduleQR }, '▦ ' + t('qrShow')))
      ] : null,
      h('p', { class: 'disclaimer small' }, '⚠︎ ' + t('fastCaution')));
  }

  // [v1.8.0] Share a schedule as a link. The link carries only the schedule (never the log, name or favourites);
  // opening one shows what it contains and changes nothing until you confirm.
  function planSummary(f) {
    return [1, 2, 3, 4, 5, 6, 0].map(function (d) {
      const x = C.fastingFor(f, C.addDays('2026-01-04', d));
      return x ? weekdayName(d) + ' ' + x.start + '–' + x.end : null;
    }).filter(Boolean).join(' · ');
  }
  function shareSchedule() {
    const f = P().fast, tok = C.encodePlan(f);
    if (!tok) return;
    shareText(t('sharePlanText', { summary: planSummary(f) }) + '\n' + location.href.split('#')[0] + '#plan=' + tok, t('sharePlan'));
  }
  // [v1.9.0] Show the share link as a QR code (drawn as one SVG path; no libraries, no innerHTML).
  function showScheduleQR() {
    const f = P().fast, tok = C.encodePlan(f);
    if (!tok || !window.E2B_QR) return;
    const link = location.href.split('#')[0] + '#plan=' + tok;
    const q = window.E2B_QR.encode(link);
    if (!q) { toast(t('qrTooLong')); return; }
    const NS = 'http://www.w3.org/2000/svg', quiet = 4, n = q.size + quiet * 2;
    const el = function (name, attrs) { const e = document.createElementNS(NS, name); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; };
    const svg = el('svg', { viewBox: '0 0 ' + n + ' ' + n, class: 'qr', role: 'img', 'aria-label': t('qrAlt'), 'shape-rendering': 'crispEdges' });
    let d = '';
    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.modules[y][x]) d += 'M' + (x + quiet) + ' ' + (y + quiet) + 'h1v1h-1z';
    svg.appendChild(el('rect', { width: String(n), height: String(n), fill: '#fff' })); // always dark-on-white, whatever the theme
    svg.appendChild(el('path', { d: d, fill: '#000' }));
    openSheet(t('qrTitle'), h('div', { class: 'qr-box' }, svg,
      h('p', { class: 'small fast-glance' }, '🗓 ' + planSummary(f)),
      h('p', { class: 'muted small' }, t('qrHint')),
      h('div', { class: 'chips' },
        h('button', { class: 'btn', type: 'button', onclick: shareSchedule }, '🔗 ' + t('sharePlan')),
        h('button', { class: 'btn primary', type: 'button', onclick: function () { closeSheet(); } }, t('done')))));
  }
  function openImport(fast) {
    const pr = P();
    const apply = function () {
      pr.fast = C.sanitizeFast(Object.assign({}, fast, { ramp: pr.fast.ramp })); // the ramp-up stays personal
      const tk = C.todayKey();
      syncNeed(tk, dayOf(tk));
      ui.pendingPlan = null;
      save(); scheduleReminders();
      closeSheet(function () { toast(t('importDone')); render(); });
    };
    openSheet(t('importTitle'), h('div', { class: 'import-plan' },
      h('p', { class: 'small' }, '⏳ ' + fastModeName(fast.mode) + ' · ' + t('fastHoursN', { n: fast.hours })),
      h('p', { class: 'small fast-glance' }, '🗓 ' + planSummary(fast)),
      h('p', { class: 'muted small' }, t('importFrom')),
      pr.fast.mode !== 'off' ? h('p', { class: 'small' }, t('importReplace', { name: pr.name })) : null,
      h('p', { class: 'disclaimer small' }, '⚠︎ ' + t('fastCaution')),
      h('div', { class: 'chips' },
        h('button', { class: 'btn primary', type: 'button', id: 'import-use', onclick: apply }, t('importUse')),
        h('button', { class: 'btn', type: 'button', onclick: function () { closeSheet(); } }, t('cancel')))));
  }
  // A #plan=… link: decode strictly, drop the token from the address bar, then ask before changing anything.
  function handleIncomingPlan(token) {
    const fast = C.decodePlan(token);
    try { history.replaceState(null, '', location.pathname + location.search + '#more'); } catch (e) { /* ignore */ }
    ui.tab = 'more'; render(); window.scrollTo(0, 0);
    if (fast) openImport(fast); else toast(t('importBad'));
  }

  // ---------------- Day planner card ----------------
  function makePlan(k) {
    const pr = P();
    const slots = C.planDay({ favorites: pr.favorites, focus: C.effectiveFocus(pr), existing: dayOf(k), occasions: C.activeOccasions(pr.fast, k) });
    const n = C.OCC_IDS.reduce(function (a, o) { return a + slots[o].length; }, 0);
    if (!n) { ui.pendingPlan = null; toast(t('dayAlreadyComplete')); render(); return; }
    ui.pendingPlan = { key: k, slots: slots };
    render();
  }

  // ---------------- Views: Today ----------------
  function viewToday() {
    const pr = P();
    const k = curKey(), tk = C.todayKey();
    const day = dayOf(k);
    const sc = C.scoreDay(day);
    const str = C.streak(pr.log, tk);
    const variety = C.weeklyVariety(pr.log, k);
    const fast = C.fastingFor(pr.fast, k);                       // [v1.3.0] null when not a fasting day
    const need = fast ? fast.occasions.length : 5;

    const nav = h('div', { class: 'date-nav' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('prevDay'), onclick: function () { ui.dateKey = C.addDays(k, -1); ui.pendingPlan = null; render(); } }, '‹'),
      h('button', { class: 'date-label', type: 'button', onclick: function () { ui.dateKey = null; ui.pendingPlan = null; render(); }, 'aria-label': t('jumpToday') }, prettyDate(k)),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('nextDay'), disabled: k >= tk, onclick: function () { const n = C.addDays(k, 1); ui.dateKey = n >= tk ? null : n; ui.pendingPlan = null; render(); } }, '›'));

    const score = h('section', { class: 'card score' + (sc.complete ? ' complete' : '') },
      h('div', { class: 'score-head' },
        h('h2', null, sc.complete ? '🎉 ' + t('complete555') : t('your555')),
        str ? h('span', { class: 'badge streak' }, '🔥 ' + t('streakDays', { n: str })) : null),
      // [v1.11.0] Ring + meters side by side: one glance shows how close the whole day is to 5x5x5.
      h('div', { class: 'score-body' },
        ring((Math.min(sc.foods, 5) + Math.min(sc.systemCount, 5) + Math.min(sc.occasions, need)) / (10 + need),
          sc.complete ? '✓' : Math.round(100 * (Math.min(sc.foods, 5) + Math.min(sc.systemCount, 5) + Math.min(sc.occasions, need)) / (10 + need)) + '%'),
        h('div', { class: 'score-meters' },
          meter(t('foods'), sc.foods, 5, 'm-foods'),
          meter(t('defenseSystems'), sc.systemCount, 5, 'm-sys'),
          meter(t('mealsSnacks'), sc.occasions, need, 'm-occ'))),
      h('div', { class: 'chips' }, D.SYSTEM_ORDER.map(function (s) {
        return h('button', { class: 'chip-btn', type: 'button', onclick: function () { openSystem(s); } }, sysChip(s, { short: true, off: !sc.systems.has(s) }));
      })));

    // [v1.2.0] Weekly variety score (rolling 7 days, plant foods toward 30).
    const varietyCard = h('section', { class: 'card variety' },
      h('div', { class: 'score-head' }, h('h3', null, '🌈 ' + t('weeklyVariety')),
        h('strong', null, variety.plants + '/' + variety.target)),
      bar(variety.plants, variety.target, 'var(--M)', t('weeklyVariety')),
      h('p', { class: 'muted small' }, t('varietyLine', { plants: variety.plants, foods: variety.foods, target: variety.target })));

    // [v1.2.0] "Missing today" nudge after the configured hour.
    let nudge = null;
    const hour = new Date().getHours();
    const fstat = k === tk ? C.fastStatus(pr.fast) : null;
    // [v1.3.0] Never nudge someone to eat while they are fasting; quick-adds go to an active meal.
    if (k === tk && hour >= S.settings.nudgeHour && !sc.complete && (!fstat || fstat.state === 'open')) {
      const miss = C.missingSystems(day);
      const picks = C.nudgeFoods(day, pr.favorites, 3);
      const occ = C.occasionForHour(hour, fast && fast.occasions);
      if (miss.length && picks.length) nudge = h('section', { class: 'card nudge', role: 'status' },
        h('h3', null, '⏰ ' + t('nudgeTitle')),
        h('div', { class: 'chips' }, miss.map(function (s) { return sysChip(s, { short: true }); })),
        h('p', { class: 'muted small' }, t('nudgeQuick', { occ: occName(occ) })),
        h('div', { class: 'quick-adds' }, picks.map(function (id) {
          const f = C.FOOD_BY_ID.get(id);
          return h('button', { class: 'quick-add', type: 'button', onclick: function () { addFood(k, occ, id); toast(f.name + ' → ' + occName(occ)); render(); } },
            h('span', null, '+ ' + f.name), sysDots(f.sys));
        })));
    }

    const fastCard = fast ? fastingStatusCard(fast, fstat, k) : null;

    let planCard = null;
    if (ui.pendingPlan && ui.pendingPlan.key === k) {
      const p = ui.pendingPlan.slots;
      const focus = C.effectiveFocus(pr);
      planCard = h('section', { class: 'card plan' },
        h('h2', null, '✨ ' + t('suggestedDay')),
        h('p', { class: 'muted small' }, (focus.length ? t('tunedFor') + ': ' + focus.map(function (i) { return C.ILL_BY_ID.get(i).name; }).join(', ') + '. ' : '') + t('favsPreferred')),
        D.OCCASIONS.filter(function (o) { return p[o.id].length; }).map(function (o) {
          return h('div', { class: 'plan-row' }, h('span', { class: 'plan-occ' }, o.icon + ' ' + o.name), h('span', null, p[o.id].map(foodName).join(', ')));
        }),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', type: 'button', onclick: function () {
            C.OCC_IDS.forEach(function (o) { p[o].forEach(function (id) { addFood(k, o, id, true); }); });
            ui.pendingPlan = null; toast(t('planAdded')); render();
          } }, t('addToDay')),
          h('button', { class: 'btn', type: 'button', onclick: function () { makePlan(k); } }, '🔀 ' + t('shuffle')),
          h('button', { class: 'btn ghost', type: 'button', onclick: function () { ui.pendingPlan = null; render(); } }, t('dismiss'))));
    }

    const meals = D.OCCASIONS.map(function (o) {
      const list = (day && day[o.id]) || [];
      // [v1.3.0] Skipped meals are greyed but still usable (a schedule is a plan, not a lock).
      const skipped = fast && fast.skipped.indexOf(o.id) !== -1;
      return h('section', { class: 'card meal' + (list.length ? ' has' : '') + (skipped ? ' skipped' : '') },
        h('div', { class: 'meal-head' },
          h('h3', null, o.icon + ' ' + o.name,
            fast && !skipped ? h('span', { class: 'meal-time' }, ' · ' + fast.times[o.id]) : null,
            skipped ? h('span', { class: 'badge skip' }, t('skippedFasting')) : null),
          h('div', { class: 'meal-actions' },
            list.length ? h('button', { class: 'btn small ghost', type: 'button', 'aria-label': t('saveAsTemplate') + ': ' + o.name,
              onclick: function () { promptSheet(t('nameTemplate'), t('templateName'), o.name, function (name) { saveTemplate(name, list); }); } }, '⭐') : null,
            h('button', { class: 'btn small primary', type: 'button', onclick: function () { openMealPicker(k, o.id); }, 'aria-label': t('addFoodTo', { occ: o.name }) }, '+ ' + t('add')))),
        list.length ? h('div', { class: 'meal-foods' }, list.map(function (id) {
          const f = C.FOOD_BY_ID.get(id);
          return h('span', { class: 'food-chip' },
            h('button', { class: 'food-chip-name', type: 'button', onclick: function () { openFood(id); } }, f.name),
            sysDots(f.sys),
            h('button', { class: 'food-chip-x', type: 'button', 'aria-label': t('remove') + ' ' + f.name, onclick: function () { removeFood(k, o.id, id); render(); } }, '×'));
        })) : h('p', { class: 'muted small' }, t('nothingLogged')));
    });

    // [v1.4.1] Backup reminder: only on today's view, once per snooze period.
    const backup = k === tk && C.backupDue(S, tk) ? h('section', { class: 'card nudge', role: 'status' },
      h('h3', null, '💾 ' + t('backupDueTitle')),
      h('p', { class: 'muted small' }, S.settings.backup.last ? t('backupDueBody', { date: prettyDate(S.settings.backup.last, true) }) : t('backupDueNever')),
      h('div', { class: 'actions' },
        h('button', { class: 'btn small primary', type: 'button', onclick: exportData }, '⬇︎ ' + t('exportBackup')),
        h('button', { class: 'btn small ghost', type: 'button', onclick: function () {
          S.settings.backup.snooze = C.addDays(tk, C.BACKUP_SNOOZE_DAYS); save(); render();
        } }, t('backupLater', { n: C.BACKUP_SNOOZE_DAYS })))) : null;
    const fluids = fluidCard(k, !!fast);
    const sunday = k === tk && new Date().getDay() === 0 ? weeklySummaryCard() : null; // [v1.4.0]
    return h('div', { class: 'view' }, nav, storageBanner(), recoveryCard(), backup, fastCard, sunday, score, nudge,
      planCard || (sc.complete ? null : h('button', { class: 'btn block plan-btn', type: 'button', onclick: function () { makePlan(k); } },
        '✨ ' + (sc.foods ? t('finishDay') : t('planDay')))),
      meals, fluids, varietyCard,
      h('p', { class: 'muted small center' }, t('goalLine')));
  }

  // ---------------- Views: Foods ----------------
  function viewFoods() {
    const list = h('div', { class: 'list', role: 'list' });
    const count = h('p', { class: 'muted small' });
    const paint = function () {
      const items = filterFoods(ui.q, ui.sysFilter, ui.cat, ui.favOnly);
      if (ui.sort === 'sys') items.sort(function (a, b) { return b.sys.length - a.sys.length || a.name.localeCompare(b.name); });
      else items.sort(function (a, b) { return a.name.localeCompare(b.name); });
      count.textContent = t('foodCount', { n: items.length, total: D.FOODS.length });
      list.replaceChildren.apply(list, items.length ? items.map(function (f) { return foodRow(f); }) : [h('p', { class: 'empty' }, t('noMatch'))]);
    };
    const input = h('input', { type: 'search', class: 'search', placeholder: t('searchN', { n: D.FOODS.length }), value: ui.q, 'aria-label': t('searchFoods'), autocomplete: 'off', enterkeyhint: 'search' });
    let raf = 0;
    input.addEventListener('input', function () { ui.q = input.value; cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); });
    const chips = h('div', { class: 'chips filter' }, D.SYSTEM_ORDER.map(function (s) {
      return h('button', { class: 'chip-btn', type: 'button', 'aria-pressed': String(ui.sysFilter.has(s)),
        onclick: function () { if (ui.sysFilter.has(s)) ui.sysFilter.delete(s); else ui.sysFilter.add(s); render(); } },
        sysChip(s, { short: true, off: !ui.sysFilter.has(s) }));
    }));
    const catSel = h('select', { class: 'select', 'aria-label': t('category'), onchange: function (e) { ui.cat = e.target.value; paint(); } },
      h('option', { value: '' }, t('allCategories')),
      Object.keys(D.CATEGORIES).map(function (c) { return h('option', { value: c, selected: ui.cat === c }, D.CATEGORIES[c].icon + ' ' + D.CATEGORIES[c].name); }));
    const sortSel = h('select', { class: 'select', 'aria-label': t('sort'), onchange: function (e) { ui.sort = e.target.value; paint(); } },
      h('option', { value: 'az', selected: ui.sort === 'az' }, t('sortAZ')),
      h('option', { value: 'sys', selected: ui.sort === 'sys' }, t('sortSystems')));
    const favT = h('button', { class: 'btn small' + (ui.favOnly ? ' primary' : ''), type: 'button', 'aria-pressed': String(ui.favOnly), onclick: function () { ui.favOnly = !ui.favOnly; render(); } }, '♥');
    paint();
    return h('div', { class: 'view' },
      h('div', { class: 'sticky-tools' }, input, chips, h('div', { class: 'toolbar' }, catSel, sortSel, favT), count),
      h('button', { class: 'btn block scan-btn', type: 'button', onclick: openScanner }, '📷 ' + t('scanTitle')),
      h('p', { class: 'muted small' }, t('foodsTip')),
      list);
  }

  // ---------------- Views: Plan (week, grocery, templates, recipes) ----------------
  function viewPlan() {
    const tabs = segmented([['week', '📅 ' + t('week')], ['grocery', '🛒 ' + t('grocery')], ['templates', '⭐ ' + t('templates')], ['recipes', '🍲 ' + t('recipes')]],
      ui.planTab, function (v) { ui.planTab = v; render(); }, t('plan'));
    const body = { week: planWeekView, grocery: groceryView, templates: templatesView, recipes: recipesView }[ui.planTab]();
    return h('div', { class: 'view' }, tabs, body);
  }
  function planWeekView() {
    const pr = P();
    const tk = C.todayKey();
    const w = pr.week;
    const stale = !w || C.addDays(w.start, 6) < tk;
    const makeWeek = function () {
      pr.week = C.planWeek({ favorites: pr.favorites, focus: C.effectiveFocus(pr), log: pr.log, start: tk, fast: pr.fast });
      S.shared.grocery.checked = [];
      save(); toast(t('weekPlanned')); render();
    };
    if (stale) return h('section', { class: 'card center' },
      h('h2', null, '📅 ' + t('planWeekTitle')),
      h('p', { class: 'muted' }, t('planWeekIntro')),
      h('button', { class: 'btn primary', type: 'button', onclick: makeWeek }, '✨ ' + t('planNext7')));
    const ids = C.weekFoodIds(w);
    const days = Object.keys(w.days).sort();
    // [v1.3.1] The plan was built under another fasting schedule: warn instead of showing meals that
    // now fall in skipped slots. (Compared per remaining day; nothing extra is stored.)
    const outdated = days.some(function (k) { return k >= tk && (w.days[k].need || 5) !== C.needFor(pr.fast, k); });
    return h('div', { class: 'stack' },
      outdated ? h('section', { class: 'card nudge', role: 'status' },
        h('p', null, '⏳ ' + t('weekOutdated')),
        h('button', { class: 'btn small primary', type: 'button', onclick: makeWeek }, '🔀 ' + t('replanWeek'))) : null,
      h('section', { class: 'card' },
        h('div', { class: 'score-head' }, h('h2', null, t('weekOf', { date: prettyDate(w.start) })), h('span', { class: 'badge' }, '🌈 ' + t('nFoods', { n: ids.size }))),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', onclick: makeWeek }, '🔀 ' + t('replanWeek')),
          h('button', { class: 'btn', type: 'button', onclick: function () { ui.planTab = 'grocery'; render(); } }, '🛒 ' + t('groceryList')),
          h('button', { class: 'btn ghost', type: 'button', onclick: function () { if (window.confirm(t('confirmClearWeek'))) { pr.week = null; save(); render(); } } }, t('clear')))),
      days.map(function (k) {
        const d = w.days[k];
        const sc = C.scoreDay(d);
        const past = k < tk;
        const logged = dayOf(k);
        const fd = C.fastingFor(pr.fast, k); // [v1.3.0]
        return h('section', { class: 'card day-plan' + (past ? ' past' : '') + (k === tk ? ' today' : '') },
          h('div', { class: 'score-head' }, h('h3', null, prettyDate(k),
            fd ? h('span', { class: 'badge fast-badge' }, '⏳ ' + fd.start + '–' + fd.end) : null), sysDots(Array.from(sc.systems), t('defenseSystems'))),
          D.OCCASIONS.filter(function (o) { return d[o.id].length; }).map(function (o) {
            return h('div', { class: 'plan-row' }, h('span', { class: 'plan-occ' }, o.icon + ' ' + o.name),
              h('span', null, d[o.id].map(function (id) {
                const done = logged && logged[o.id].indexOf(id) !== -1;
                return h('span', { class: done ? 'eaten' : '' }, (done ? '✓ ' : '') + foodName(id));
              }).reduce(function (acc, el, i) { if (i) acc.push(', '); acc.push(el); return acc; }, [])));
          }),
          h('div', { class: 'actions' },
            k <= tk ? h('button', { class: 'btn small primary', type: 'button', onclick: function () {
              let n = 0; C.OCC_IDS.forEach(function (o) { d[o].forEach(function (id) { if (addFood(k, o, id, true)) n++; }); });
              toast(t('loggedN', { n: n })); render();
            } }, t('logThisDay')) : null,
            h('button', { class: 'btn small', type: 'button', onclick: function () {
              // Re-plan one day, keeping anything already logged; penalise the rest of the week for variety.
              const others = new Set();
              days.forEach(function (x) { if (x !== k) C.OCC_IDS.forEach(function (o) { w.days[x][o].forEach(function (id) { others.add(id); }); }); });
              const occ = C.activeOccasions(pr.fast, k);
              const add = C.planDay({ favorites: pr.favorites, focus: C.effectiveFocus(pr), existing: logged || null, penalize: others, occasions: occ });
              const merged = C.emptyDay();
              if (occ.length < 5) merged.need = occ.length;
              C.OCC_IDS.forEach(function (o) { merged[o] = ((logged && logged[o]) || []).concat(add[o]); });
              w.days[k] = merged; save(); render();
            } }, '🔀 ' + t('shuffle'))));
      }));
  }
  function groceryIds() {
    const tk = C.todayKey();
    const ids = new Set();
    const profiles = S.shared.grocery.scope === 'all' ? S.order : [S.active];
    profiles.forEach(function (pid) {
      const w = S.profiles[pid].week;
      if (!w) return;
      Object.keys(w.days).forEach(function (k) {
        if (k < tk) return; // only what's still ahead
        C.OCC_IDS.forEach(function (o) { w.days[k][o].forEach(function (id) { ids.add(id); }); });
      });
    });
    return Array.from(ids);
  }
  function groceryText() {
    const checked = new Set(S.shared.grocery.checked);
    const lines = ['🛒 Eat2Beat — ' + t('groceryList')];
    C.groceryGroups(groceryIds()).forEach(function (g) {
      lines.push('', D.AISLES[g.aisle].icon + ' ' + D.AISLES[g.aisle].name);
      g.foods.forEach(function (f) { lines.push((checked.has(f.id) ? '☑ ' : '☐ ') + f.name); });
    });
    const extra = S.shared.grocery.extra;
    if (extra.length) { lines.push('', '➕ ' + t('extras')); extra.forEach(function (x) { lines.push((x.done ? '☑ ' : '☐ ') + x.text); }); }
    return lines.join('\n');
  }
  async function shareText(text, title) {
    try {
      if (navigator.share) { await navigator.share({ title: title, text: text }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast(t('copied')); }
    catch (e) { toast(t('copyFailed')); }
  }
  function groceryView() {
    const g = S.shared.grocery;
    const checked = new Set(g.checked);
    const groups = C.groceryGroups(groceryIds());
    const multi = S.order.length > 1;
    const extraIn = h('input', { class: 'search', type: 'text', maxlength: '60', placeholder: t('addItem'), 'aria-label': t('addItem') });
    const addExtra = function () {
      const v = C.cleanText(extraIn.value, 60);
      if (!v) return;
      if (g.extra.length >= C.MAX_EXTRA) { toast(t('listFull')); return; }
      g.extra.push({ id: rid('x'), text: v, done: false }); save(); render();
    };
    extraIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addExtra(); } });
    const check = function (label, on, onToggle) {
      return h('label', { class: 'check-row' + (on ? ' done' : '') },
        h('input', { type: 'checkbox', checked: on, onchange: onToggle }), h('span', null, label));
    };
    return h('div', { class: 'stack' },
      multi ? segmented([['me', '👤 ' + P().name], ['all', '🏠 ' + t('household')]], g.scope, function (v) { g.scope = v; save(); render(); }, t('groceryFor')) : null,
      groups.length ? groups.map(function (gr) {
        return h('section', { class: 'card' }, h('h3', null, D.AISLES[gr.aisle].icon + ' ' + D.AISLES[gr.aisle].name),
          gr.foods.map(function (f) { return check(f.name, checked.has(f.id), function () { toggleIn(g.checked, f.id); save(); render(); }); }));
      }) : h('section', { class: 'card center' }, h('p', { class: 'muted' }, t('groceryEmpty')),
        h('button', { class: 'btn primary', type: 'button', onclick: function () { ui.planTab = 'week'; render(); } }, '📅 ' + t('planWeekTitle'))),
      h('section', { class: 'card' }, h('h3', null, '➕ ' + t('extras')),
        g.extra.map(function (x) {
          return h('div', { class: 'extra-row' }, check(x.text, x.done, function () { x.done = !x.done; save(); render(); }),
            h('button', { class: 'food-chip-x', type: 'button', 'aria-label': t('remove') + ' ' + x.text, onclick: function () { g.extra = g.extra.filter(function (y) { return y.id !== x.id; }); save(); render(); } }, '×'));
        }),
        h('div', { class: 'toolbar' }, extraIn, h('button', { class: 'btn', type: 'button', onclick: addExtra }, t('add')))),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: function () { shareText(groceryText(), t('groceryList')); } }, '📤 ' + t('shareList')),
        h('button', { class: 'btn', type: 'button', onclick: function () { g.checked = []; g.extra = g.extra.filter(function (x) { return !x.done; }); save(); render(); } }, t('clearChecked'))));
  }
  function templatesView() {
    const k = curKey();
    const tpl = S.shared.templates;
    return h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, t('templatesIntro')),
      h('button', { class: 'btn block primary', type: 'button', onclick: function () { newTemplateFlow(); } }, '＋ ' + t('newTemplate')),
      tpl.length ? tpl.map(function (tp) {
        const sys = new Set(); tp.foods.forEach(function (id) { C.FOOD_BY_ID.get(id).sys.forEach(function (s) { sys.add(s); }); });
        return h('section', { class: 'card' },
          h('div', { class: 'score-head' }, h('h3', null, '⭐ ' + tp.name), sysDots(Array.from(sys))),
          h('p', { class: 'small' }, tp.foods.map(foodName).join(', ')),
          h('p', { class: 'muted small' }, t('logTo', { day: prettyDate(k) })),
          h('div', { class: 'occ-buttons' }, D.OCCASIONS.map(function (o) {
            return h('button', { class: 'btn small', type: 'button', onclick: function () {
              let n = 0; tp.foods.forEach(function (id) { if (addFood(k, o.id, id, true)) n++; });
              toast(t('templateLogged', { name: tp.name, n: n })); render();
            } }, o.icon + ' ' + o.name);
          })),
          h('div', { class: 'actions' },
            h('button', { class: 'btn small ghost', type: 'button', onclick: function () { promptSheet(t('rename'), t('templateName'), tp.name, function (v) { tp.name = v; save(); render(); }); } }, '✏️ ' + t('rename')),
            h('button', { class: 'btn small danger', type: 'button', onclick: function () {
              if (!window.confirm(t('confirmDeleteTemplate', { name: tp.name }))) return;
              S.shared.templates = tpl.filter(function (x) { return x.id !== tp.id; }); save(); render();
            } }, t('delete'))));
      }) : h('p', { class: 'empty' }, t('noTemplates')));
  }
  function recipesView() {
    const list = C.matchRecipes({ favorites: P().favorites, minSystems: 3, onlyFav: ui.recipeFav, occ: ui.recipeOcc });
    return h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, t('recipesIntro')),
      h('div', { class: 'toolbar' },
        h('select', { class: 'select', 'aria-label': t('meal'), onchange: function (e) { ui.recipeOcc = e.target.value; render(); } },
          h('option', { value: '' }, t('anyMeal')),
          D.OCCASIONS.map(function (o) { return h('option', { value: o.id, selected: ui.recipeOcc === o.id }, o.icon + ' ' + o.name); })),
        h('button', { class: 'btn small' + (ui.recipeFav ? ' primary' : ''), type: 'button', 'aria-pressed': String(ui.recipeFav), onclick: function () { ui.recipeFav = !ui.recipeFav; render(); } }, '♥ ' + t('withFavorites'))),
      list.length ? list.map(function (x) {
        const r = x.recipe;
        return h('button', { class: 'card recipe-card', type: 'button', onclick: function () { openRecipe(r.id); } },
          h('span', { class: 'row-title' }, r.name),
          h('span', { class: 'muted small' }, '⏱ ' + t('minutes', { n: r.minutes }) + ' · ' + t('nSystems', { n: x.systems.length }) + (x.favHits.length ? ' · ♥ ' + x.favHits.length : '')),
          sysDots(x.systems));
      }) : h('p', { class: 'empty' }, ui.recipeFav ? t('noRecipesFav') : t('noMatch')));
  }
  function openRecipe(id) {
    const r = C.RECIPE_BY_ID.get(id);
    if (!r) return;
    const k = curKey();
    openSheet('🍲 ' + r.name, h('div', { class: 'detail' },
      h('p', { class: 'muted' }, '⏱ ' + t('minutes', { n: r.minutes })),
      h('div', { class: 'chips' }, C.recipeSystems(r).map(function (s) { return sysChip(s); })),
      h('h3', null, t('ingredients')),
      h('div', { class: 'list' }, r.ingredients.map(function (fid) { return foodRow(C.FOOD_BY_ID.get(fid)); })),
      h('h3', null, t('steps')),
      h('ol', { class: 'bullets' }, r.steps.map(function (s) { return h('li', null, s); })),
      h('h3', null, t('logTo', { day: prettyDate(k) })),
      h('div', { class: 'occ-buttons' }, D.OCCASIONS.filter(function (o) { return !r.occ.length || r.occ.indexOf(o.id) !== -1; }).map(function (o) {
        return h('button', { class: 'btn small', type: 'button', onclick: function () {
          let n = 0; r.ingredients.forEach(function (fid) { if (addFood(k, o.id, fid, true)) n++; });
          toast(t('loggedN', { n: n })); render();
        } }, o.icon + ' ' + o.name);
      })),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: function () { closeSheet(function () { saveTemplate(r.name, r.ingredients); }); } }, '⭐ ' + t('saveAsTemplate'))),
      h('p', { class: 'disclaimer small' }, t('recipeNote'))));
  }

  // ---------------- Views: Prevent (risk profile, conditions, systems) ----------------
  function viewPrevent() {
    const pr = P();
    const tk = C.todayKey();
    const focus = new Set(C.effectiveFocus(pr));
    const fam = new Set(pr.family);
    const famChips = h('div', { class: 'chips' }, D.ILLNESSES.map(function (ill) {
      const on = fam.has(ill.id);
      return h('button', { class: 'chip ill' + (on ? ' on' : ''), type: 'button', 'aria-pressed': String(on),
        onclick: function () { toggleIn(pr.family, ill.id); save(); render(); } }, (on ? '✓ ' : '') + ill.icon + ' ' + ill.name);
    }));
    const summaries = pr.family.map(function (id) {
      const rs = C.riskSummary(C.ILL_BY_ID.get(id), pr.log, tk);
      return h('div', { class: 'risk-row' },
        h('button', { class: 'linkish', type: 'button', onclick: function () { openIllness(id); } }, rs.illness.icon + ' ' + rs.illness.name),
        h('p', { class: 'small' }, t('riskDays', { n: rs.daysCovered }) + ' · ' + t('riskKey', { n: rs.keyEaten.length, total: rs.keyTotal })),
        h('div', { class: 'mini-bars' }, rs.illness.systems.map(function (s) {
          return h('div', { class: 'mini-bar' }, h('span', { class: 'mini-label' }, D.SYSTEMS[s].short), bar(rs.perSystem[s], 7, D.SYSTEMS[s].color, D.SYSTEMS[s].name), h('span', { class: 'small' }, rs.perSystem[s] + '/7'));
        })),
        rs.keyEaten.length < rs.keyTotal ? h('p', { class: 'muted small' }, t('tryKey') + ': ' + rs.illness.keyFoods.filter(function (kf) { return rs.keyEaten.indexOf(kf[0]) === -1; }).slice(0, 3).map(function (kf) { return foodName(kf[0]); }).join(', ')) : null);
    });
    return h('div', { class: 'view' },
      h('section', { class: 'card' },
        h('h2', null, '🧬 ' + t('riskProfile')),
        h('p', { class: 'muted small' }, t('riskIntro')),
        famChips,
        summaries.length ? [h('h3', null, t('thisWeek')), summaries] : null),
      h('h2', { class: 'section-title' }, t('conditions')),
      h('div', { class: 'grid' }, D.ILLNESSES.map(function (ill) {
        const on = focus.has(ill.id);
        return h('button', { class: 'card ill-card' + (on ? ' focus' : ''), type: 'button', onclick: function () { openIllness(ill.id); } },
          h('span', { class: 'ill-icon', 'aria-hidden': 'true' }, ill.icon),
          h('span', { class: 'ill-name' }, ill.name, on ? h('span', { class: 'badge' }, fam.has(ill.id) ? '🧬' : '🎯') : null),
          sysDots(ill.systems));
      })),
      h('h2', { class: 'section-title' }, t('defenseSystems')),
      D.SYSTEM_ORDER.map(function (s) {
        const sys = D.SYSTEMS[s];
        const n = D.FOODS.filter(function (f) { return f.sys.indexOf(s) !== -1; }).length;
        return h('button', { class: 'card sys-card sys-' + s, type: 'button', onclick: function () { openSystem(s); } },
          h('span', { class: 'sys-title' }, sys.icon + ' ' + sys.name),
          h('span', { class: 'muted small' }, sys.short + ' · ' + t('nFoods', { n: n })),
          h('span', { class: 'sys-desc' }, sys.desc));
      }),
      h('section', { class: 'card' },
        h('h2', null, t('framework')),
        h('ol', { class: 'bullets' }, h('li', null, t('fw1')), h('li', null, t('fw2')), h('li', null, t('fw3'))),
        h('p', { class: 'muted small' }, t('fwNote')),
        h('p', { class: 'muted small' }, '⏳ ' + t('fwFast'))),
      h('p', { class: 'disclaimer small' }, t('illDisclaimer')));
  }

  // ---------------- Views: More ----------------
  function viewMore() {
    return h('div', { class: 'view' },
      storageBanner(), recoveryCard(), householdCard(), fastingCard(), weeklySummaryCard(), insightsCard(), reportCard(), remindersCard(), languageCard(),
      installCard(), dataCard(), aboutCard());
  }
  function householdCard() {
    return h('section', { class: 'card' },
      h('h2', null, '🏠 ' + t('household')),
      h('p', { class: 'muted small' }, t('householdIntro')),
      h('div', { class: 'list' }, S.order.map(function (pid) {
        const p = S.profiles[pid], on = pid === S.active;
        return h('div', { class: 'row profile-row' + (on ? ' selected' : '') },
          h('button', { class: 'row-main linkish', type: 'button', onclick: function () { switchProfile(pid); } },
            h('span', { class: 'row-title' }, (on ? '● ' : '○ ') + p.name),
            h('span', { class: 'row-sub' }, t('streakDays', { n: C.streak(p.log, C.todayKey()) }))),
          h('button', { class: 'btn small ghost', type: 'button', 'aria-label': t('rename') + ' ' + p.name, onclick: function () { promptSheet(t('rename'), t('profileName'), p.name, function (v) { p.name = v; save(); render(); }, 24); } }, '✏️'),
          S.order.length > 1 ? h('button', { class: 'btn small danger', type: 'button', 'aria-label': t('delete') + ' ' + p.name, onclick: function () {
            if (!window.confirm(t('confirmDeleteProfile', { name: p.name }))) return;
            delete S.profiles[pid]; S.order = S.order.filter(function (x) { return x !== pid; });
            if (S.active === pid) S.active = S.order[0];
            save(); render(); renderProfileBtn();
          } }, '🗑') : null);
      })),
      S.order.length < C.MAX_PROFILES ? h('button', { class: 'btn', type: 'button', onclick: function () {
        promptSheet(t('addPerson'), t('profileName'), '', function (v) {
          const id = rid('p'); S.profiles[id] = C.defaultProfile(v); S.order.push(id); S.active = id;
          save(); toast(t('switchedTo', { name: v })); render(); renderProfileBtn();
        }, 24);
      } }, '＋ ' + t('addPerson')) : null);
  }
  function switchProfile(pid) {
    if (!S.profiles[pid] || pid === S.active) return;
    S.active = pid; ui.pendingPlan = null; ui.dateKey = null; save();
    toast(t('switchedTo', { name: S.profiles[pid].name }));
    render(); renderProfileBtn();
    scheduleReminders(); // [v1.3.0] fasting schedules are per person
  }
  function openProfileSwitcher() {
    openSheet('👥 ' + t('household'), h('div', { class: 'list' },
      S.order.map(function (pid) {
        const p = S.profiles[pid];
        return h('button', { class: 'row' + (pid === S.active ? ' selected' : ''), type: 'button', onclick: function () { closeSheet(function () { switchProfile(pid); }); } },
          h('span', { class: 'row-icon' }, pid === S.active ? '●' : '○'), h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, p.name)));
      }),
      h('button', { class: 'btn', type: 'button', onclick: function () { closeSheet(function () { go('more'); }); } }, t('manageHousehold'))));
  }
  function renderProfileBtn() {
    const b = $('#profile-btn');
    const name = P().name;
    b.textContent = (Array.from(name)[0] || '?').toUpperCase();
    b.setAttribute('aria-label', t('profile') + ': ' + name);
    b.title = name;
    b.hidden = S.order.length < 2;
  }
  function insightsCard() {
    const pr = P();
    const now = new Date();
    if (!ui.month) ui.month = { y: now.getFullYear(), m: now.getMonth() };
    const y = ui.month.y, m = ui.month.m;
    const fcur = C.fastStatus(pr.fast); // [v1.6.0] fasting overlay: ✓ kept / ✕ missed, judged like the streak
    const cells = C.monthGrid(pr.log, y, m, pr.fast, C.todayKey(), !fcur || fcur.state !== 'after');
    const fk = cells.filter(function (c) { return c && c.fast === 'kept'; }).length, fs = cells.filter(function (c) { return c && (c.fast === 'kept' || c.fast === 'missed'); }).length;
    const first = C.keyOf(new Date(y, m, 1)), last = C.keyOf(new Date(y, m + 1, 0));
    const st = C.rangeStats(pr.log, first, last);
    const tk = C.todayKey();
    const monthLabel = new Date(y, m, 1).toLocaleDateString(fmtLocale(), { month: 'long', year: 'numeric' });
    const shift = function (d) { const dt = new Date(y, m + d, 1); ui.month = { y: dt.getFullYear(), m: dt.getMonth() }; render(); };
    const wd = []; for (let i = 0; i < 7; i++) wd.push(new Date(2024, 0, 1 + i).toLocaleDateString(fmtLocale(), { weekday: 'narrow' })); // 2024-01-01 is a Monday
    return h('section', { class: 'card' },
      h('h2', null, '📊 ' + t('insights')),
      h('div', { class: 'stats' },
        h('div', null, h('strong', null, String(C.streak(pr.log, tk))), h('span', null, t('currentStreak'))),
        h('div', null, h('strong', null, String(C.bestStreak(pr.log))), h('span', null, t('bestStreak'))),
        h('div', null, h('strong', null, String(st.complete)), h('span', null, t('completeDays')))),
      h('div', { class: 'date-nav' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('prevMonth'), onclick: function () { shift(-1); } }, '‹'),
        h('span', { class: 'date-label static' }, monthLabel),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('nextMonth'), disabled: y > now.getFullYear() || (y === now.getFullYear() && m >= now.getMonth()), onclick: function () { shift(1); } }, '›')),
      h('div', { class: 'heatmap', role: 'grid', 'aria-label': t('heatmap') + ' ' + monthLabel },
        wd.map(function (d) { return h('span', { class: 'hm-head', 'aria-hidden': 'true' }, d); }),
        cells.map(function (c) {
          if (!c) return h('span', { class: 'hm-cell blank' });
          return h('button', { class: 'hm-cell l' + c.systems + (c.complete ? ' full' : '') + (c.key === tk ? ' now' : '') + (c.fast === 'kept' ? ' fk' : c.fast === 'missed' ? ' fm' : ''), type: 'button',
            disabled: c.key > tk, 'aria-label': prettyDate(c.key, true) + ': ' + t('nSystems', { n: c.systems }) + (c.complete ? ', ' + t('dayCompleteLabel') : '') + (c.fast === 'kept' ? ', ' + t('fastKeptShort') : c.fast === 'missed' ? ', ' + t('fastMissedShort') : ''), // [v1.10.0] the gold ring isn't the only cue
            onclick: function () { ui.dateKey = c.key === tk ? null : c.key; go('today'); } }, String(c.day));
        })),
      h('div', { class: 'legend small muted' }, t('legendLess'), [0, 1, 2, 3, 4, 5].map(function (i) { return h('span', { class: 'hm-cell mini l' + i }); }), t('legendMore')),
      fs ? h('p', { class: 'small muted' }, '✓ ' + t('fastKeptShort') + ' · ✕ ' + t('fastMissedShort') + ' — ' + t('fastMonth', { k: fk, s: fs })) : null,
      h('h3', null, t('coverageMonth')),
      D.SYSTEM_ORDER.map(function (s) {
        return h('div', { class: 'mini-bar' }, h('span', { class: 'mini-label' }, D.SYSTEMS[s].short), bar(st.perSystem[s], st.logged || 1, D.SYSTEMS[s].color, D.SYSTEMS[s].name),
          h('span', { class: 'small' }, st.logged ? Math.round(st.perSystem[s] / st.logged * 100) + '%' : '—'));
      }));
  }

  // ---------------- Doctor report (print to PDF / download) ----------------
  function nextFastKey(fast) { const tk = C.todayKey(); for (let i = 0; i < 7; i++) { const k = C.addDays(tk, i); if (C.fastingFor(fast, k)) return k; } return tk; }
  function buildReport(days) {
    const pr = P();
    const to = C.todayKey(), from = C.addDays(to, -(days - 1));
    const st = C.rangeStats(pr.log, from, to);
    const fl = C.fluidStats(pr.log, from, to); // [v1.4.0]
    const pct = function (n) { return st.logged ? Math.round(n / st.logged * 100) + '%' : '—'; };
    const row = function (a, b) { return h('tr', null, h('th', null, a), h('td', null, b)); };
    return h('article', { class: 'report' },
      h('h1', null, t('reportTitle')),
      h('p', null, t('reportFor', { name: pr.name, from: prettyDate(from, true), to: prettyDate(to, true) })),
      h('p', { class: 'small' }, t('reportGenerated', { date: new Date().toLocaleString(fmtLocale()) }) + ' · Eat2Beat v' + VERSION),
      h('h2', null, t('summary')),
      h('table', null, h('tbody', null,
        row(t('daysLogged'), st.logged + ' / ' + st.days),
        row(t('completeDays'), String(st.complete)),
        row(t('avgSystems'), st.avgSystems.toFixed(1) + ' / 5'),
        row(t('distinctFoods'), String(st.distinctFoods)),
        fl.days ? row(t('avgWater'), fl.avgWater.toFixed(1) + ' · ' + t('teaLabel') + ' ' + fl.avgTea.toFixed(1)) : null)),
      h('h2', null, t('coverageBySystem')),
      h('table', null, h('tbody', null, D.SYSTEM_ORDER.map(function (s) { return row(D.SYSTEMS[s].name, pct(st.perSystem[s]) + ' ' + t('ofLoggedDays')); }))),
      pr.fast.mode !== 'off' ? [h('h2', null, t('fasting')), h('p', null, t('fastReportLine', {
        mode: fastModeName(pr.fast.mode), start: (C.fastingFor(pr.fast, nextFastKey(pr.fast)) || {}).start || pr.fast.start,
        end: (C.fastingFor(pr.fast, nextFastKey(pr.fast)) || {}).end || '', days: pr.fast.days.length === 7 ? t('everyDay') : [1, 2, 3, 4, 5, 6, 0].filter(function (d) { return pr.fast.days.indexOf(d) !== -1; }).map(weekdayName).join(', ') })),
        (function () { const cur = C.fastStatus(pr.fast), a = C.fastAdherence(pr.fast, pr.log, to, !cur || cur.state !== 'after'); // [v1.4.0]
          return a.scheduled7 ? h('p', null, t('reportKept', { k: a.kept7, s: a.scheduled7 }) + ' ' + t('windowStreak', { n: a.streak })) : null; })()] : null,
      pr.family.length || pr.focus.length ? [h('h2', null, t('healthFocus')),
        pr.family.length ? h('p', null, t('familyHistory') + ': ' + pr.family.map(function (id) { return C.ILL_BY_ID.get(id).name; }).join(', ')) : null,
        pr.focus.length ? h('p', null, t('focusAreas') + ': ' + pr.focus.map(function (id) { return C.ILL_BY_ID.get(id).name; }).join(', ')) : null] : null,
      h('h2', null, t('topFoods')),
      st.topFoods.length ? h('table', null, h('tbody', null, st.topFoods.map(function (x) { return row(foodName(x[0]), t('nDays', { n: x[1] })); }))) : h('p', null, '—'),
      h('h2', null, t('cautionExposure')),
      Object.keys(st.cautionDays).length ? h('ul', null, Object.keys(st.cautionDays).map(function (c) {
        return h('li', null, h('strong', null, t('nDays', { n: st.cautionDays[c] }) + ': '), D.CAUTIONS[c]);
      })) : h('p', null, t('noCautions')),
      h('p', { class: 'small' }, t('reportDisclaimer')));
  }
  const REPORT_CSS = 'body{font:12pt/1.45 system-ui,sans-serif;color:#111;margin:24px;max-width:780px}h1{font-size:20pt;margin:0 0 4px}h2{font-size:13pt;margin:18px 0 6px;border-bottom:1px solid #ccc}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:4px 8px;border-bottom:1px solid #eee;vertical-align:top}th{width:55%;font-weight:600}.small{font-size:9.5pt;color:#555}';
  function printReport() {
    const old = $('#print-root'); if (old) old.remove();
    const root = h('div', { id: 'print-root' }, buildReport(ui.reportDays));
    document.body.append(root);
    const cleanup = function () { root.remove(); window.removeEventListener('afterprint', cleanup); };
    window.addEventListener('afterprint', cleanup);
    try { window.print(); } catch (e) { cleanup(); toast(t('printFailed')); }
  }
  function downloadReport() {
    const el = buildReport(ui.reportDays);
    // outerHTML of a textContent-built tree is already escaped.
    const html = '<!DOCTYPE html><html lang="' + I18N.lang() + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
      el.querySelector('h1').outerHTML.replace(/<\/?h1>/g, '') + '</title><style>' + REPORT_CSS + '</style></head><body>' + el.outerHTML + '</body></html>';
    downloadFile(html, 'eat2beat-report-' + C.todayKey() + '.html', 'text/html');
  }
  function reportCard() {
    return h('section', { class: 'card' },
      h('h2', null, '🩺 ' + t('doctorReport')),
      h('p', { class: 'muted small' }, t('reportIntro')),
      segmented([[30, t('lastNDays', { n: 30 })], [90, t('lastNDays', { n: 90 })]], ui.reportDays, function (v) { ui.reportDays = v; render(); }, t('range')),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: printReport }, '🖨 ' + t('printPdf')),
        h('button', { class: 'btn', type: 'button', onclick: downloadReport }, '⬇︎ ' + t('downloadReport'))));
  }

  // ---------------- Reminders ----------------
  let remTimer = 0, nudgeTimer = 0;
  function notify(title, body, tag) {
    const show = function () { toast(title + ' — ' + body); };
    if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) { show(); return; }
    navigator.serviceWorker.ready.then(function (reg) {
      return reg.showNotification(title, { body: body, tag: tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: './#today' } });
    }).catch(show);
  }
  function msUntil(hhmm) {
    const p = hhmm.split(':').map(Number), now = new Date();
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), p[0], p[1], 0, 0);
    // [v1.3.1] <1 s counts as passed: timers can fire a few ms early and would re-fire (double notification).
    if (at - now < 1000) at.setDate(at.getDate() + 1);
    return at - now;
  }
  /**
   * In-app reminders. Browsers suspend timers in background tabs and phones
   * kill them, so these are best-effort while the app is open/recent; the
   * .ics calendar export is the dependable path (stated in the UI).
   */
  function scheduleReminders() {
    clearTimeout(remTimer); clearTimeout(nudgeTimer);
    if (!S || !S.settings.reminders.enabled) return;
    const times = S.settings.reminders.times;
    // [v1.3.0] Build today's and tomorrow's reminder list from the fasting schedule (shifted meal
    // times, skipped meals dropped, plus a "window closes" alert) and arm only the soonest one.
    const now = new Date(), tk = C.todayKey(now);
    let next = null, wait = Infinity;
    [0, 1].forEach(function (off) {
      const k = C.addDays(tk, off), base = C.parseKey(k);
      const fd = C.fastingFor(P().fast, k);
      const list = fd ? fd.occasions.map(function (o) { return [o, fd.times[o]]; }).concat([['close', fd.end]])
        : C.OCC_IDS.map(function (o) { return [o, times[o]]; });
      list.forEach(function (x) {
        const pt = x[1].split(':').map(Number);
        const ms = new Date(base.getFullYear(), base.getMonth(), base.getDate(), pt[0], pt[1], 0, 0) - now;
        if (ms >= 1000 && ms < wait) { wait = ms; next = { occ: x[0], key: k }; } // [v1.3.1] same early-fire guard
      });
    });
    if (next) remTimer = setTimeout(function () {
      if (next.occ === 'close') notify('⏳ ' + t('windowCloses'), t('fastCloseBody'), 'e2b-close');
      else {
        const d = dayOf(next.key);
        if (!d || !d[next.occ].length) notify(t('reminderTitle', { occ: occName(next.occ) }), t('reminderBody'), 'e2b-' + next.occ);
      }
      scheduleReminders();
    }, Math.min(wait, 2147483000));
    const nh = (S.settings.nudgeHour < 10 ? '0' : '') + S.settings.nudgeHour + ':00';
    nudgeTimer = setTimeout(function () {
      const fs = C.fastStatus(P().fast);
      if (fs && fs.state !== 'open') { scheduleReminders(); return; } // [v1.3.0] no "eat now" nudge while fasting
      const miss = C.missingSystems(dayOf(C.todayKey()));
      if (miss.length) notify('⏰ ' + t('nudgeTitle'), miss.map(function (s) { return D.SYSTEMS[s].name; }).join(', '), 'e2b-nudge');
      scheduleReminders(); // re-arm for tomorrow
    }, Math.min(msUntil(nh), 2147483000));
  }
  // [v1.7.0] Build + save the calendar file and remember which schedule it holds (so a later change can offer an update).
  function downloadCalendar() {
    const r = S.settings.reminders;
    const labels = { windowCloses: t('windowCloses') }; D.OCCASIONS.forEach(function (o) { labels[o.id] = o.name; });
    downloadFile(C.buildICS({ times: r.times, labels: labels, body: t('reminderBody'), fast: P().fast }), 'eat2beat-reminders.ics', 'text/calendar');
    S.settings.calSig[S.active] = C.fastSig(P().fast);
    save(); render();
  }
  // True once a calendar file was saved for this profile and the schedule has changed since.
  function calendarStale() { const was = S.settings.calSig[S.active]; return !!was && was !== C.fastSig(P().fast); }
  function remindersCard() {
    const r = S.settings.reminders;
    const supported = 'Notification' in window;
    const toggle = h('input', { type: 'checkbox', checked: r.enabled, onchange: async function (e) {
      if (e.target.checked && supported && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch (err) { /* old callback API */ }
      }
      r.enabled = e.target.checked; save(); scheduleReminders(); render();
      if (r.enabled && supported && Notification.permission === 'denied') toast(t('notifBlocked'));
    } });
    return h('section', { class: 'card' },
      h('h2', null, '⏰ ' + t('reminders')),
      h('p', { class: 'muted small' }, t('remindersIntro')),
      P().fast.mode !== 'off' ? h('p', { class: 'muted small' }, '⏳ ' + t('remindersFastNote')) : null,
      h('button', { class: 'btn primary block', type: 'button', onclick: downloadCalendar }, '📆 ' + t('addCalendar')),
      h('label', { class: 'check-row' }, toggle, h('span', null, t('inAppReminders'))),
      h('div', { class: 'time-grid' }, D.OCCASIONS.map(function (o) {
        return h('label', { class: 'field' }, h('span', null, o.icon + ' ' + o.name),
          h('input', { type: 'time', value: r.times[o.id], class: 'select', onchange: function (e) {
            if (C.TIME_RE.test(e.target.value)) { r.times[o.id] = e.target.value; save(); scheduleReminders(); }
          } }));
      })),
      h('label', { class: 'field' }, h('span', null, t('nudgeAfter')),
        h('select', { class: 'select', onchange: function (e) { S.settings.nudgeHour = Number(e.target.value); save(); scheduleReminders(); render(); } },
          [12, 13, 14, 15, 16, 17, 18, 19, 20].map(function (hh) { return h('option', { value: String(hh), selected: S.settings.nudgeHour === hh }, (hh < 10 ? '0' : '') + hh + ':00'); }))));
  }

  // ---------------- Language ----------------
  function languageCard() {
    return h('section', { class: 'card' },
      h('h2', null, '🌐 ' + t('language')),
      h('select', { class: 'select', 'aria-label': t('language'), onchange: function (e) {
        if (C.LANGS.indexOf(e.target.value) === -1) return;
        S.settings.lang = e.target.value; save(); location.reload();
      } }, [['en', 'English'], ['es', 'Español'], ['zh', '中文（简体）']].map(function (l) {
        return h('option', { value: l[0], selected: S.settings.lang === l[0] }, l[1]);
      })));
  }

  // ---------------- Data (backup) ----------------
  function downloadFile(text, name, type) {
    const url = URL.createObjectURL(new Blob([text], { type: type }));
    const a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function exportData() {
    // [v1.4.1] Record the backup date *before* serialising so the file carries it; undo if the share sheet is cancelled.
    const prev = { last: S.settings.backup.last, snooze: S.settings.backup.snooze };
    S.settings.backup.last = C.todayKey(); S.settings.backup.snooze = null; save();
    const undo = function () { S.settings.backup.last = prev.last; S.settings.backup.snooze = prev.snooze; save(); render(); };
    const json = JSON.stringify({ app: 'eat2beat', version: VERSION, exported: new Date().toISOString(), store: S }, null, 2);
    const name = 'eat2beat-backup-' + C.todayKey() + '.json';
    try {
      const file = new File([json], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) {
        navigator.share({ files: [file], title: 'Eat2Beat backup' }).then(function () { render(); }, function (e) { if (e && e.name === 'AbortError') undo(); else { downloadFile(json, name, 'application/json'); render(); } });
        return;
      }
    } catch (e) { /* fall through */ }
    downloadFile(json, name, 'application/json'); toast(t('backupSaved')); render();
  }
  function dataCard() {
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', 'aria-label': t('importBackup') });
    fileIn.addEventListener('change', function () {
      const file = fileIn.files && fileIn.files[0];
      fileIn.value = '';
      if (!file) return;
      if (file.size > 4 * 1024 * 1024) { toast(t('fileTooLarge')); return; }
      const rd = new FileReader();
      rd.onerror = function () { toast(t('readFailed')); };
      rd.onload = function () {
        let parsed;
        try { parsed = JSON.parse(String(rd.result)); } catch (e) { toast(t('badBackup')); return; }
        // v1.2 backups carry `store`; v1.0/1.1 carry `state` (single user) — both accepted.
        const payload = parsed && parsed.app === 'eat2beat' ? (parsed.store || parsed.state) : null;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) { toast(t('badBackup')); return; }
        const clean = C.sanitizeStore(payload);
        const days = clean.order.reduce(function (n, id) { return n + Object.keys(clean.profiles[id].log).length; }, 0);
        if (!window.confirm(t('confirmImport', { people: clean.order.length, days: days }))) return;
        const langChanged = clean.settings.lang !== S.settings.lang;
        S = clean; ui.pendingPlan = null; ui.dateKey = null; save(); toast(t('restored'));
        if (langChanged) { location.reload(); return; }
        render(); renderProfileBtn(); scheduleReminders();
      };
      rd.readAsText(file);
    });
    return h('section', { class: 'card' },
      h('h2', null, '💾 ' + t('yourData')),
      h('p', { class: 'muted small' }, t('dataIntro')),
      h('p', { class: 'muted small' }, S.settings.backup.last ? t('backupLast', { date: prettyDate(S.settings.backup.last, true) }) : t('backupNever')),
      storageOk ? null : h('p', { class: 'caution' }, t('storageOff')),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: exportData }, '⬇︎ ' + t('exportBackup')),
        h('button', { class: 'btn', type: 'button', onclick: function () { fileIn.click(); } }, '⬆︎ ' + t('importBackup')),
        h('button', { class: 'btn danger', type: 'button', onclick: function () {
          if (!window.confirm(t('confirmErase'))) return;
          const lang = S.settings.lang;
          S = C.defaultStore(); S.settings.lang = lang; ui.pendingPlan = null; save(); toast(t('erased')); render(); renderProfileBtn(); scheduleReminders();
        } }, t('eraseAll'))),
      fileIn);
  }
  function aboutCard() {
    return h('section', { class: 'card' },
      h('h2', null, t('about')),
      h('p', null, t('aboutLine', { foods: D.FOODS.length, ills: D.ILLNESSES.length, recipes: D.RECIPES.length })),
      h('p', { class: 'muted small' }, t('notAffiliated')),
      h('p', { class: 'disclaimer small' }, t('medicalDisclaimer')),
      h('p', { class: 'muted small' }, t('version') + ' ' + VERSION));
  }

  // ---------------- Barcode / label scanner ----------------
  let lastLookup = 0, lookupSeq = 0;
  /**
   * [v1.2.0] Barcode: live camera (BarcodeDetector — Chrome/Android), a photo
   * of the barcode, or typed digits → Open Food Facts (only the number is sent).
   * Labels: paste/type the ingredient list → matched locally, no network.
   */
  function openScanner() {
    let stream = null, scanning = false, loopTimer = 0;
    const hasDetector = 'BarcodeDetector' in window;
    let detector = null;
    const stop = function () {
      scanning = false; clearTimeout(loopTimer);
      if (stream) { stream.getTracks().forEach(function (tr) { tr.stop(); }); stream = null; } // release camera
      video.hidden = true; camBtn.textContent = '📷 ' + t('startCamera');
    };
    const results = h('div', { class: 'scan-results', 'aria-live': 'polite' });
    const video = h('video', { class: 'scan-video', playsinline: true, muted: true, hidden: true });
    const codeIn = h('input', { class: 'search', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '14', placeholder: t('barcodeDigits'), 'aria-label': t('barcodeDigits') });
    const showMatches = function (title, ids, sub) {
      const sel = new Set(ids);
      const k = curKey();
      let occ = C.occasionForHour(new Date().getHours(), C.activeOccasions(P().fast, k));
      const occSel = h('select', { class: 'select', 'aria-label': t('meal'), onchange: function (e) { occ = e.target.value; } },
        D.OCCASIONS.map(function (o) { return h('option', { value: o.id, selected: o.id === occ }, o.icon + ' ' + o.name); }));
      results.replaceChildren(h('div', { class: 'card' },
        h('h3', null, title), sub ? h('p', { class: 'muted small' }, sub) : null,
        ids.length ? [
          h('p', { class: 'small' }, t('matchedN', { n: ids.length })),
          h('div', { class: 'list' }, ids.map(function (id) {
            const f = C.FOOD_BY_ID.get(id);
            const row = foodRow(f, { selectable: true, selected: true, onPick: function () { if (sel.has(id)) sel.delete(id); else sel.add(id); setRowSelected(row, sel.has(id)); } });
            return row;
          })),
          h('div', { class: 'toolbar' }, occSel, h('button', { class: 'btn primary', type: 'button', onclick: function () {
            let n = 0; sel.forEach(function (id) { if (addFood(k, occ, id, true)) n++; });
            toast(t('loggedN', { n: n })); closeSheet(render);
          } }, t('addSelected')))
        ] : h('p', { class: 'muted' }, t('noFoodsMatched'))));
    };
    const lookup = async function (raw) {
      const code = C.validBarcode(raw);
      if (!code) { toast(t('badBarcode')); return; }
      const now = Date.now();
      if (now - lastLookup < 2000) { toast(t('slowDown')); return; } // client-side rate limit (OFF asks for ≤ ~10/min)
      lastLookup = now;
      const mySeq = ++lookupSeq; // [v1.10.1] a slow older reply must not overwrite a newer lookup's results
      results.replaceChildren(h('p', { class: 'muted' }, '⏳ ' + t('lookingUp', { code: code })));
      try {
        const data = await getJSON(OFF_API + code + '.json?fields=product_name,brands,ingredients_text,ingredients_text_en,ingredients_text_es,ingredients_text_zh',
          { timeout: 8000, credentials: 'omit', maxBytes: 1024 * 1024, cache: 'no-store' });
        if (mySeq !== lookupSeq) return;
        const p = data && data.product;
        if (!p || data.status === 0) { results.replaceChildren(h('p', { class: 'muted' }, t('productNotFound'))); return; }
        const s = function (v) { return typeof v === 'string' ? v.slice(0, 5000) : ''; };
        const ing = s(p['ingredients_text_' + I18N.lang()]) || s(p.ingredients_text_en) || s(p.ingredients_text);
        const name = (s(p.product_name) || t('unknownProduct')).slice(0, 120);
        showMatches(name + (p.brands ? ' · ' + s(p.brands).slice(0, 60) : ''), C.matchIngredients(name + ' , ' + ing), ing ? ing.slice(0, 300) + (ing.length > 300 ? '…' : '') : t('noIngredients'));
      } catch (e) {
        if (mySeq !== lookupSeq) return; // [v1.10.1] stale failure
        results.replaceChildren(h('p', { class: 'caution' }, navigator.onLine === false ? t('offline') : t('lookupFailed')));
      }
    };
    const scanFrame = async function () {
      if (!scanning) return;
      try {
        const codes = await detector.detect(video);
        const hit = codes && codes.find(function (c) { return C.validBarcode(c.rawValue); });
        if (hit) { stop(); codeIn.value = hit.rawValue; lookup(hit.rawValue); return; }
      } catch (e) { /* frame not ready */ }
      loopTimer = setTimeout(scanFrame, 250);
    };
    const camBtn = h('button', { class: 'btn primary', type: 'button', hidden: !hasDetector, onclick: async function () {
      if (scanning) { stop(); return; }
      try {
        detector = detector || new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        video.srcObject = stream; video.hidden = false;
        await video.play();
        scanning = true; camBtn.textContent = '■ ' + t('stopCamera');
        scanFrame();
      } catch (e) { stop(); toast(t('cameraFailed')); }
    } }, '📷 ' + t('startCamera'));
    const photoIn = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'visually-hidden', 'aria-label': t('photoBarcode') });
    photoIn.addEventListener('change', async function () {
      const file = photoIn.files && photoIn.files[0]; photoIn.value = '';
      if (!file || !hasDetector) return;
      try {
        detector = detector || new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        const bmp = await createImageBitmap(file);
        const codes = await detector.detect(bmp);
        if (bmp.close) bmp.close();
        const hit = codes.find(function (c) { return C.validBarcode(c.rawValue); });
        if (hit) { codeIn.value = hit.rawValue; lookup(hit.rawValue); } else toast(t('noBarcodeInPhoto'));
      } catch (e) { toast(t('noBarcodeInPhoto')); }
    });
    const labelIn = h('textarea', { class: 'search textarea', rows: '4', maxlength: '8000', placeholder: t('pastePlaceholder'), 'aria-label': t('pasteLabel') });
    openSheet('📷 ' + t('scanTitle'), h('div', { class: 'detail' },
      h('h3', null, t('barcode')),
      hasDetector ? null : h('p', { class: 'muted small' }, t('noDetector')),
      h('div', { class: 'actions' }, camBtn,
        hasDetector ? h('button', { class: 'btn', type: 'button', onclick: function () { photoIn.click(); } }, '🖼 ' + t('photoBarcode')) : null),
      video, photoIn,
      h('div', { class: 'toolbar' }, codeIn, h('button', { class: 'btn', type: 'button', onclick: function () { lookup(codeIn.value); } }, t('lookUp'))),
      h('p', { class: 'muted small' }, t('offPrivacy')),
      h('h3', null, t('pasteLabel')),
      labelIn,
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: function () {
        showMatches(t('labelResults'), C.matchIngredients(labelIn.value), '');
      } }, t('matchLabel'))),
      results), stop);
  }

  // ---------------- PWA install ----------------
  let deferredInstall = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; if (S && ui.tab === 'more') render(); });
  window.addEventListener('appinstalled', function () { deferredInstall = null; if (S) toast(t('installed')); });
  function installCard() {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (standalone) return null;
    return h('section', { class: 'card' },
      h('h2', null, '📲 ' + t('installTitle')),
      deferredInstall
        ? h('button', { class: 'btn primary', type: 'button', onclick: function () { const p = deferredInstall; deferredInstall = null; p.prompt(); p.userChoice.finally(render); } }, t('installApp'))
        : h('p', { class: 'muted small' }, t('installHow')));
  }

  // ---------------- Router ----------------
  const VIEWS = { today: viewToday, foods: viewFoods, plan: viewPlan, prevent: viewPrevent, more: viewMore };
  const TITLE_KEYS = { today: 'today', foods: 'tabFoods', plan: 'plan', prevent: 'preventTitle', more: 'moreTitle' };
  function go(tab) { if (location.hash !== '#' + tab) location.hash = tab; else route(); }
  function route() {
    let tg = location.hash.replace(/^#\/?/, '');
    if (tg.slice(0, 5) === 'plan=') { handleIncomingPlan(tg.slice(5)); return; } // [v1.8.0]
    if (tg === 'illness' || tg === 'systems') tg = 'prevent'; // v1.x deep links
    ui.tab = Object.prototype.hasOwnProperty.call(VIEWS, tg) ? tg : 'today';
    render();
    window.scrollTo(0, 0);
  }
  // [v1.10.1] The calendar day the screen was last drawn for. Left open past midnight, the app kept
  // showing yesterday's log/score as "Today" until the next interaction; dayWatch() below redraws on rollover.
  let shownDay = null;
  function render() {
    if (!S) return;
    shownDay = C.todayKey();
    const main = $('#main');
    const y = window.scrollY;
    main.replaceChildren(VIEWS[ui.tab]());
    window.scrollTo(0, y);
    $('#view-title').textContent = t(TITLE_KEYS[ui.tab]);
    document.title = t(TITLE_KEYS[ui.tab]) + ' · Eat2Beat';
    document.querySelectorAll('.tabbar a').forEach(function (a) {
      const on = a.getAttribute('href') === '#' + ui.tab;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  function translateChrome() {
    document.documentElement.lang = fmtLocale();
    document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    document.querySelectorAll('[data-i18n-label]').forEach(function (el) { el.setAttribute('aria-label', t(el.getAttribute('data-i18n-label'))); });
  }

  // ---------------- Boot ----------------
  async function boot() {
    const raw = readRaw();
    const wantLang = raw && raw.settings && ['en', 'es', 'zh'].indexOf(raw.settings.lang) !== -1 ? raw.settings.lang : 'en';
    let foods, recipes, loc = null;
    try {
      const jobs = [getJSON(DATA_FILES.foods), getJSON(DATA_FILES.recipes)];
      if (wantLang !== 'en') jobs.push(getJSON(localeFile(wantLang)).catch(function () { return null; })); // locale is optional
      const res = await Promise.all(jobs);
      foods = res[0]; recipes = res[1]; loc = res[2] || null;
    } catch (e) {
      $('#main').replaceChildren(h('div', { class: 'view' }, h('section', { class: 'card center' },
        h('h2', null, '⚠︎ ' + t('loadFailed')), h('p', { class: 'muted' }, t('loadFailedBody')),
        h('button', { class: 'btn primary', type: 'button', onclick: function () { location.reload(); } }, t('retry')))));
      return;
    }
    if (loc && loc.ui) I18N.setLocale(wantLang, loc.ui); else I18N.setLocale('en', null);
    D = window.E2B_DATA_FACTORY.build(foods, recipes, loc && loc.data);
    C = window.E2B_CORE_FACTORY(D);
    S = C.sanitizeStore(raw);
    findUnreadable(); // [v1.10.0]
    if (!loc) S.settings.lang = 'en';
    try { if (!localStorage.getItem(STORE_KEY)) save(); } catch (e) { /* storage blocked */ } // persist v1 → v2 migration

    if (history.state && history.state.e2bSheet) { try { history.replaceState(null, ''); } catch (e) { /* ignore */ } }
    const topbar = $('.topbar');
    const setTopbarH = function () { document.documentElement.style.setProperty('--topbar-h', topbar.offsetHeight + 'px'); };
    setTopbarH();
    if ('ResizeObserver' in window) new ResizeObserver(setTopbarH).observe(topbar); else window.addEventListener('resize', setTopbarH);

    $('#app-version').textContent = 'v' + VERSION;
    $('#profile-btn').addEventListener('click', openProfileSwitcher);
    translateChrome();
    renderProfileBtn();
    window.addEventListener('hashchange', route);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { if (!sheet.open) render(); scheduleReminders(); } });
    // [v1.10.1] Midnight rollover: check twice a minute. shownDay only changes inside render(), so a rollover
    // that happens while a sheet is open is caught on the first tick after it closes (never wipes a sheet).
    setInterval(function () {
      if (document.hidden || sheet.open || !S || C.todayKey() === shownDay) return;
      render(); scheduleReminders();
    }, 30000);
    route();
    scheduleReminders();
  }

  // ---------------- Service worker ----------------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('./sw.js').catch(function () { /* app still works online */ });
      navigator.serviceWorker.addEventListener('controllerchange', function () { if (hadController) toast(t('updated')); });
    });
  }

  boot();
})();
