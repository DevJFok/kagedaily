// Assign playable Entendre/Staircase categories from Princeton WordNet 3.1
// (wordnet-db dict files). Existing live category ids only — no new categories.
// Judgment: noun lex file + hypernym prototypes; multi-tag when clear; skip sci junk.

const fs = require('fs');
const path = require('path');
const { norm, isPlayableWord, qualityScore, isLowQuality } = require('./dictionaryExpand');

// WordNet noun lexicographer file numbers (3.1).
const NOUN_LEX = {
  ANIMAL: 5,
  ARTIFACT: 6,
  BODY: 8,
  FOOD: 13,
  LOCATION: 15,
  PERSON: 18,
  PHENOMENON: 19,
  PLANT: 20,
  SHAPE: 25,
  SUBSTANCE: 27,
  TIME: 28,
  ACT: 4,
};

const PROTO_LEMMAS = {
  bird: 'bird',
  dog: 'dog',
  fish: 'fish',
  insect: 'insect',
  mammal: 'mammal',
  reptile: 'reptile',
  tree: 'tree',
  flower: 'flower',
  fruit: 'fruit',
  vegetable: 'vegetable',
  meat: 'meat',
  bread: 'bread',
  cheese: 'cheese',
  candy: 'candy',
  dessert: 'dessert',
  beverage: 'drink',
  furniture: 'furniture',
  clothing: 'clothing',
  garment: 'clothing',
  weapon: 'weapon',
  tool: 'tool',
  // Note: do not map WordNet "implement" or botanical "herb" prototypes —
  // both are too broad (almost every plant hangs under herb; many artifacts under implement).
  vehicle: 'vehicle',
  boat: 'boat',
  ship: 'ship',
  airplane: 'aircraft',
  aircraft: 'aircraft',
  car: 'car',
  automobile: 'car',
  shoe: 'shoe',
  hat: 'hat',
  utensil: 'kitchen utensil',
  metal: 'metal',
  gemstone: 'gem',
  fabric: 'fabric',
  cloth: 'fabric',
  spice: 'spice',
  city: 'city',
  country: 'country',
  river: 'river',
  mountain: 'mountain',
  planet: 'planet',
  weather: 'weather',
  sport: 'sport',
  dance: 'dance',
  dancing: 'dance',
  ballroomdancing: 'dance',
  lake: 'water',
  ocean: 'water',
  sea: 'water',
  // Musical instrument device synset (not the broad "instrument" tool sense).
  musicalinstrument: 'instrument',
};

const DUAL_TAGS = {
  bird: ['animal'],
  dog: ['animal', 'mammal'],
  fish: ['animal'],
  insect: ['animal'],
  mammal: ['animal'],
  reptile: ['animal'],
  fruit: ['food'],
  vegetable: ['food'],
  meat: ['food'],
  bread: ['food'],
  cheese: ['food'],
  candy: ['food'],
  dessert: ['food'],
  flower: ['plants'],
  tree: ['plants'],
  boat: ['vehicle'],
  ship: ['vehicle'],
  aircraft: ['vehicle'],
  car: ['vehicle'],
  instrument: ['entertainment'],
};

const ARTIFACT_CATS = new Set([
  'furniture', 'clothing', 'weapon', 'tool', 'vehicle', 'boat', 'ship',
  'aircraft', 'car', 'shoe', 'hat', 'kitchen utensil', 'fabric', 'instrument',
]);
const LOCATION_CATS = new Set(['city', 'country', 'river', 'mountain', 'planet', 'water']);
const SUBSTANCE_CATS = new Set(['metal', 'gem', 'fabric', 'spice']);
const FOOD_SUB = new Set(['fruit', 'vegetable', 'meat', 'bread', 'cheese', 'candy', 'dessert', 'drink']);
const ANIMAL_SUB = new Set(['bird', 'dog', 'fish', 'insect', 'mammal', 'reptile']);
const PLANT_SUB = new Set(['tree', 'flower', 'spice', 'fruit', 'vegetable']);
const ACT_CATS = new Set(['sport', 'dance']);

