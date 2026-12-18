// Propose high-confidence DICT_STR → existing-category placements.
// Uses finite authoritative/corpora lists (ISO countries, metals, dariusk/corpora, …).
// Low-confidence / unmapped leftovers stay out of this list for later review (after KH-8).

const {
  autoTags,
  isLowQuality,
  isPlayableWord,
  norm,
  parseWordsPayload,
} = require('./dictionaryExpand');

const CORPORA_BASE = 'https://raw.githubusercontent.com/dariusk/corpora/master/data';

function tok(s) {
  return norm(String(s == null ? '' : s).replace(/[^a-zA-Z]/g, ''));
}

function addTokens(set, values) {
  if (values == null) return;
  if (typeof values === 'string') {
    const t = tok(values);
    if (isPlayableWord(t)) set.add(t);
    return;
  }
  const list = Array.isArray(values) ? values : Object.values(values);
  for (const v of list) {
    if (v && typeof v === 'object') {
      addTokens(set, v.name || v.color || v.city || v.breed || v.members || Object.values(v));
      continue;
    }
    addTokens(set, v);
  }
}

async function loadJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`fetch ${url} failed: ${res.status}`);
  return res.json();
}

async function loadIsoCountries() {
  const res = await fetch(
    'https://raw.githubusercontent.com/lukes/ISO-3166-Countries-with-Regional-Codes/master/all/all.csv'
  );
  if (!res.ok) throw new Error(`ISO countries fetch failed: ${res.status}`);
  const text = await res.text();
  const out = new Set();
  for (const line of text.trim().split('\n').slice(1)) {
    const name = line.split(',')[0];
    const t = tok(name);
    if (isPlayableWord(t) && t !== 'antarctica') out.add(t);
  }
  return out;
}

async function loadPeriodicMetals() {
  const res = await fetch(
    'https://raw.githubusercontent.com/Bowserinator/Periodic-Table-JSON/master/PeriodicTableJSON.json'
  );
  if (!res.ok) throw new Error(`periodic table fetch failed: ${res.status}`);
  const body = await res.json();
  const out = new Set();
  for (const e of body.elements || []) {
    const c = String(e.category || '').toLowerCase();
    if (c.includes('nonmetal') || c.includes('noble gas') || c.includes('unknown')) continue;
    if (c.includes('metalloid') && !/\bmetal\b/.test(c.replace('metalloid', ''))) continue;
    if (c.includes('metal') || c === 'lanthanide' || c === 'actinide') {
      const t = tok(e.name);
      if (isPlayableWord(t)) out.add(t);
    }
  }
  return out;
}

