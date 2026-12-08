/*!
 * eat2beat-data_v1.10.0.js — Eat2Beat Sickness dataset factory (v1.10.0)
 * [v1.2.0] Foods and recipes moved to data/foods_v1.10.0.json and
 * data/recipes_v1.10.0.json (loaded on demand, cached offline). This file keeps
 * the static definitions and builds the frozen dataset, with optional
 * translations from data/i18n_<lang>_v1.10.0.json.
 * Foods, health-defense systems, and preventable-illness mappings for
 * Dr. William W. Li's 5x5x5 framework ("Eat to Beat Disease", 2019).
 *
 * Educational compilation. Food -> system tags summarise the book's framework
 * and Dr. Li's public talks; they are not medical advice. All prose is
 * original paraphrase.
 *
 * Food row format (JSON): [id, name, category, systems, note, cautions, aliases]
 *   systems  : any of A R M D I  (Angiogenesis, Regeneration, Microbiome,
 *              DNA protection, Immunity)
 *   cautions : keys in CAUTIONS; aliases: ingredient-label synonyms for matching
 */
(function (root) {
  'use strict';

  const SYSTEMS = {
    A: {
      id: 'A', name: 'Angiogenesis', short: 'Blood vessels', icon: '🩸', color: '#e4572e',
      desc: 'Your body maintains roughly 60,000 miles of blood vessels and keeps their growth in balance. Too much vessel growth can feed tumors and eye disease; too little starves the heart, brain, limbs and healing wounds.',
      tooMuch: ['Cancer (tumors recruit vessels to grow)', 'Wet macular degeneration', 'Diabetic retinopathy', 'Endometriosis', 'Psoriasis & inflammatory arthritis'],
      tooLittle: ['Coronary heart disease', 'Stroke', 'Peripheral artery disease', 'Slow-healing wounds & diabetic ulcers', 'Erectile dysfunction', 'Vascular dementia'],
      foodRole: 'Dr. Li describes these foods as helping keep vessel growth in its healthy range — restraining abnormal growth without blocking normal circulation.'
    },
    R: {
      id: 'R', name: 'Regeneration', short: 'Stem cells', icon: '🌱', color: '#8e5bd6',
      desc: 'About 750,000 stem cells in bone marrow and organs repair and replace tissue throughout life. Strong regeneration supports recovery of the heart, brain, skin and blood vessels.',
      tooMuch: ['Cancer stem cells (some foods help suppress these)'],
      tooLittle: ['Heart-attack and stroke recovery', 'Poor wound healing', 'Neurodegeneration', 'Diabetes complications', 'Accelerated aging'],
      foodRole: 'Foods here are linked to mobilising healthy stem cells (e.g., cocoa flavanols, omega-3s), and some to restraining cancer stem cells.'
    },
    M: {
      id: 'M', name: 'Microbiome', short: 'Gut bacteria', icon: '🦠', color: '#2e9e55',
      desc: 'Roughly 39 trillion gut bacteria train the immune system, produce short-chain fatty acids and hormones, and influence metabolism and the brain.',
      tooMuch: ['Harmful-species overgrowth / dysbiosis'],
      tooLittle: ['Obesity', 'Type 2 diabetes', 'IBS & inflammatory bowel disease', 'Colorectal cancer', 'Allergies & asthma', 'Low mood & anxiety (gut–brain axis)', 'Heart disease'],
      foodRole: 'Fibre-rich (prebiotic) and fermented (probiotic) foods and polyphenols feed beneficial species such as Akkermansia and Lactobacillus.'
    },
    D: {
      id: 'D', name: 'DNA Protection', short: 'Repair & telomeres', icon: '🧬', color: '#2f80ed',
      desc: 'Your DNA is protected by repair enzymes, epigenetic switches and telomere caps. Damage that outruns repair drives mutations and cellular aging.',
      tooMuch: [],
      tooLittle: ['Cancer', 'Premature aging (shorter telomeres)', 'Cardiovascular disease', 'Neurodegeneration'],
      foodRole: 'Antioxidant and polyphenol-rich foods are linked to less DNA damage, better repair, favourable gene expression and longer telomeres.'
    },
    I: {
      id: 'I', name: 'Immunity', short: 'Defense cells', icon: '🛡️', color: '#e89b16',
      desc: 'The immune system must be strong enough to clear infections and early cancers, yet calm enough not to attack your own tissues.',
      tooMuch: ['Autoimmune disease (RA, lupus, MS, IBD, type 1 diabetes)', 'Allergies'],
      tooLittle: ['Colds, flu & other infections', 'Cancer immune escape'],
      foodRole: 'Some foods activate immune defenses (e.g., mushroom beta-glucans); others calm overactive inflammation (e.g., olive oil, berries).'
    }
  };

  const CATEGORIES = {
    fruit:    { name: 'Fruits',            icon: '🍓' },
    veg:      { name: 'Vegetables',        icon: '🥦' },
    mushroom: { name: 'Mushrooms',         icon: '🍄' },
    legume:   { name: 'Legumes & Soy',     icon: '🫘' },
    nut:      { name: 'Nuts & Seeds',      icon: '🌰' },
    grain:    { name: 'Grains & Bread',    icon: '🍞' },
    seafood:  { name: 'Seafood',           icon: '🐟' },
    meat:     { name: 'Poultry',           icon: '🍗' },
    dairy:    { name: 'Cheese & Dairy',    icon: '🧀' },
    ferment:  { name: 'Fermented Foods',   icon: '🥬' },
    oil:      { name: 'Oils',              icon: '🫒' },
    spice:    { name: 'Herbs & Spices',    icon: '🌿' },
    drink:    { name: 'Beverages',         icon: '🍵' },
    sweet:    { name: 'Sweets',            icon: '🍫' }
  };

  // Occasions for the 5x5x5 framework (5 eating opportunities per day).
  const OCCASIONS = [
    { id: 'b',  name: 'Breakfast',       icon: '🌅' },
    { id: 's1', name: 'Morning snack',   icon: '🍎' },
    { id: 'l',  name: 'Lunch',           icon: '🥗' },
    { id: 's2', name: 'Afternoon snack', icon: '🥜' },
    { id: 'd',  name: 'Dinner',          icon: '🍽️' }
  ];

  // Which occasions a category naturally fits (used by the day planner).
  const CATEGORY_FIT = {
    fruit: ['b', 's1', 's2'], veg: ['l', 'd'], mushroom: ['b', 'l', 'd'],
    legume: ['l', 'd'], nut: ['b', 's1', 's2'], grain: ['b', 'l'],
    seafood: ['l', 'd'], meat: ['l', 'd'], dairy: ['b', 's1', 's2'],
    ferment: ['l', 'd'], oil: ['l', 'd'], spice: ['b', 'l', 'd'],
    drink: ['b', 's1', 's2'], sweet: ['s1', 's2']
  };

  const CAUTIONS = {
    alcohol:    'Contains alcohol. The research concerns moderate intake by existing drinkers only — don\'t start drinking for health. Avoid if pregnant, under the legal age, or if alcohol interacts with your medicines.',
    grapefruit: 'Interacts with many medicines (some statins, blood-pressure, anti-rejection and other drugs). Ask your pharmacist first.',
    vitk:       'Rich in vitamin K. If you take warfarin, keep your intake steady and talk to your clinician before changing it.',
    mercury:    'Higher-mercury fish. Limit if pregnant, breastfeeding, or feeding young children.',
    licorice:   'Real licorice root can raise blood pressure and lower potassium. Avoid regular use with hypertension, heart or kidney disease, or in pregnancy.',
    turmeric:   'Concentrated supplements may interact with blood thinners and gallbladder conditions; culinary amounts are generally fine.',
    sprouts:    'Raw sprouts carry a food-poisoning risk; pregnant or immunocompromised people should eat them cooked.',
    // [v1.1.0] new: kelp/kombu can deliver many times the daily iodine limit in one serving.
    iodine:     'Kelp and kombu can be extremely high in iodine. Eat in small amounts; check with your clinician if you have thyroid disease.',
    caffeine:   'Contains caffeine — mind total daily intake, especially if pregnant, sensitive to caffeine, or eating late in the day.'
  };

  // Preventable illnesses, mapped to the defense systems that guard against them.
  const ILLNESSES = [
    {
      id: 'cancer', name: 'Cancer', icon: '🎗️', systems: ['A', 'D', 'I', 'M', 'R'],
      summary: 'Tumors need new blood vessels to grow beyond a tiny size, arise from DNA damage, and escape immune surveillance. All five defenses are involved.',
      keyFoods: [
        ['tomatoes', 'Cooked tomato lycopene is linked to lower prostate-cancer risk.'],
        ['soybeans', 'Soy foods are associated with better breast-cancer outcomes.'],
        ['green-tea', 'EGCG restrains tumor vessel growth in lab studies.'],
        ['broccoli', 'Sulforaphane supports DNA repair and detox enzymes.'],
        ['button-mushrooms', 'Mushroom eating is linked to lower breast-cancer risk.'],
        ['walnuts', 'Nut intake is linked to better colon-cancer survival.'],
        ['evoo', 'Polyphenols touch all five defenses.']
      ],
      habits: ['Don\'t smoke; limit alcohol', 'Keep up with recommended screenings', 'Limit processed and charred red meat', 'Stay active and keep a healthy weight']
    },
    {
      id: 'heart', name: 'Heart disease', icon: '❤️', systems: ['A', 'R', 'M', 'D'],
      summary: 'Healthy vessel growth builds natural bypasses around blockages, stem cells repair heart muscle, and gut bacteria influence cholesterol and the artery-clogging metabolite TMAO.',
      keyFoods: [
        ['evoo', 'Central to Mediterranean-diet heart benefits.'],
        ['walnuts', 'Linked to lower LDL cholesterol and cardiovascular risk.'],
        ['salmon', 'Marine omega-3s support vessel and heart health.'],
        ['dark-chocolate', 'Cocoa flavanols improve vessel function and stem-cell levels.'],
        ['oats', 'Beta-glucan fibre helps lower cholesterol.'],
        ['black-beans', 'Legume fibre feeds bacteria that make protective short-chain fats.']
      ],
      habits: ['Know your blood pressure, cholesterol and blood sugar', 'Aim for 150 minutes of activity a week', 'Don\'t smoke', 'Prioritise sleep and stress management']
    },
    {
      id: 'stroke', name: 'Stroke', icon: '🧠', systems: ['A', 'R', 'D'],
      summary: 'Stroke recovery depends on new vessel growth and stem-cell repair in the brain, while DNA protection slows vessel aging.',
      keyFoods: [
        ['green-tea', 'Regular tea drinking is linked to lower stroke risk.'],
        ['evoo', 'Associated with fewer strokes in Mediterranean-diet trials.'],
        ['salmon', 'Omega-3 fish intake is linked to lower stroke risk.'],
        ['blueberries', 'Anthocyanins support vessel function.'],
        ['spinach', 'Leafy greens support healthy arteries.']
      ],
      habits: ['Control blood pressure — the biggest modifiable risk', 'Treat atrial fibrillation if present', 'Limit salt', 'Don\'t smoke']
    },
    {
      id: 'diabetes', name: 'Type 2 diabetes', icon: '🩺', systems: ['M', 'A', 'R'],
      summary: 'Gut bacteria shape insulin sensitivity; diabetes damages vessels (eyes, feet, kidneys) and impairs stem-cell repair.',
      keyFoods: [
        ['coffee', 'Coffee drinking is linked to lower diabetes risk.'],
        ['lentils', 'Legumes blunt blood-sugar spikes and feed gut bacteria.'],
        ['whole-grains', 'Whole grains are linked to lower diabetes risk.'],
        ['blueberries', 'Berries are linked to improved insulin sensitivity.'],
        ['almonds', 'Nuts help steady post-meal blood sugar.'],
        ['cocoa', 'Flavanols support vessel repair.']
      ],
      habits: ['Keep a healthy waistline', 'Walk after meals', 'Cut sugary drinks', 'Get your HbA1c checked if at risk']
    },
    {
      id: 'obesity', name: 'Obesity', icon: '⚖️', systems: ['A', 'M'],
      summary: 'Fat tissue needs new blood vessels to expand, and gut-bacteria patterns influence how many calories you harvest and how hungry you feel.',
      keyFoods: [
        ['green-tea', 'EGCG is studied for restraining fat-tissue vessel growth.'],
        ['kimchi', 'Fermented foods diversify the microbiome.'],
        ['chickpeas', 'Fibre and protein improve fullness.'],
        ['pomegranate', 'Polyphenols feed Akkermansia, a "lean" gut species.'],
        ['oats', 'Fibre supports fullness and gut bacteria.']
      ],
      habits: ['Prefer whole foods over ultra-processed', 'Sleep 7–9 hours', 'Build regular movement into the day']
    },
    {
      id: 'dementia', name: "Alzheimer's & dementia", icon: '🧩', systems: ['A', 'R', 'D', 'M'],
      summary: 'Healthy brain circulation, neuron repair and DNA protection all slow cognitive decline; the gut–brain axis also plays a role.',
      keyFoods: [
        ['blueberries', 'Berry intake is linked to slower cognitive aging.'],
        ['walnuts', 'Nuts are part of brain-protective MIND-style diets.'],
        ['salmon', 'Fish omega-3s support brain structure.'],
        ['evoo', 'A cornerstone of brain-healthy eating patterns.'],
        ['lions-mane', 'Studied for nerve-growth-factor activity.'],
        ['green-tea', 'Tea drinking is linked to better cognitive health.']
      ],
      habits: ['Treat high blood pressure and hearing loss', 'Stay socially and mentally active', 'Exercise regularly', 'Protect sleep']
    },
    {
      id: 'vision', name: 'Vision loss (AMD & diabetic eye disease)', icon: '👁️', systems: ['A', 'D'],
      summary: 'Abnormal vessel growth in the retina drives wet macular degeneration and diabetic retinopathy; oxidative damage accelerates eye aging.',
      keyFoods: [
        ['kale', 'Lutein and zeaxanthin concentrate in the macula.'],
        ['spinach', 'Leafy greens are linked to lower AMD risk.'],
        ['salmon', 'Fish intake is linked to lower AMD risk.'],
        ['goji-berries', 'Rich in zeaxanthin.'],
        ['tomatoes', 'Carotenoids support retinal health.']
      ],
      habits: ['Get regular dilated eye exams', 'Wear UV-protective sunglasses', 'Don\'t smoke', 'Control blood sugar']
    },
    {
      id: 'autoimmune', name: 'Autoimmune disease', icon: '🔥', systems: ['I', 'M'],
      summary: 'In autoimmunity, the immune system attacks your own tissues; gut bacteria strongly influence how inflamed or tolerant the immune system is.',
      keyFoods: [
        ['sauerkraut', 'Fermented foods are linked to lower inflammatory markers.'],
        ['evoo', 'Polyphenols calm inflammatory signalling.'],
        ['salmon', 'Omega-3s help resolve inflammation.'],
        ['turmeric', 'Curcumin is studied in inflammatory joint disease.'],
        ['blueberries', 'Anthocyanins have anti-inflammatory effects.']
      ],
      habits: ['Work with your specialist — food complements treatment', 'Track which foods coincide with flares', 'Manage stress and sleep']
    },
    {
      id: 'infection', name: 'Colds, flu & infections', icon: '🤧', systems: ['I', 'M'],
      summary: 'A well-supported immune system clears viruses and bacteria efficiently; most immune cells live alongside the gut microbiome.',
      keyFoods: [
        ['shiitake', 'Mushroom beta-glucans activate immune cells.'],
        ['broccoli-sprouts', 'Sulforaphane is studied for antiviral immune responses.'],
        ['garlic', 'Aged garlic is linked to milder colds.'],
        ['kiwifruit', 'Vitamin C and immune-supporting compounds.'],
        ['yogurt', 'Live cultures support gut immunity.']
      ],
      habits: ['Stay up to date with vaccinations', 'Wash hands', 'Sleep well — short sleep weakens immunity']
    },
    {
      id: 'gut', name: 'Digestive disorders (IBS, IBD, colon health)', icon: '🫃', systems: ['M', 'I'],
      summary: 'A diverse microbiome protects the gut lining, trains immune tolerance and produces butyrate, which nourishes colon cells.',
      keyFoods: [
        ['kimchi', 'Fermented vegetables add live bacteria.'],
        ['kefir', 'Fermented dairy diversifies gut species.'],
        ['artichokes', 'Inulin is a classic prebiotic.'],
        ['chicory', 'One of the richest inulin sources.'],
        ['lentils', 'Legume fibre fuels butyrate production.'],
        ['sourdough', 'Often better tolerated than other breads.']
      ],
      habits: ['Increase fibre gradually', 'Get colon-cancer screening on schedule', 'See a clinician for bleeding, weight loss or persistent symptoms']
    },
    {
      id: 'mood', name: 'Low mood & anxiety (gut–brain)', icon: '🙂', systems: ['M'],
      summary: 'Gut bacteria produce signalling molecules that reach the brain. Diet can support — not replace — mental-health care.',
      keyFoods: [
        ['yogurt', 'Live cultures support the gut–brain axis.'],
        ['evoo', 'Mediterranean-style eating is linked to better mood.'],
        ['salmon', 'Omega-3s support brain function.'],
        ['dark-chocolate', 'Cocoa flavanols are linked to improved mood.'],
        ['chickpeas', 'Fibre feeds bacteria that make short-chain fats.']
      ],
      habits: ['Reach out to a professional or someone you trust if you\'re struggling', 'Move daily, ideally outdoors', 'Keep a regular sleep schedule']
    },
    {
      id: 'aging', name: 'Premature aging', icon: '⏳', systems: ['D', 'R'],
      summary: 'Telomere shortening and accumulated DNA damage drive cellular aging; stem cells maintain tissues over time.',
      keyFoods: [
        ['green-tea', 'Tea drinking is linked to longer telomeres.'],
        ['coffee', 'Coffee is linked to longer telomeres and DNA protection.'],
        ['kiwifruit', 'Studied for protecting DNA from oxidative damage.'],
        ['salmon', 'Omega-3s are linked to slower telomere shortening.'],
        ['walnuts', 'Nuts are linked to longer telomeres.']
      ],
      habits: ['Use sunscreen', 'Don\'t smoke', 'Exercise — it\'s linked to longer telomeres', 'Manage chronic stress']
    },
    {
      id: 'circulation', name: 'Poor circulation & slow wound healing', icon: '🩹', systems: ['A', 'R'],
      summary: 'Wounds, diabetic ulcers and leg-artery disease need new vessels and stem cells to heal.',
      keyFoods: [
        ['cocoa', 'High-flavanol cocoa increased circulating stem cells in a clinical study.'],
        ['black-tea', 'Linked to improved vessel-lining and stem-cell function.'],
        ['dark-chocolate', 'Flavanols support vessel function.'],
        ['salmon', 'Omega-3s support stem-cell repair.'],
        ['evoo', 'Supports healthy vessel lining.']
      ],
      habits: ['Check feet daily if you have diabetes', 'Walk regularly to build collateral circulation', 'Don\'t smoke']
    }
  ];

  // [v1.2.0] Grocery aisles (category default + per-food overrides).
  const AISLES = {
    produce:  { name: 'Produce',               icon: '🥬' },
    bakery:   { name: 'Bakery',                icon: '🍞' },
    seafood:  { name: 'Seafood counter',       icon: '🐟' },
    meat:     { name: 'Meat & poultry',        icon: '🍗' },
    dairy:    { name: 'Dairy & refrigerated',  icon: '🧀' },
    pantry:   { name: 'Pantry & bulk',         icon: '🫙' },
    spices:   { name: 'Spices & tea',          icon: '🧂' },
    drinks:   { name: 'Beverages',             icon: '🧃' },
    sweets:   { name: 'Treats',                icon: '🍫' }
  };
  const AISLE_ORDER = ['produce', 'bakery', 'seafood', 'meat', 'dairy', 'pantry', 'spices', 'drinks', 'sweets'];
  const CATEGORY_AISLE = {
    fruit: 'produce', veg: 'produce', mushroom: 'produce', legume: 'pantry', nut: 'pantry', grain: 'pantry',
    seafood: 'seafood', meat: 'meat', dairy: 'dairy', ferment: 'dairy', oil: 'pantry', spice: 'spices',
    drink: 'drinks', sweet: 'sweets'
  };
  const AISLE_OVERRIDE = {
    tofu: 'dairy', tempeh: 'dairy', miso: 'dairy', natto: 'dairy', 'soy-milk': 'drinks', soybeans: 'produce',
    sourdough: 'bakery', pumpernickel: 'bakery', 'rye-bread': 'bakery',
    basil: 'produce', parsley: 'produce', rosemary: 'produce', thyme: 'produce', oregano: 'produce', peppermint: 'produce', ginger: 'produce',
    olives: 'pantry', capers: 'pantry', seaweed: 'pantry', 'goji-berries': 'pantry', 'dried-plums': 'pantry',
    'pomegranate-juice': 'drinks', kombucha: 'drinks', 'green-tea': 'spices', 'black-tea': 'spices', chamomile: 'spices', cocoa: 'pantry'
  };
  // Plant foods for the weekly "30 plants" variety goal (everything except animal categories).
  const ANIMAL_CATS = { seafood: 1, meat: 1, dairy: 1 };

  const CAT_SET = new Set(Object.keys(CATEGORIES));
  const SYS_RE = /^[ARMDI]{1,5}$/;
  const ID_RE = /^[a-z0-9-]{1,40}$/;
  const str = function (v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; };

  /** Deep-clone + overlay translated strings. Locale is untrusted-ish (our own file) but still type-checked. */
  function localized(base, loc) {
    const L = loc && typeof loc === 'object' ? loc : {};
    const pick = function (obj, key, field) { const o = L[obj] && L[obj][key]; return o && typeof o[field] === 'string' ? o[field] : null; };
    const systems = {};
    Object.keys(SYSTEMS).forEach(function (k) {
      const s = SYSTEMS[k], o = (L.systems && L.systems[k]) || {};
      systems[k] = Object.freeze({
        id: s.id, icon: s.icon, color: s.color,
        name: str(o.name, 60) || s.name, short: str(o.short, 60) || s.short,
        desc: str(o.desc, 600) || s.desc, foodRole: str(o.foodRole, 600) || s.foodRole,
        tooMuch: Object.freeze(Array.isArray(o.tooMuch) && o.tooMuch.length === s.tooMuch.length ? o.tooMuch.map(function (x) { return str(x, 120); }) : s.tooMuch.slice()),
        tooLittle: Object.freeze(Array.isArray(o.tooLittle) && o.tooLittle.length === s.tooLittle.length ? o.tooLittle.map(function (x) { return str(x, 120); }) : s.tooLittle.slice())
      });
    });
    const mapNames = function (src, key) {
      const out = {};
      Object.keys(src).forEach(function (k) {
        const tr = L[key] && typeof L[key][k] === 'string' ? str(L[key][k], 60) : '';
        out[k] = Object.freeze(Object.assign({}, src[k], { name: tr || src[k].name }));
      });
      return out;
    };
    const occasions = OCCASIONS.map(function (o) {
      const tr = L.occasions && typeof L.occasions[o.id] === 'string' ? str(L.occasions[o.id], 40) : '';
      return Object.freeze(Object.assign({}, o, { name: tr || o.name }));
    });
    const cautions = {};
    Object.keys(CAUTIONS).forEach(function (k) { cautions[k] = (L.cautions && str(L.cautions[k], 400)) || CAUTIONS[k]; });
    const illnesses = ILLNESSES.map(function (ill) {
      const o = (L.illnesses && L.illnesses[ill.id]) || {};
      const notes = Array.isArray(o.keyNotes) && o.keyNotes.length === ill.keyFoods.length ? o.keyNotes : null;
      return Object.freeze({
        id: ill.id, icon: ill.icon, systems: Object.freeze(ill.systems.slice()),
        name: str(o.name, 80) || ill.name, nameEn: ill.name, summary: str(o.summary, 600) || ill.summary,
        keyFoods: Object.freeze(ill.keyFoods.map(function (kf, i) { return Object.freeze([kf[0], notes ? str(notes[i], 200) : kf[1]]); })),
        habits: Object.freeze(Array.isArray(o.habits) && o.habits.length === ill.habits.length ? o.habits.map(function (x) { return str(x, 200); }) : ill.habits.slice())
      });
    });
    return { systems: systems, categories: mapNames(CATEGORIES, 'categories'), aisles: mapNames(AISLES, 'aisles'), occasions: occasions, cautions: cautions, illnesses: illnesses, pick: pick, L: L };
  }

  /**
   * [v1.2.0] Build the frozen dataset from the externally loaded JSON files
   * (food list and recipes are fetched on demand and cached by the service
   * worker), optionally overlaid with a locale file. Validates every row so
   * a corrupted/edited JSON file can't inject bad ids or break the UI.
   */
  function build(foodsJson, recipesJson, locale) {
    if (!foodsJson || !Array.isArray(foodsJson.rows)) throw new Error('foods data missing');
    const loc = localized(null, locale);
    const seen = new Set();
    const foods = [];
    foodsJson.rows.forEach(function (r) {
      if (!Array.isArray(r) || !ID_RE.test(r[0]) || seen.has(r[0]) || !CAT_SET.has(r[2]) || !SYS_RE.test(r[3])) return;
      seen.add(r[0]);
      const tr = loc.L.foods && Array.isArray(loc.L.foods[r[0]]) ? loc.L.foods[r[0]] : null;
      const sys = Array.from(new Set(r[3].split('')));
      foods.push(Object.freeze({
        id: r[0], nameEn: str(r[1], 80), name: (tr && str(tr[0], 80)) || str(r[1], 80), cat: r[2],
        sys: Object.freeze(sys),
        note: (tr && str(tr[1], 400)) || str(r[4], 400),
        cautions: Object.freeze((Array.isArray(r[5]) ? r[5] : []).filter(function (c) { return Object.prototype.hasOwnProperty.call(CAUTIONS, c); })),
        aliases: Object.freeze((Array.isArray(r[6]) ? r[6] : []).filter(function (a) { return typeof a === 'string'; }).map(function (a) { return a.slice(0, 40); })),
        aisle: AISLE_OVERRIDE[r[0]] || CATEGORY_AISLE[r[2]],
        plant: !ANIMAL_CATS[r[2]]
      }));
    });
    const recipes = [];
    const rl = recipesJson && Array.isArray(recipesJson.recipes) ? recipesJson.recipes : [];
    rl.forEach(function (x) {
      if (!x || !ID_RE.test(x.id) || !Array.isArray(x.ingredients)) return;
      const ing = x.ingredients.filter(function (id) { return seen.has(id); });
      if (ing.length < 2) return;
      const tr = loc.L.recipes && Array.isArray(loc.L.recipes[x.id]) ? loc.L.recipes[x.id] : null;
      const steps = (tr && Array.isArray(tr[1]) ? tr[1] : (Array.isArray(x.steps) ? x.steps : [])).slice(0, 8).map(function (s) { return str(s, 300); });
      recipes.push(Object.freeze({
        id: x.id, name: (tr && str(tr[0], 80)) || str(x.name, 80),
        occ: Object.freeze((Array.isArray(x.occ) ? x.occ : []).filter(function (o) { return ['b', 's1', 'l', 's2', 'd'].indexOf(o) !== -1; })),
        minutes: Math.max(0, Math.min(600, Number(x.minutes) || 0)),
        ingredients: Object.freeze(ing), steps: Object.freeze(steps)
      }));
    });
    return Object.freeze({
      VERSION: '1.10.0',
      SYSTEMS: Object.freeze(loc.systems),
      SYSTEM_ORDER: Object.freeze(['A', 'R', 'M', 'D', 'I']),
      CATEGORIES: Object.freeze(loc.categories),
      OCCASIONS: Object.freeze(loc.occasions),
      CATEGORY_FIT: Object.freeze(CATEGORY_FIT),
      CAUTIONS: Object.freeze(loc.cautions),
      AISLES: Object.freeze(loc.aisles),
      AISLE_ORDER: Object.freeze(AISLE_ORDER),
      FOODS: Object.freeze(foods),
      ILLNESSES: Object.freeze(loc.illnesses),
      RECIPES: Object.freeze(recipes)
    });
  }

  root.E2B_DATA_FACTORY = Object.freeze({ build: build });
})(typeof window !== 'undefined' ? window : globalThis);
