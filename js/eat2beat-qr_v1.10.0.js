/*!
 * eat2beat-qr_v1.10.0.js — Eat2Beat Sickness QR code encoder (v1.10.0)
 * [v1.10.0] Small, dependency-free QR Code (Model 2) generator so a shared schedule can be scanned instead of sent.
 * Byte mode only, error-correction levels L and M, versions 1–10 (up to 213 bytes at L). No DOM access.
 *
 *   E2B_QR.encode(text)  → { size, version, ecl, mask, modules: boolean[size][size] }  (modules[y][x], true = dark)
 *                          or null when the text is empty or too long for version 10.
 *
 * The text is UTF-8 encoded. Level M is used when it fits (more scan-tolerant), else level L.
 * Follows ISO/IEC 18004: Reed–Solomon over GF(256) with polynomial 0x11D, interleaved blocks, function patterns,
 * zig-zag placement, all 8 masks scored with the standard four penalty rules, BCH-protected format and version info.
 */
(function (root) {
  'use strict';

  // Index = version (1..10). Level 0 = L, 1 = M.
  const ECC_PER_BLOCK = [[7, 10, 15, 20, 26, 18, 20, 24, 30, 18], [10, 16, 26, 18, 24, 16, 18, 22, 22, 26]];
  const NUM_BLOCKS = [[1, 1, 1, 1, 1, 2, 2, 2, 2, 4], [1, 1, 1, 2, 2, 4, 4, 4, 5, 5]];
  const FORMAT_BITS = [1, 0]; // L = 01, M = 00
  const MAX_VERSION = 10;

  function utf8(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) { // surrogate pair
        const d = str.charCodeAt(i + 1);
        if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  function rawModules(ver) { // modules available for data + ECC (everything that isn't a function pattern)
    let n = (16 * ver + 128) * ver + 64;
    if (ver >= 2) { const a = Math.floor(ver / 7) + 2; n -= (25 * a - 10) * a - 55; if (ver >= 7) n -= 36; }
    return n;
  }
  const dataCodewords = function (ver, lv) { return Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[lv][ver - 1] * NUM_BLOCKS[lv][ver - 1]; };

  // ---- Reed–Solomon over GF(2^8) / 0x11D ----
  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
    return z;
  }
  function rsDivisor(degree) {
    const r = []; for (let i = 0; i < degree - 1; i++) r.push(0); r.push(1);
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < r.length; j++) { r[j] = gfMul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
      root = gfMul(root, 2);
    }
    return r;
  }
  function rsRemainder(data, div) {
    const r = div.map(function () { return 0; });
    data.forEach(function (b) {
      const f = b ^ r.shift(); r.push(0);
      div.forEach(function (c, i) { r[i] ^= gfMul(c, f); });
    });
    return r;
  }

  function buildCodewords(bytes, ver, lv) {
    const cap = dataCodewords(ver, lv), bits = [];
    const put = function (val, len) { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, ver < 10 ? 8 : 16);
    bytes.forEach(function (b) { put(b, 8); });
    for (let i = 0; i < 4 && bits.length < cap * 8; i++) bits.push(0); // terminator
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) { let v = 0; for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j]; data.push(v); }
    for (let pad = 0xec; data.length < cap; pad ^= 0xec ^ 0x11) data.push(pad);

    const nb = NUM_BLOCKS[lv][ver - 1], eccLen = ECC_PER_BLOCK[lv][ver - 1];
    const raw = Math.floor(rawModules(ver) / 8), nShort = nb - (raw % nb), shortLen = Math.floor(raw / nb);
    const div = rsDivisor(eccLen), blocks = [];
    for (let i = 0, k = 0; i < nb; i++) {
      const dat = data.slice(k, k + shortLen - eccLen + (i < nShort ? 0 : 1)); k += dat.length;
      const ecc = rsRemainder(dat, div);
      if (i < nShort) dat.push(0); // placeholder so every block has the same length when interleaving
      blocks.push(dat.concat(ecc));
    }
    const out = [];
    for (let i = 0; i < blocks[0].length; i++) blocks.forEach(function (b, j) { if (i !== shortLen - eccLen || j >= nShort) out.push(b[i]); });
    return out;
  }

  function alignPositions(ver) {
    if (ver === 1) return [];
    const n = Math.floor(ver / 7) + 2, size = ver * 4 + 17, step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2, r = [6];
    for (let pos = size - 7; r.length < n; pos -= step) r.splice(1, 0, pos);
    return r;
  }

  function makeGrid(ver) {
    const size = ver * 4 + 17, m = [], fn = [];
    for (let y = 0; y < size; y++) { m.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    const set = function (x, y, dark) { if (x >= 0 && x < size && y >= 0 && y < size) { m[y][x] = dark; fn[y][x] = true; } };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // timing
    const finder = function (cx, cy) { // 7×7 finder plus its light separator
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const ap = alignPositions(ver), n = ap.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ap[i] + dx, ap[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    drawFormat(set, size, 0, 0); // reserve the format area (real bits are drawn once the mask is chosen)
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const bits = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) { const a = size - 11 + (i % 3), b = Math.floor(i / 3), d = ((bits >>> i) & 1) !== 0; set(a, b, d); set(b, a, d); }
    }
    return { size: size, m: m, fn: fn };
  }
  function drawFormat(set, size, lv, mask) {
    const data = (FORMAT_BITS[lv] << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412, bit = function (i) { return ((bits >>> i) & 1) !== 0; };
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true); // the always-dark module
  }

  function place(g, codewords) {
    const size = g.size;
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if (!g.fn[y][x] && i < codewords.length * 8) { g.m[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0; i++; }
      }
    }
  }
  const MASKS = [
    function (x, y) { return (x + y) % 2 === 0; }, function (x, y) { return y % 2 === 0; },
    function (x, y) { return x % 3 === 0; }, function (x, y) { return (x + y) % 3 === 0; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
    function (x, y) { return ((x * y) % 2) + ((x * y) % 3) === 0; },
    function (x, y) { return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; },
    function (x, y) { return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; }
  ];
  function applyMask(g, mask) { // XOR is its own inverse, so calling twice undoes it
    for (let y = 0; y < g.size; y++) for (let x = 0; x < g.size; x++) if (!g.fn[y][x] && MASKS[mask](x, y)) g.m[y][x] = !g.m[y][x];
  }

  // ---- Penalty score (ISO 18004 §7.8.3) ----
  function penalty(m, size) {
    let p = 0, dark = 0;
    const line = function (get) {
      let run = 1, s = '';
      for (let i = 0; i < size; i++) {
        const v = get(i); s += v ? '1' : '0';
        if (i > 0 && v === get(i - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p += 1; } else run = 1;
      }
      let k = -1; // finder-like 1:1:3:1:1 with a 4-module quiet run on either side
      while ((k = s.indexOf('10111010000', k + 1)) !== -1) p += 40;
      k = -1; while ((k = s.indexOf('00001011101', k + 1)) !== -1) p += 40;
    };
    for (let y = 0; y < size; y++) line(function (i) { return m[y][i]; });
    for (let x = 0; x < size; x++) line(function (i) { return m[i][x]; });
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (m[y][x]) dark++;
      if (x + 1 < size && y + 1 < size && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
    }
    const total = size * size;
    p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return p;
  }

  function encode(text) {
    if (typeof text !== 'string' || !text) return null;
    const bytes = utf8(text);
    // Smallest version that fits at level M; if none does (up to v10), try level L.
    let ver = 0, lv = 1;
    const need = function (v) { return 4 + (v < 10 ? 8 : 16) + bytes.length * 8; }; // mode + count + data bits
    for (let l = 1; l >= 0 && !ver; l--) for (let v = 1; v <= MAX_VERSION; v++) if (need(v) <= dataCodewords(v, l) * 8) { ver = v; lv = l; break; }
    if (!ver) return null;
    const g = makeGrid(ver);
    place(g, buildCodewords(bytes, ver, lv));
    const set = function (x, y, dark) { g.m[y][x] = dark; };
    let best = 0, bestScore = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      applyMask(g, mask); drawFormat(set, g.size, lv, mask);
      const s = penalty(g.m, g.size);
      if (s < bestScore) { best = mask; bestScore = s; }
      applyMask(g, mask);
    }
    applyMask(g, best); drawFormat(set, g.size, lv, best);
    return { size: g.size, version: ver, ecl: lv ? 'M' : 'L', mask: best, modules: g.m };
  }

  root.E2B_QR = { encode: encode, MAX_VERSION: MAX_VERSION };
})(typeof window !== 'undefined' ? window : globalThis);
