# build_i18n_v1.10.0.py — regenerate data/i18n_<lang>_v1.10.0.json from tools/i18n/<lang>.py (Eat2Beat v1.10.0).
# Run: python3 tools/i18n/build_i18n_v1.10.0.py   — fails if a food, recipe or note is missing.
import json, sys, importlib
sys.path.insert(0, '.')
import os
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..') + os.sep
foods = json.load(open(root + 'data/foods_v1.10.0.json'))['rows']
rec = json.load(open(root + 'data/recipes_v1.10.0.json'))
rec = rec['recipes'] if isinstance(rec, dict) else rec
fid = {r[0]: r for r in foods}; rid = {r['id']: r for r in rec}
for lang in ('es', 'zh'):
    m = importlib.import_module(lang)
    assert set(m.FOODS) == set(fid), (lang, set(fid) ^ set(m.FOODS))
    assert set(m.RECIPES) == set(rid), (lang, set(rid) ^ set(m.RECIPES))
    for k, (n, note) in m.FOODS.items():
        assert bool(note) == bool(fid[k][4]), (lang, k, 'note mismatch')
    for k, (n, steps) in m.RECIPES.items():
        assert len(steps) == len(rid[k]['steps']), (lang, k)
    data = dict(m.DATA)
    data['foods'] = {k: [n, note] for k, (n, note) in m.FOODS.items()}
    data['illnesses'] = m.ILLNESSES
    data['recipes'] = {k: [n, s] for k, (n, s) in m.RECIPES.items()}
    out = {'version': '1.10.0', 'lang': lang, 'ui': m.UI, 'data': data}
    json.dump(out, open(root + f'data/i18n_{lang}_v1.10.0.json', 'w'), ensure_ascii=False, separators=(',', ':'), sort_keys=True)
    print(lang, len(m.UI), 'ui keys ok')