async function buildHighConfidenceRules() {
  const [
    countries,
    periodicMetals,
    layMetals,
    dogs,
    cats,
    horses,
    donkeys,
    ponies,
    rabbits,
    dinosaurs,
    colors,
    fruits,
    vegetables,
    herbsSpices,
    gems,
    fabrics,
    instruments,
    rivers,
    usCities,
    englishTowns,
    oceans,
    fish,
    shellfish,
    breadsPastries,
    pizzaToppings,
    condiments,
    sandwiches,
    tea,
    beerStyles,
    birdsNa,
    sports,
    occupations,
    musicGenres,
  ] = await Promise.all([
    loadIsoCountries(),
    loadPeriodicMetals(),
    loadJson(`${CORPORA_BASE}/materials/layperson-metals.json`),
    loadJson(`${CORPORA_BASE}/animals/dogs.json`),
    loadJson(`${CORPORA_BASE}/animals/cats.json`),
    loadJson(`${CORPORA_BASE}/animals/horses.json`),
    loadJson(`${CORPORA_BASE}/animals/donkeys.json`),
    loadJson(`${CORPORA_BASE}/animals/ponies.json`),
    loadJson(`${CORPORA_BASE}/animals/rabbits.json`),
    loadJson(`${CORPORA_BASE}/animals/dinosaurs.json`),
    loadJson(`${CORPORA_BASE}/colors/crayola.json`),
    loadJson(`${CORPORA_BASE}/foods/fruits.json`),
    loadJson(`${CORPORA_BASE}/foods/vegetables.json`),
    loadJson(`${CORPORA_BASE}/foods/herbs_n_spices.json`),
    loadJson(`${CORPORA_BASE}/materials/gemstones.json`),
    loadJson(`${CORPORA_BASE}/materials/fabrics.json`),
    loadJson(`${CORPORA_BASE}/music/instruments.json`),
    loadJson(`${CORPORA_BASE}/geography/rivers.json`),
    loadJson(`${CORPORA_BASE}/geography/us_cities.json`),
    loadJson(`${CORPORA_BASE}/geography/english_towns_cities.json`),
    loadJson(`${CORPORA_BASE}/geography/oceans.json`),
    loadJson(`${CORPORA_BASE}/foods/fish.json`),
    loadJson(`${CORPORA_BASE}/foods/shellfish.json`),
    loadJson(`${CORPORA_BASE}/foods/breads_and_pastries.json`),
    loadJson(`${CORPORA_BASE}/foods/pizzaToppings.json`),
    loadJson(`${CORPORA_BASE}/foods/condiments.json`),
    loadJson(`${CORPORA_BASE}/foods/sandwiches.json`),
    loadJson(`${CORPORA_BASE}/foods/tea.json`),
    loadJson(`${CORPORA_BASE}/foods/beer_styles.json`),
    loadJson(`${CORPORA_BASE}/animals/birds_north_america.json`),
    loadJson(`${CORPORA_BASE}/sports/sports.json`),
    loadJson(`${CORPORA_BASE}/humans/occupations.json`),
    loadJson(`${CORPORA_BASE}/music/genres.json`),
  ]);

  const metals = new Set(periodicMetals);
  addTokens(metals, layMetals['layperson metals'] || layMetals.metals);

  const dogSet = new Set();
  addTokens(dogSet, dogs.dogs);

  const mammalSet = new Set();
  addTokens(mammalSet, cats.cats || cats);
  addTokens(mammalSet, horses.horses || horses);
  addTokens(mammalSet, donkeys.donkeys || donkeys);
  addTokens(mammalSet, ponies.ponies || ponies);
  addTokens(mammalSet, rabbits.rabbits || rabbits);

  const dinoSet = new Set();
  addTokens(dinoSet, dinosaurs.dinosaurs || dinosaurs);

  const colorSet = new Set();
  addTokens(colorSet, (colors.colors || []).map((c) => c.color || c));

  const fruitSet = new Set();
  addTokens(fruitSet, fruits.fruits);
  const vegSet = new Set();
  addTokens(vegSet, vegetables.vegetables);

  const herbSet = new Set();
  addTokens(herbSet, herbsSpices.herbs);
  const spiceSet = new Set();
  addTokens(spiceSet, herbsSpices.spices);

  const gemSet = new Set();
  addTokens(gemSet, gems.gemstones);
  const fabricSet = new Set();
  addTokens(fabricSet, fabrics.fabrics);

  const instrumentSet = new Set();
  addTokens(instrumentSet, instruments.instruments);

  const riverSet = new Set();
  addTokens(riverSet, (rivers.rivers || []).map((r) => (typeof r === 'string' ? r : r.name)));

  const citySet = new Set();
  for (const c of usCities.cities || []) addTokens(citySet, [c.city || c]);
  addTokens(citySet, englishTowns.cities || englishTowns.towns || englishTowns);

  const waterSet = new Set();
  addTokens(waterSet, oceans.oceans || oceans.seas || oceans);

  const fishSet = new Set();
  addTokens(fishSet, fish.fish);
  addTokens(fishSet, shellfish.fish || shellfish.shellfish);

  const breadSet = new Set();
  addTokens(breadSet, breadsPastries.breads);
  const dessertSet = new Set();
  addTokens(dessertSet, breadsPastries.pastries);

  const pizzaSet = new Set();
  addTokens(pizzaSet, pizzaToppings.pizzaToppings || pizzaToppings.toppings);

  const foodExtra = new Set();
  addTokens(foodExtra, condiments.condiments || condiments);
  addTokens(foodExtra, sandwiches.sandwiches || sandwiches);

  const drinkSet = new Set();
  addTokens(drinkSet, tea.teas || tea.tea || tea);
  addTokens(drinkSet, beerStyles.beers || beerStyles.styles || beerStyles);

  const birdSet = new Set();
  addTokens(birdSet, birdsNa.birds);

  const sportDeny = new Set([
    'club', 'floor', 'guts', 'hoop', 'kyd', 'cutting', 'bowls', 'gaga', 'hiking', 'climbing',
    'drifting', 'juggling', 'backpacking', 'bushwhacking', 'hotbox', 'horseshoe', 'logrolling',
    'blackball', 'cutthroat', 'bagatelle', 'bandy', 'gliding', 'freestyle', 'aerobics', 'bowling',
  ]);
  const sportSet = new Set();
  for (const s of sports.sports || []) {
    const t = tok(s);
    if (isPlayableWord(t) && t.length >= 6 && !sportDeny.has(t)) sportSet.add(t);
  }

  const occupationSet = new Set();
  addTokens(occupationSet, occupations.occupations || occupations.jobs || occupations);

  const entertainmentSet = new Set();
  addTokens(entertainmentSet, musicGenres.genres || musicGenres);

  const planets = new Set(['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']);

  return [
    { why: 'ISO country / territory name', cats: ['country'], set: countries },
    { why: 'metal name', cats: ['metal'], set: metals },
    { why: 'solar system body', cats: ['planet'], set: planets },
    { why: 'dog breed', cats: ['animal', 'dog', 'mammal'], set: dogSet },
    { why: 'mammal (corpora)', cats: ['animal', 'mammal'], set: mammalSet },
    { why: 'dinosaur', cats: ['animal', 'reptile'], set: dinoSet },
    { why: 'color name', cats: ['color'], set: colorSet },
    { why: 'fruit', cats: ['food', 'fruit'], set: fruitSet },
    { why: 'vegetable', cats: ['food', 'vegetable'], set: vegSet },
    { why: 'herb', cats: ['herb'], set: herbSet },
    { why: 'spice', cats: ['spice'], set: spiceSet },
    { why: 'gemstone', cats: ['gem'], set: gemSet },
    { why: 'fabric', cats: ['fabric'], set: fabricSet },
    { why: 'musical instrument', cats: ['entertainment', 'instrument'], set: instrumentSet },
    { why: 'river', cats: ['river'], set: riverSet },
    { why: 'city / town', cats: ['city'], set: citySet },
    { why: 'ocean / sea', cats: ['water'], set: waterSet },
    { why: 'bird', cats: ['animal', 'bird'], set: birdSet },
    { why: 'fish / shellfish', cats: ['animal', 'fish'], set: fishSet },
    { why: 'bread', cats: ['food', 'bread'], set: breadSet },
    { why: 'pastry / dessert', cats: ['food', 'dessert'], set: dessertSet },
    { why: 'pizza topping', cats: ['food', 'pizza topping'], set: pizzaSet },
    { why: 'condiment / sandwich', cats: ['food'], set: foodExtra },
    { why: 'drink (tea / beer)', cats: ['drink'], set: drinkSet },
    { why: 'sport', cats: ['sport'], set: sportSet },
    { why: 'occupation', cats: ['occupation'], set: occupationSet },
    { why: 'music genre', cats: ['entertainment'], set: entertainmentSet },
  ];
}