// Taxonomic / obscure senses — skip the worst plant/animal sci senses.
// Broader "genus X" wording is allowed (fine-tune later); prefer common lemmas via ranking.
const SCI_GLOSS = /\b(type genus|extinct|bacterium|bacteria|virus|chromosome|enzyme|hormone|isotope)\b/i;
// Biographical proper-noun glosses (born/died years) — not playable occupations.
const BIO_GLOSS = /\([12][0-9]{3}\s*[-–]|\bborn\b|\bdied\b|\bmyth(?:ology|ical)?\b|\blegendary\b/i;

function parseIndex(filePath) {
  const map = new Map();
  for (const line of fs.readFileSync(filePath, 'utf8').split('\n')) {
    if (!line || line.startsWith(' ')) continue;
    const p = line.split(/\s+/);
    const lemma = p[0].replace(/_/g, '');
    if (!/^[a-z]+$/.test(lemma)) continue;
    const synCnt = parseInt(p[2], 10);
    const pCnt = parseInt(p[3], 10);
    const offsetsStart = 4 + pCnt + 2;
    map.set(lemma, p.slice(offsetsStart, offsetsStart + synCnt));
  }
  return map;
}

function parseData(filePath) {
  const map = new Map();
  for (const line of fs.readFileSync(filePath, 'utf8').split('\n')) {
    if (!line || line.startsWith(' ')) continue;
    const bar = line.indexOf(' | ');
    const meta = bar >= 0 ? line.slice(0, bar) : line;
    const gloss = bar >= 0 ? line.slice(bar + 3).trim() : '';
    const p = meta.trim().split(/\s+/);
    const offset = p[0];
    const lex = parseInt(p[1], 10);
    const wCnt = parseInt(p[3], 16);
    const words = [];
    let i = 4;
    for (let w = 0; w < wCnt; w++) {
      words.push(p[i].replace(/_/g, '').toLowerCase());
      i += 2;
    }
    const pCnt = parseInt(p[i], 10);
    i += 1;
    const hypernyms = [];
    for (let k = 0; k < pCnt; k++) {
      const sym = p[i];
      const target = p[i + 1];
      if (sym === '@' || sym === '@i') hypernyms.push(target);
      i += 4;
    }
    map.set(offset, { lex, words, hypernyms, gloss });
  }
  return map;
}

function ancestors(data, offset, maxDepth = 14) {
  const out = [];
  const seen = new Set();
  let cur = [offset];
  for (let d = 0; d < maxDepth && cur.length; d++) {
    const next = [];
    for (const o of cur) {
      if (seen.has(o)) continue;
      seen.add(o);
      out.push(o);
      const s = data.get(o);
      if (!s) continue;
      for (const h of s.hypernyms) next.push(h);
    }
    cur = next;
  }
  return out;
}

function loadWordnet(dictDir) {
  const dir = path.resolve(dictDir);
  const indexNoun = parseIndex(path.join(dir, 'index.noun'));
  const indexAdj = parseIndex(path.join(dir, 'index.adj'));
  const indexVerb = parseIndex(path.join(dir, 'index.verb'));
  const dataNoun = parseData(path.join(dir, 'data.noun'));
  const dataAdj = parseData(path.join(dir, 'data.adj'));

  const primaryNoun = (lemma) => (indexNoun.get(lemma) || [])[0] || null;
  const protoOffsets = new Map();
  for (const [lemma, cat] of Object.entries(PROTO_LEMMAS)) {
    const o = primaryNoun(lemma);
    if (o) protoOffsets.set(o, cat);
  }
  // Broad-pass talking prototypes (speech-related hypernyms).
  for (const lemma of ['speech', 'utterance', 'saying', 'language']) {
    const o = primaryNoun(lemma);
    if (o) protoOffsets.set(o, 'talking');
  }

  const occRoots = new Set([
    primaryNoun('worker'),
    primaryNoun('skilledworker'),
    primaryNoun('professional'),
  ].filter(Boolean));

  const colorSeeds = new Set();
  for (const c of ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'black', 'white', 'brown', 'pink', 'gray', 'grey']) {
    const offs = indexAdj.get(c) || [];
    if (offs[0]) colorSeeds.add(offs[0]);
  }

  return {
    dictDir: dir,
    indexNoun,
    indexAdj,
    indexVerb,
    dataNoun,
    dataAdj,
    protoOffsets,
    occRoots,
    colorSeeds,
  };
}

function protoHits(wn, offset) {
  const hit = [];
  for (const a of ancestors(wn.dataNoun, offset)) {
    if (wn.protoOffsets.has(a)) hit.push(wn.protoOffsets.get(a));
  }
  return [...new Set(hit)];
}

