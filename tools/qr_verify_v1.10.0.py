#!/usr/bin/env python3
"""qr_verify_v1.10.0.py — independent check of js/eat2beat-qr_v1.10.0.js (not part of CI).
Encodes strings of every length (all versions, both levels) plus UTF-8, renders each code and decodes it with OpenCV.
Usage:  pip install opencv-python-headless numpy   &&   python3 tools/qr_verify_v1.10.0.py
Note: OpenCV's default QRCodeDetector is flaky even on codes from other generators, so the Aruco-based detector is used.
"""
import json, subprocess, sys, pathlib
import cv2, numpy as np
root = pathlib.Path(__file__).resolve().parent.parent
js = r"""
import { readFileSync } from 'node:fs'; import vm from 'node:vm';
const ctx = vm.createContext({}); vm.runInContext(readFileSync('js/eat2beat-qr_v1.10.0.js','utf8'), ctx);
const a = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:/.#=_-', out = [];
const texts = []; for (let n = 1; n <= 271; n++) { let s = ''; for (let i = 0; i < n; i++) s += a[(i * 7 + n * 3) % a.length]; texts.push(s); }
texts.push('https://evalrjcom.github.io/eat2beat-sickness/#plan=p1.l.1230.8.0123456.0:-:7_3:1300:9_6:1400:-', 'héllo wörld ✓ 日本語 🍎');
for (const t of texts) { const q = ctx.E2B_QR.encode(t); out.push({ t, rows: q.modules.map(r => r.map(b => b ? 1 : 0).join('')), v: q.version, l: q.ecl }); }
console.log(JSON.stringify(out));
"""
data = json.loads(subprocess.run(['node', '--input-type=module', '-e', js], cwd=root, capture_output=True, text=True, check=True).stdout)
det, bad = cv2.QRCodeDetectorAruco(), 0
for e in data:
    n, sc, qz = len(e['rows']), 8, 4
    img = np.full(((n + 2 * qz) * sc,) * 2, 255, np.uint8)
    for y, row in enumerate(e['rows']):
        for x, c in enumerate(row):
            if c == '1': img[(y + qz) * sc:(y + qz + 1) * sc, (x + qz) * sc:(x + qz + 1) * sc] = 0
    if det.detectAndDecode(img)[0] != e['t']:
        bad += 1; print('FAIL', len(e['t']), 'v', e['v'], e['l'])
print(f'{len(data) - bad}/{len(data)} decoded correctly')
sys.exit(1 if bad else 0)