function parseDictStr(wordsJsText) {
  const m = wordsJsText.match(/var DICT_STR = "([^"]*)"/);
  if (!m) throw new Error('DICT_STR not found');
  return [...new Set(m[1].toLowerCase().split(/\s+/).filter((w) => isPlayableWord(w)))];
}

async function proposeDictStrHighConfidence({ wordsJsText, payload, rules }) {
  const { byWord, banned } = parseWordsPayload(payload);
  const dict = parseDictStr(wordsJsText);
  const missing = dict.filter((w) => !byWord.has(w) && !banned.has(w) && !isLowQuality(w));
  const missingSet = new Set(missing);
  const resolvedRules = rules || (await buildHighConfidenceRules());

  const additions = [];
  const seen = new Set();
  const byWhy = {};
  for (const rule of resolvedRules) {
    let n = 0;
    for (const w of rule.set) {
      if (!missingSet.has(w) || seen.has(w)) continue;
      seen.add(w);
      const playableCats = rule.cats.map(norm);
      additions.push({
        word: w,
        action: 'create',
        categories: [...new Set([...playableCats, ...autoTags(w)])].sort(),
        playableCats,
        why: rule.why,
        source: 'dict_str_high',
      });
      n += 1;
    }
    byWhy[rule.why] = n;
  }

  return {
    counts: { create: additions.length, retag: 0, total: additions.length },
    byWhy,
    additions,
    missingTotal: missing.length,
  };
}

module.exports = {
  CORPORA_BASE,
  tok,
  addTokens,
  buildHighConfidenceRules,
  parseDictStr,
  proposeDictStrHighConfidence,
};