function assignCategories(wn, lemma, { liveCategories } = {}) {
  const w = norm(lemma);
  if (!isPlayableWord(w) || isLowQuality(w)) return null;

  const cats = new Set();
  const whys = [];
  const live = liveCategories ? new Set([...liveCategories].map(norm)) : null;

  const nounOffs = wn.indexNoun.get(w) || [];
  for (let si = 0; si < Math.min(3, nounOffs.length); si++) {
    const o = nounOffs[si];
    const s = wn.dataNoun.get(o);
    if (!s) continue;

    if ((s.lex === NOUN_LEX.ANIMAL || s.lex === NOUN_LEX.PLANT) && SCI_GLOSS.test(s.gloss)) {
      continue;
    }
    if (s.lex === NOUN_LEX.PERSON && BIO_GLOSS.test(s.gloss)) {
      continue;
    }

    const hit = protoHits(wn, o);
    const add = (list, why) => {
      for (const c of list) cats.add(c);
      whys.push(why);
    };

    if (s.lex === NOUN_LEX.ANIMAL) {
      add(['animal', ...hit.filter((h) => ANIMAL_SUB.has(h))], 'wn.animal');
    } else if (s.lex === NOUN_LEX.BODY) {
      add(['body part'], 'wn.body');
    } else if (s.lex === NOUN_LEX.FOOD) {
      add(['food', ...hit.filter((h) => FOOD_SUB.has(h))], 'wn.food');
    } else if (s.lex === NOUN_LEX.PLANT) {
      add(['plants', ...hit.filter((h) => PLANT_SUB.has(h))], 'wn.plant');
    } else if (s.lex === NOUN_LEX.SHAPE) {
      add(['shape'], 'wn.shape');
    } else if (s.lex === NOUN_LEX.ARTIFACT) {
      const art = hit.filter((h) => ARTIFACT_CATS.has(h));
      if (art.length) add(art, 'wn.artifact');
      else if (/\b(tool|implement|hammering|anvil)\b/i.test(s.gloss)) add(['tool'], 'wn.artifact/gloss');
    } else if (s.lex === NOUN_LEX.LOCATION) {
      const loc = hit.filter((h) => LOCATION_CATS.has(h));
      if (loc.length) add(loc, 'wn.location');
    } else if (s.lex === NOUN_LEX.SUBSTANCE) {
      const sub = hit.filter((h) => SUBSTANCE_CATS.has(h));
      if (sub.length) add(sub, 'wn.substance');
    } else if (s.lex === NOUN_LEX.PERSON) {
      const anc = ancestors(wn.dataNoun, o);
      if (anc.some((a) => wn.occRoots.has(a))) add(['occupation'], 'wn.person/worker');
    } else if (s.lex === NOUN_LEX.PHENOMENON) {
      if (hit.includes('weather')) add(['weather'], 'wn.weather');
    } else if (s.lex === NOUN_LEX.TIME) {
      if (/season|month|solstice|equinox|spring|summer|autumn|winter|\bfall\b|holiday|festival|weekday|weekend/i.test(s.gloss)) {
        add(['time of year'], 'wn.time');
      }
    } else if (s.lex === NOUN_LEX.ACT) {
      const act = hit.filter((h) => ACT_CATS.has(h));
      if (act.length) add(act, 'wn.act');
    }
  }

  const adjOffs = wn.indexAdj.get(w) || [];
  for (const o of adjOffs.slice(0, 2)) {
    const anc = ancestors(wn.dataAdj, o);
    if (anc.some((a) => wn.colorSeeds.has(a))) {
      cats.add('color');
      whys.push('wn.adj.color');
      break;
    }
  }

  if (!cats.size) return null;

  // Drop secondary plant tag on city/country names.
  if ((cats.has('city') || cats.has('country')) && cats.has('plants') && !cats.has('tree') && !cats.has('flower')) {
    cats.delete('plants');
  }

  for (const c of [...cats]) {
    for (const p of DUAL_TAGS[c] || []) cats.add(p);
  }
  if (cats.has('fruit') || cats.has('vegetable')) cats.add('food');

  let categories = [...cats].map(norm).sort();
  if (live) categories = categories.filter((c) => live.has(c));
  if (!categories.length) return null;

  return {
    word: w,
    categories,
    why: [...new Set(whys)].join('; '),
    quality: qualityScore(w),
  };
}

