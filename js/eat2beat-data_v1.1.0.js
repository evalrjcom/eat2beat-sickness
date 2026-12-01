/*!
 * eat2beat-data_v1.1.0.js — Eat2Beat Sickness static dataset (v1.1.0)
 * Foods, health-defense systems, and preventable-illness mappings for
 * Dr. William W. Li's 5x5x5 framework ("Eat to Beat Disease", 2019).
 *
 * Educational compilation. Food -> system tags summarise the book's framework
 * and Dr. Li's public talks; they are not medical advice. All prose is
 * original paraphrase.
 *
 * Row format: [id, name, category, systems, note?, cautions?]
 *   systems  : any of A R M D I  (Angiogenesis, Regeneration, Microbiome,
 *              DNA protection, Immunity)
 *   cautions : array of keys in CAUTIONS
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

  const FOOD_ROWS = [
    // ---------------- Fruits ----------------
    ['apples', 'Apples', 'fruit', 'AMD', 'Peel polyphenols and pectin fibre; whole apples beat juice.'],
    ['apricots', 'Apricots', 'fruit', 'AD'],
    ['avocados', 'Avocados', 'fruit', 'M', 'Fibre and healthy fats that feed gut bacteria.'],
    ['bananas', 'Bananas (slightly green)', 'fruit', 'M', 'Less-ripe bananas carry resistant starch, a prebiotic.'],
    ['black-plums', 'Black plums', 'fruit', 'A'],
    ['black-raspberries', 'Black raspberries', 'fruit', 'ADI', 'Studied for anti-cancer activity in the mouth and gut.'],
    ['blackberries', 'Blackberries', 'fruit', 'AMDI'],
    ['blueberries', 'Blueberries', 'fruit', 'AMDI', 'Anthocyanins linked to immune-cell activity and healthier vessels.'],
    ['cherries', 'Cherries', 'fruit', 'AD'],
    ['cranberries', 'Cranberries', 'fruit', 'AMDI', 'Proanthocyanidins support a healthier gut and urinary tract.'],
    ['dried-plums', 'Dried plums (prunes)', 'fruit', 'AM'],
    ['goji-berries', 'Goji berries', 'fruit', 'ADI'],
    ['grapefruit', 'Grapefruit', 'fruit', 'D', null, ['grapefruit']],
    ['red-grapes', 'Grapes (red / purple)', 'fruit', 'ARD', 'Skins carry resveratrol and other polyphenols.'],
    ['kiwifruit', 'Kiwifruit', 'fruit', 'MDI', 'Studied for protecting DNA from oxidative damage.'],
    ['lemons', 'Lemons', 'fruit', 'DI'],
    ['lychee', 'Lychee', 'fruit', 'AR'],
    ['mango', 'Mango', 'fruit', 'RMD', 'Mangiferin and fibre; linked to a healthier gut lining.'],
    ['nectarines', 'Nectarines', 'fruit', 'A'],
    ['oranges', 'Oranges', 'fruit', 'DI'],
    ['papaya', 'Papaya', 'fruit', 'D'],
    ['peaches', 'Peaches', 'fruit', 'AD'],
    ['pears', 'Pears', 'fruit', 'M'],
    ['plums', 'Plums', 'fruit', 'AD'],
    ['pomegranate', 'Pomegranate', 'fruit', 'AMD', 'Ellagitannins are converted by gut bacteria into protective urolithins.'],
    ['raspberries', 'Raspberries', 'fruit', 'ADI'],
    ['strawberries', 'Strawberries', 'fruit', 'ADI'],
    ['watermelon', 'Watermelon', 'fruit', 'AD', 'A lycopene source like tomatoes.'],

    // ---------------- Vegetables ----------------
    ['artichokes', 'Artichokes', 'veg', 'AM', 'Inulin fibre feeds beneficial gut bacteria.'],
    ['arugula', 'Arugula', 'veg', 'AD'],
    ['asparagus', 'Asparagus', 'veg', 'AM'],
    ['bamboo-shoots', 'Bamboo shoots', 'veg', 'AM'],
    ['bok-choy', 'Bok choy', 'veg', 'AD'],
    ['broccoli', 'Broccoli', 'veg', 'ARMDI', 'A cruciferous "grand slam": sulforaphane supports DNA repair and immune defenses.', ['vitk']],
    ['broccoli-rabe', 'Broccoli rabe', 'veg', 'A', null, ['vitk']],
    ['broccoli-sprouts', 'Broccoli sprouts', 'veg', 'DI', 'Among the richest sources of sulforaphane precursors.', ['sprouts']],
    ['brussels-sprouts', 'Brussels sprouts', 'veg', 'AD', null, ['vitk']],
    ['red-cabbage', 'Cabbage (red)', 'veg', 'MD'],
    ['carrots', 'Carrots', 'veg', 'D'],
    ['cauliflower', 'Cauliflower', 'veg', 'A'],
    ['chicory', 'Chicory', 'veg', 'M', 'Very high in inulin, a classic prebiotic.'],
    ['chili-peppers', 'Chili peppers', 'veg', 'I'],
    ['collard-greens', 'Collard greens', 'veg', 'D', null, ['vitk']],
    ['dandelion-greens', 'Dandelion greens', 'veg', 'M'],
    ['eggplant', 'Eggplant', 'veg', 'A'],
    ['endive', 'Endive', 'veg', 'AM'],
    ['escarole', 'Escarole', 'veg', 'A'],
    ['garlic', 'Garlic', 'veg', 'AMI', 'Aged garlic has been studied for supporting immune cells.'],
    ['jerusalem-artichoke', 'Jerusalem artichoke (sunchoke)', 'veg', 'M'],
    ['jicama', 'Jicama', 'veg', 'M'],
    ['kale', 'Kale', 'veg', 'ADI', null, ['vitk']],
    ['leeks', 'Leeks', 'veg', 'M'],
    ['mustard-greens', 'Mustard greens', 'veg', 'AD', null, ['vitk']],
    ['olives', 'Olives', 'veg', 'AD'],
    ['onions', 'Onions', 'veg', 'AM', 'Quercetin plus prebiotic fibre.'],
    ['purple-potatoes', 'Purple potatoes', 'veg', 'DM', 'Anthocyanins; cooled potatoes add resistant starch.'],
    ['radicchio', 'Radicchio', 'veg', 'A'],
    ['romanesco', 'Romanesco', 'veg', 'A'],
    ['seaweed', 'Seaweed (kelp, kombu, wakame)', 'veg', 'AM', null, ['iodine']], // [v1.1.0] iodine caution added
    ['spinach', 'Spinach', 'veg', 'AD', 'Lutein supports eye health.', ['vitk']],
    ['swiss-chard', 'Swiss chard', 'veg', 'A', null, ['vitk']],
    ['tomatoes', 'Tomatoes', 'veg', 'AMD', 'Cooked tomatoes release more lycopene; studied for lower prostate-cancer risk.'],
    ['cherry-tomatoes', 'Cherry tomatoes', 'veg', 'AD'],
    ['san-marzano-tomatoes', 'San Marzano tomatoes', 'veg', 'AD'],
    ['capers', 'Capers', 'veg', 'A', 'One of the richest quercetin sources.'],
    ['watercress', 'Watercress', 'veg', 'D', null, ['vitk']],

    // ---------------- Mushrooms ----------------
    ['button-mushrooms', 'Button mushrooms', 'mushroom', 'MI', 'Beta-glucans; regular mushroom eating has been linked to lower breast-cancer risk in observational studies.'],
    ['chanterelle', 'Chanterelle mushrooms', 'mushroom', 'I'],
    ['enoki', 'Enoki mushrooms', 'mushroom', 'I'],
    ['lions-mane', "Lion's mane mushrooms", 'mushroom', 'R', 'Studied for nerve-growth-factor activity.'],
    ['maitake', 'Maitake mushrooms', 'mushroom', 'I'],
    ['morels', 'Morel mushrooms', 'mushroom', 'I'],
    ['oyster-mushrooms', 'Oyster mushrooms', 'mushroom', 'I'],
    ['porcini', 'Porcini mushrooms', 'mushroom', 'DI', 'High in ergothioneine, a DNA-protective antioxidant.'],
    ['shiitake', 'Shiitake mushrooms', 'mushroom', 'MI', 'Lentinan beta-glucan is used in some countries alongside cancer care.'],
    ['truffles', 'Truffles', 'mushroom', 'I'],

    // ---------------- Legumes & Soy ----------------
    ['soybeans', 'Soybeans / edamame', 'legume', 'AMDI', 'Soy is one of Dr. Li\'s top angiogenesis foods; in observational studies, soy intake is linked to better breast-cancer outcomes.'],
    ['tofu', 'Tofu', 'legume', 'AD'],
    ['tempeh', 'Tempeh', 'legume', 'AM'],
    ['soy-milk', 'Soy milk', 'legume', 'A'],
    ['miso', 'Miso', 'legume', 'AM'],
    ['natto', 'Natto', 'legume', 'AM', 'Exceptionally rich in vitamin K2.', ['vitk']],
    ['black-beans', 'Black beans', 'legume', 'AM'],
    ['chickpeas', 'Chickpeas', 'legume', 'M'],
    ['kidney-beans', 'Kidney beans', 'legume', 'M'],
    ['lentils', 'Lentils', 'legume', 'M'],
    ['navy-beans', 'Navy beans', 'legume', 'M'],
    ['green-peas', 'Green peas', 'legume', 'M'],
    ['peanuts', 'Peanuts', 'legume', 'A'],

    // ---------------- Nuts & Seeds ----------------
    ['almonds', 'Almonds', 'nut', 'M'],
    ['cashews', 'Cashews', 'nut', 'M'],
    ['chestnuts', 'Chestnuts', 'nut', 'A'],
    ['chia-seeds', 'Chia seeds', 'nut', 'AR'],
    ['flaxseeds', 'Flaxseeds (ground)', 'nut', 'AM'],
    ['hazelnuts', 'Hazelnuts', 'nut', 'D'],
    ['pecans', 'Pecans', 'nut', 'AD'],
    ['pine-nuts', 'Pine nuts', 'nut', 'AR'],
    ['pistachios', 'Pistachios', 'nut', 'AD'],
    ['pumpkin-seeds', 'Pumpkin seeds', 'nut', 'A'],
    ['sesame-seeds', 'Sesame seeds', 'nut', 'A'],
    ['sunflower-seeds', 'Sunflower seeds', 'nut', 'A'],
    ['walnuts', 'Walnuts', 'nut', 'ARMD', 'Plant omega-3s and polyphenols; nut eating is linked to better colon-cancer survival in observational studies.'],

    // ---------------- Grains & Bread ----------------
    ['barley', 'Barley', 'grain', 'M'],
    ['oats', 'Oats', 'grain', 'M', 'Beta-glucan fibre supports gut bacteria and cholesterol.'],
    ['pumpernickel', 'Pumpernickel bread', 'grain', 'M'],
    ['rye-bread', 'Rye bread (whole grain)', 'grain', 'M'],
    ['sourdough', 'Sourdough bread', 'grain', 'M', 'Fermentation pre-digests the flour; the bread feeds gut bacteria.'],
    ['whole-grains', 'Whole grains (brown rice, quinoa, farro)', 'grain', 'M'],
    ['wild-rice', 'Wild rice', 'grain', 'M'],

    // ---------------- Seafood (omega-3 rich) ----------------
    ['anchovies', 'Anchovies', 'seafood', 'ARD'],
    ['arctic-char', 'Arctic char', 'seafood', 'AR'],
    ['bottarga', 'Fish roe (bottarga, salmon roe)', 'seafood', 'AR', 'Among the most concentrated sources of marine omega-3s.'],
    ['clams', 'Clams', 'seafood', 'R'],
    ['hake', 'Hake', 'seafood', 'AR'],
    ['halibut', 'Halibut', 'seafood', 'AR'],
    ['mackerel', 'Mackerel (Atlantic)', 'seafood', 'ARD'],
    ['mullet', 'Mullet (gray / red)', 'seafood', 'AR'],
    ['mussels', 'Mussels', 'seafood', 'AR'],
    ['oysters', 'Oysters', 'seafood', 'AR'],
    ['rainbow-trout', 'Rainbow trout', 'seafood', 'AR'],
    ['redfish', 'Redfish', 'seafood', 'AR'],
    ['salmon', 'Salmon', 'seafood', 'ARD', 'Omega-3s help restrain abnormal vessel growth and support stem-cell repair.'],
    ['sardines', 'Sardines', 'seafood', 'ARD'],
    ['sea-bass', 'Sea bass', 'seafood', 'AR'],
    ['sea-bream', 'Sea bream', 'seafood', 'AR'],
    ['sea-cucumber', 'Sea cucumber', 'seafood', 'A'],
    ['squid-ink', 'Squid ink', 'seafood', 'I'],
    ['swordfish', 'Swordfish', 'seafood', 'AR', null, ['mercury']],
    ['tuna', 'Tuna (bigeye, bluefin, yellowfin)', 'seafood', 'AR', null, ['mercury']],
    ['yellowtail', 'Yellowtail', 'seafood', 'AR'],

    // ---------------- Poultry ----------------
    ['chicken-dark', 'Chicken (dark meat)', 'meat', 'A', 'Dark meat contains vitamin K2, which Dr. Li links to anti-angiogenic effects.'],

    // ---------------- Cheese & Dairy ----------------
    ['camembert', 'Camembert', 'dairy', 'AM'],
    ['cheddar', 'Cheddar', 'dairy', 'M'],
    ['edam', 'Edam', 'dairy', 'A'],
    ['emmenthal', 'Emmenthal', 'dairy', 'A'],
    ['gouda', 'Gouda', 'dairy', 'AM', 'Aged hard cheeses carry vitamin K2.'],
    ['jarlsberg', 'Jarlsberg', 'dairy', 'A'],
    ['muenster', 'Muenster', 'dairy', 'A'],
    ['parmigiano', 'Parmigiano-Reggiano', 'dairy', 'M', 'Aged cheese carrying live-culture bacteria.'],
    ['stilton', 'Stilton', 'dairy', 'A'],
    ['yogurt', 'Yogurt (live cultures)', 'dairy', 'MI'],
    ['kefir', 'Kefir', 'dairy', 'MI'],

    // ---------------- Fermented ----------------
    ['kimchi', 'Kimchi', 'ferment', 'MI', 'Lactobacillus-rich fermented vegetables.'],
    ['sauerkraut', 'Sauerkraut (unpasteurised)', 'ferment', 'MI'],
    ['kombucha', 'Kombucha', 'ferment', 'M'],
    ['pao-cai', 'Pao cai (fermented vegetables)', 'ferment', 'M'],

    // ---------------- Oils ----------------
    ['evoo', 'Extra-virgin olive oil', 'oil', 'ARMDI', 'A "grand slam" food: polyphenols such as hydroxytyrosol touch all five defense systems.'],

    // ---------------- Herbs & Spices ----------------
    ['basil', 'Basil', 'spice', 'A'],
    ['cinnamon', 'Cinnamon', 'spice', 'A'],
    ['ginger', 'Ginger', 'spice', 'AM'],
    ['ginseng', 'Ginseng', 'spice', 'AR'],
    ['licorice-root', 'Licorice root', 'spice', 'AI', null, ['licorice']],
    ['nutmeg', 'Nutmeg', 'spice', 'A'],
    ['oregano', 'Oregano', 'spice', 'A'],
    ['parsley', 'Parsley', 'spice', 'A', null, ['vitk']], // [v1.1.0] among the richest vitamin-K foods — warfarin flag was missing
    ['peppermint', 'Peppermint', 'spice', 'A'],
    ['rosemary', 'Rosemary', 'spice', 'AD'],
    ['saffron', 'Saffron', 'spice', 'D'],
    ['thyme', 'Thyme', 'spice', 'A'],
    ['turmeric', 'Turmeric', 'spice', 'ARDI', 'Curcumin is absorbed better with black pepper and a little fat.', ['turmeric']],

    // ---------------- Beverages ----------------
    ['beer', 'Beer', 'drink', 'AR', null, ['alcohol']],
    ['black-tea', 'Black tea', 'drink', 'RM', 'Studied for improving the function of vessel-lining cells and stem cells.', ['caffeine']],
    ['chamomile', 'Chamomile tea', 'drink', 'A'],
    ['cocoa', 'Cocoa (unsweetened, hot cocoa)', 'drink', 'RM', 'High-flavanol cocoa drunk twice daily roughly doubled circulating stem cells in a clinical study.'],
    ['coffee', 'Coffee', 'drink', 'ARMD', 'Chlorogenic acid; coffee drinking is linked to lower type 2 diabetes and liver-disease risk.', ['caffeine']],
    ['green-tea', 'Green tea', 'drink', 'ARMDI', 'EGCG makes green tea a "grand slam" for all five systems.', ['caffeine']],
    ['pomegranate-juice', 'Pomegranate juice', 'drink', 'AD'],
    ['red-wine', 'Red wine', 'drink', 'ARMD', null, ['alcohol']],

    // ---------------- Sweets ----------------
    ['dark-chocolate', 'Dark chocolate (70%+ cacao)', 'sweet', 'ARMDI', 'Cocoa flavanols are linked to stem-cell mobilisation and healthier vessels — keep portions small.']
  ];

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

  // ---------------- Build frozen, indexed structures ----------------
  const FOODS = FOOD_ROWS.map(function (r) {
    return Object.freeze({
      id: r[0], name: r[1], cat: r[2],
      sys: Object.freeze(r[3].split('')),
      note: r[4] || '',
      cautions: Object.freeze((r[5] || []).slice())
    });
  });

  root.E2B_DATA = Object.freeze({
    VERSION: '1.1.0',
    SYSTEMS: Object.freeze(SYSTEMS),
    SYSTEM_ORDER: Object.freeze(['A', 'R', 'M', 'D', 'I']),
    CATEGORIES: Object.freeze(CATEGORIES),
    OCCASIONS: Object.freeze(OCCASIONS),
    CATEGORY_FIT: Object.freeze(CATEGORY_FIT),
    CAUTIONS: Object.freeze(CAUTIONS),
    FOODS: Object.freeze(FOODS),
    ILLNESSES: Object.freeze(ILLNESSES)
  });
})(typeof window !== 'undefined' ? window : globalThis);