// Lower-confidence broaden pass (KH-56): map remaining DICT_STR lemmas into
// existing playable cats with looser WordNet lex defaults. Fine-tune later.
function assignCategoriesBroad(wn, lemma, { liveCategories } = {}) {
  const w = norm(lemma);
  if (!isPlayableWord(w) || isLowQuality(w)) return null;

  const cats = new Set();
  const whys = [];
  const live = liveCategories ? new Set([...liveCategories].map(norm)) : null;
  const add = (list, why) => {
    for (const c of list) cats.add(c);
    whys.push(why);
  };

  const nounOffs = wn.indexNoun.get(w) || [];
  for (let si = 0; si < Math.min(5, nounOffs.length); si++) {
    const o = nounOffs[si];
    const s = wn.dataNoun.get(o);
    if (!s) continue;
    if (s.lex === NOUN_LEX.PERSON && BIO_GLOSS.test(s.gloss)) continue;

    const hit = protoHits(wn, o);

    if (s.lex === NOUN_LEX.ANIMAL) {
      add(['animal', ...hit.filter((h) => ANIMAL_SUB.has(h))], 'broad.animal');
    } else if (s.lex === NOUN_LEX.BODY) {
      add(['body part'], 'broad.body');
    } else if (s.lex === NOUN_LEX.FOOD) {
      add(['food', ...hit.filter((h) => FOOD_SUB.has(h))], 'broad.food');
    } else if (s.lex === NOUN_LEX.PLANT) {
      add(['plants', ...hit.filter((h) => PLANT_SUB.has(h))], 'broad.plant');
    } else if (s.lex === NOUN_LEX.SHAPE) {
      add(['shape'], 'broad.shape');
    } else if (s.lex === NOUN_LEX.ARTIFACT) {
      const art = hit.filter((h) => ARTIFACT_CATS.has(h));
      if (art.length) add(art, 'broad.artifact');
      else add(['tool'], 'broad.artifact/default');
    } else if (s.lex === NOUN_LEX.LOCATION) {
      const loc = hit.filter((h) => LOCATION_CATS.has(h));
      if (loc.length) add(loc, 'broad.location');
      else add(['city'], 'broad.location/default');
    } else if (s.lex === NOUN_LEX.SUBSTANCE) {
      const sub = hit.filter((h) => SUBSTANCE_CATS.has(h));
      if (sub.length) add(sub, 'broad.substance');
    } else if (s.lex === NOUN_LEX.PERSON) {
      add(['occupation'], 'broad.person');
    } else if (s.lex === NOUN_LEX.PHENOMENON) {
      if (hit.includes('weather') || /weather|storm|wind|rain|cloud|climate|atmosphere/i.test(s.gloss)) {
        add(['weather'], 'broad.weather');
      }
    } else if (s.lex === NOUN_LEX.TIME) {
      add(['time of year'], 'broad.time');
    } else if (s.lex === NOUN_LEX.ACT) {
      const act = hit.filter((h) => ACT_CATS.has(h));
      if (act.length) add(act, 'broad.act');
      else add(['entertainment'], 'broad.act/default');
    } else if (s.lex === 10) { // communication
      add(['talking'], 'broad.communication');
    } else if (s.lex === 23) { // quantity
      add(['shape'], 'broad.quantity');
    } else if (s.lex === 21) { // possession
      add(['luxury'], 'broad.possession');
    } else if (s.lex === 17) { // object
      add(['tool'], 'broad.object');
    } else if ([3, 7, 9, 11, 12, 14, 16, 22, 24, 26].includes(s.lex)) {
      // Tops/attribute/cognition/event/feeling/group/motive/process/relation/state
      add(['talking'], 'broad.abstract');
    }
  }

  const adjOffs = wn.indexAdj.get(w) || [];
  for (const o of adjOffs.slice(0, 2)) {
    const s = wn.dataAdj.get(o);
    const anc = ancestors(wn.dataAdj, o);
    if (anc.some((a) => wn.colorSeeds.has(a)) || (s && /\b(color|colour|hue|shade|tint)\b/i.test(s.gloss))) {
      add(['color'], 'broad.adj.color');
      break;
    }
  }

  if (!cats.size && (wn.indexVerb.get(w) || []).length) {
    add(['talking'], 'broad.verb');
  }
  if (!cats.size && adjOffs.length) {
    add(['talking'], 'broad.adj');
  }

  if (!cats.size) return null;

  if ((cats.has('city') || cats.has('country')) && cats.has('plants') && !cats.has('tree') && !cats.has('flower')) {
    cats.delete('plants');
  }
  for (const c of [...cats]) {
    for (const p of DUAL_TAGS[c] || []) cats.add(p);
  }
  if (cats.has('fruit') || cats.has('vegetable')) cats.add('food');

  let categories = [...cats].map(norm).sort();
  if (live) categories = categories.filter((c) => live.has(c));
  if (!categories.length) return null;

  return {
    word: w,
    categories,
    why: [...new Set(whys)].join('; '),
    quality: qualityScore(w),
    confidence: 'low',
  };
}

module.exports = {
  NOUN_LEX,
  PROTO_LEMMAS,
  DUAL_TAGS,
  loadWordnet,
  assignCategories,
  assignCategoriesBroad,
  parseIndex,
  parseData,
  ancestors,
  isPlayableWord,
  qualityScore,
  isLowQuality,
  norm,
};
