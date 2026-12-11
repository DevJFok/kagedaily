// Propose (and optionally apply) dictionary words into existing Entendre/Staircase categories.
// Source lists come from the bundled CATS_RAW in entendre/words.js (WordNet-style category bags).
// Preferred path: mode "all" with quality filter + optional per-category cap (broad shared-DB fill).
// mode "thin" remains for Staircase length-bucket top-ups only.

const { normalizeCategories, categoriesEqual } = require('./categories');

const STAGING_PROJECT = 'swift-implement-516522-s8';
const PROD_PROJECT = 'kagedaily';

// CATS_RAW key → live playable category + ancestors that existing approved rows almost always carry.
const SOURCE_MAP = [
  { source: 'animal', target: 'animal', ancestors: [] },
  { source: 'bird', target: 'bird', ancestors: ['animal'] },
  { source: 'car', target: 'car', ancestors: [] }, // do not auto-tag brand: CATS_RAW cars include bus/cab
  { source: 'color', target: 'color', ancestors: [] },
  { source: 'flower', target: 'flower', ancestors: ['plants'] },
  { source: 'food', target: 'food', ancestors: [] },
  { source: 'fruit', target: 'fruit', ancestors: ['food'] },
  { source: 'furniture', target: 'furniture', ancestors: [] },
  { source: 'tool', target: 'tool', ancestors: [] },
  { source: 'tree', target: 'tree', ancestors: ['plants'] },
  { source: 'vegetable', target: 'vegetable', ancestors: ['food'] },
  { source: 'plant', target: 'plants', ancestors: [] }, // live canonical is plants, not plant
  { source: 'musical instrument', target: 'instrument', ancestors: ['entertainment'] },
  { source: 'job', target: 'occupation', ancestors: [] },
];

// KH-7 phase 2: create/import remaining review-list categories into staging (no prod copy).
// Food children dual-tag parent `food`; animal children dual-tag `animal` (same pattern as bird⊂animal).
// `season` maps into existing `time of year` instead of creating a duplicate category.
const PHASE2_FOOD_CHILDREN = ['bread', 'candy', 'dessert', 'cheese'];
const PHASE2_ANIMAL_CHILDREN = ['dog', 'reptile', 'mammal'];
const PHASE2_TOP_LEVEL = [
  'aircraft', 'board game', 'boat', 'body part', 'city', 'clothing', 'cooking', 'country',
  'dance', 'drink', 'fabric', 'fish', 'gem', 'hat', 'herb', 'insect', 'kitchen utensil',
  'metal', 'mountain', 'nut', 'planet', 'river', 'shape', 'ship', 'shoe', 'spice', 'sport',
  'vehicle', 'weapon', 'weather',
];

const PHASE2_SOURCE_MAP = [
  ...PHASE2_FOOD_CHILDREN.map((c) => ({ source: c, target: c, ancestors: ['food'] })),
  ...PHASE2_ANIMAL_CHILDREN.map((c) => ({ source: c, target: c, ancestors: ['animal'] })),
  { source: 'season', target: 'time of year', ancestors: [] },
  ...PHASE2_TOP_LEVEL.map((c) => ({ source: c, target: c, ancestors: [] })),
];

function categoryDocFor(target, parent) {
  const name = norm(target);
  if (!name) throw new Error('empty category name');
  if (parent) {
    return {
      name,
      path: [norm(parent), name, ''],
      level: 2,
      parent: norm(parent),
      word_count: 0,
      status: 'live',
    };
  }
  return {
    name,
    path: [name, '', ''],
    level: 1,
    parent: null,
    word_count: 0,
    status: 'live',
  };
}

// Category docs to upsert for phase 2 (excludes time of year — already live; no `season` doc).
function phase2CategoryDocs() {
  const docs = [];
  for (const c of PHASE2_FOOD_CHILDREN) docs.push(categoryDocFor(c, 'food'));
  for (const c of PHASE2_ANIMAL_CHILDREN) docs.push(categoryDocFor(c, 'animal'));
  for (const c of PHASE2_TOP_LEVEL) docs.push(categoryDocFor(c, null));
  return docs;
}

function sourceMapFor(name) {
  if (!name || name === 'phase1' || name === 'default') return SOURCE_MAP;
  if (name === 'phase2') return PHASE2_SOURCE_MAP;
  throw new Error(`unknown source map: ${name}`);
}

const MIN_LEN = 3;
const MAX_LEN = 12;
const DEFAULT_TARGET_PER_LEN = 8;

function norm(v) {
  return String(v == null ? '' : v).trim().toLowerCase();
}

function isHiddenTag(c) {
  return c === 'starts with letter' || c === 'word length'
    || /^starts with [a-z]$/.test(c)
    || /^(\d+ letters|11 or more letters)$/.test(c);
}

function lengthTag(n) {
  if (n >= 11) return '11 or more letters';
  return `${n} letters`;
}

function autoTags(word) {
  const w = norm(word);
  return [lengthTag(w.length), `starts with ${w[0]}`, 'starts with letter', 'word length'];
}

function isPlayableWord(word) {
  return /^[a-z]+$/.test(word) && word.length >= MIN_LEN && word.length <= MAX_LEN;
}

// Scientific / obscure WordNet entries make poor daily-game answers.
// Length alone is NOT low quality: 11–12 letter everyday words (afghanistan,
// cheeseburger, mississippi, …) are fine daily answers. Only sci/Latin-family
// suffix penalties push a word below zero.
function qualityScore(word) {
  let s = 0;
  if (word.length <= 6) s += 3;
  else if (word.length <= 8) s += 2;
  else if (word.length <= 10) s += 1;
  // Long words get no length bonus, but also no length penalty.
  if (/(idae|aceae|iformes|osauria|phyll|chro|haem|chlor)$/.test(word)) s -= 6;
  if (/(idae|aceae|iformes)/.test(word)) s -= 4;
  if (word.endsWith('ae') || word.endsWith('ii')) s -= 2;
  return s;
}

function isLowQuality(word) {
  return qualityScore(word) < 0;
}

function parseCatsRaw(sourceText) {
  const marker = 'var CATS_RAW = ';
  const start = sourceText.indexOf(marker);
  if (start < 0) throw new Error('CATS_RAW not found');
  const brace = sourceText.indexOf('{', start);
  let depth = 0;
  let end = -1;
  for (let i = brace; i < sourceText.length; i++) {
    const c = sourceText[i];
    if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) throw new Error('CATS_RAW object is incomplete');
  return Function(`"use strict"; return (${sourceText.slice(brace, end + 1)});`)();
}

function parseWordsPayload(payload) {
  const wordRows = payload && payload.wordRows ? payload.wordRows : [];
  const blockRows = payload && payload.blockRows ? payload.blockRows : [];
  if (!wordRows.length) throw new Error('words payload has no wordRows');

  const header = wordRows[0].map((h) => norm(h));
  const ci = header.indexOf('category');
  const wi = header.indexOf('word');
  const si = header.indexOf('status');
  if (ci < 0 || wi < 0 || si < 0) throw new Error('words payload header is missing category/word/status');

  const byWord = new Map();
  const byCat = new Map();
  for (const row of wordRows.slice(1)) {
    const cats = normalizeCategories(row[ci]);
    const word = norm(row[wi]);
    const status = norm(row[si]);
    if (!word || status !== 'approved' || !/^[a-z]+$/.test(word)) continue;
    byWord.set(word, { word, categories: cats, type: 'dictionary' });
    for (const c of cats) {
      if (isHiddenTag(c)) continue;
      if (!byCat.has(c)) byCat.set(c, new Set());
      byCat.get(c).add(word);
    }
  }

  const banned = new Set();
  const bh = (blockRows[0] || []).map(norm);
  const bi = bh.indexOf('word');
  for (const row of blockRows.slice(1)) {
    const w = norm(bi >= 0 ? row[bi] : row[0]);
    if (w) banned.add(w);
  }

  return { byWord, byCat, banned };
}

function mergeCategoryList(existing, extra) {
  const out = {};
  [].concat(existing || [], extra || []).forEach((c) => {
    const n = norm(c);
    if (n) out[n] = true;
  });
  return Object.keys(out).sort();
}

function candidateWordsForSource(catsRaw, sourceName, { banned, alreadyInTarget }) {
  const raw = catsRaw[sourceName];
  if (!raw) return [];
  const out = [];
  const seen = new Set();
  for (const piece of String(raw).split(/\s+/)) {
    const w = norm(piece);
    if (!isPlayableWord(w) || seen.has(w)) continue;
    seen.add(w);
    if (banned && banned.has(w)) continue;
    if (alreadyInTarget && alreadyInTarget.has(w)) continue;
    out.push(w);
  }
  return out;
}

function sortCandidates(words) {
  return words.slice().sort((a, b) => qualityScore(b) - qualityScore(a) || a.length - b.length || a.localeCompare(b));
}

// mode: 'all' takes quality-filtered candidates (optionally capped per category);
// 'thin' fills each length up to targetPerLen only.
function proposeExpansion({
  catsRaw,
  payload,
  mode = 'all',
  targetPerLen = DEFAULT_TARGET_PER_LEN,
  includeLowQuality = false,
  minQuality = 0,
  capPerCategory = 0,
  sourceMap = SOURCE_MAP,
}) {
  const { byWord, byCat, banned } = parseWordsPayload(payload);
  const additions = []; // { word, target, categories, action: 'create'|'retag', source }
  const summary = [];

  for (const entry of sourceMap) {
    const have = byCat.get(entry.target) || new Set();
    const pool = candidateWordsForSource(catsRaw, entry.source, { banned, alreadyInTarget: have });
    let filtered = includeLowQuality ? pool : pool.filter((w) => !isLowQuality(w));
    if (minQuality > 0) filtered = filtered.filter((w) => qualityScore(w) >= minQuality);
    const byLen = {};
    for (const w of filtered) (byLen[w.length] = byLen[w.length] || []).push(w);

    const haveByLen = {};
    for (const w of have) {
      if (w.length >= MIN_LEN && w.length <= MAX_LEN) haveByLen[w.length] = (haveByLen[w.length] || 0) + 1;
    }

    let picked = [];
    if (mode === 'all') {
      picked = sortCandidates(filtered);
      if (capPerCategory > 0) picked = picked.slice(0, capPerCategory);
    } else {
      for (let len = MIN_LEN; len <= MAX_LEN; len++) {
        const need = Math.max(0, targetPerLen - (haveByLen[len] || 0));
        if (!need) continue;
        picked = picked.concat(sortCandidates(byLen[len] || []).slice(0, need));
      }
    }

    for (const word of picked) {
      const playable = [entry.target, ...(entry.ancestors || [])];
      const tags = mergeCategoryList(playable, autoTags(word));
      const existing = byWord.get(word);
      if (existing) {
        const merged = mergeCategoryList(existing.categories, tags);
        if (categoriesEqual(merged, existing.categories)) continue;
        additions.push({
          word,
          target: entry.target,
          source: entry.source,
          action: 'retag',
          categories: merged,
          previous: normalizeCategories(existing.categories),
        });
      } else {
        additions.push({
          word,
          target: entry.target,
          source: entry.source,
          action: 'create',
          categories: tags,
          previous: [],
        });
      }
    }

    summary.push({
      source: entry.source,
      target: entry.target,
      already: have.size,
      candidates: filtered.length,
      proposed: picked.length,
      haveByLen,
    });
  }

  // One doc per word: merge category sets if the same word was proposed for multiple targets.
  const byId = new Map();
  for (const row of additions) {
    if (!byId.has(row.word)) {
      byId.set(row.word, { ...row });
      continue;
    }
    const cur = byId.get(row.word);
    cur.categories = mergeCategoryList(cur.categories, row.categories);
    cur.target = [cur.target, row.target].filter((v, i, a) => a.indexOf(v) === i).join(',');
    cur.source = [cur.source, row.source].filter((v, i, a) => a.indexOf(v) === i).join(',');
    if (cur.action === 'create' && row.action === 'retag') cur.action = 'retag';
  }

  const items = [...byId.values()].sort((a, b) => a.word.localeCompare(b.word));
  return {
    mode,
    targetPerLen: mode === 'thin' ? targetPerLen : null,
    minQuality: minQuality || 0,
    capPerCategory: capPerCategory || 0,
    counts: {
      create: items.filter((i) => i.action === 'create').length,
      retag: items.filter((i) => i.action === 'retag').length,
      total: items.length,
    },
    summary,
    items,
  };
}

// allowProd must be true (and caller must pass --i-understand-production) to write kagedaily.
function assertProjectAllowed(projectId, { allowProd = false } = {}) {
  if (projectId === STAGING_PROJECT) return;
  if (projectId === PROD_PROJECT) {
    if (!allowProd) throw new Error('refusing to write to production without allowProd');
    return;
  }
  throw new Error(`refusing project ${projectId}; expected ${STAGING_PROJECT} or ${PROD_PROJECT}`);
}

function assertStagingOnly(projectId) {
  assertProjectAllowed(projectId, { allowProd: false });
  if (projectId !== STAGING_PROJECT) {
    throw new Error(`refusing to write: project must be ${STAGING_PROJECT}, got ${projectId}`);
  }
}

function resolveProject(projectId, { allowProd = false } = {}) {
  const id = projectId || STAGING_PROJECT;
  assertProjectAllowed(id, { allowProd });
  return id;
}

function encodeValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encodeValue) } };
  if (typeof v === 'object') {
    return {
      mapValue: {
        fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encodeValue(x)])),
      },
    };
  }
  return { stringValue: String(v) };
}

function wordDocFields(item, now = new Date()) {
  return {
    word: item.word,
    categories: normalizeCategories(item.categories),
    type: 'dictionary',
    plural: null,
    singular: null,
    approved_at: now,
    source_request_id: null,
  };
}

// Creates write the full document. Retags only patch categories so plural/singular/type stay intact.
function writesForWords(items, projectId = STAGING_PROJECT, now = new Date(), { allowProd = false } = {}) {
  assertProjectAllowed(projectId, { allowProd });
  const db = `projects/${projectId}/databases/(default)/documents`;
  return items.map((item) => {
    const name = `${db}/kagedaily_words/${item.word}`;
    const categories = normalizeCategories(item.categories);
    if (item.action === 'retag') {
      return {
        update: {
          name,
          fields: {
            categories: encodeValue(categories),
            approved_at: encodeValue(now),
          },
        },
        updateMask: { fieldPaths: ['categories', 'approved_at'] },
      };
    }
    return {
      update: {
        name,
        fields: Object.fromEntries(
          Object.entries(wordDocFields(item, now)).map(([k, v]) => [k, encodeValue(v)])
        ),
      },
    };
  });
}

function writesForStaging(items, projectId = STAGING_PROJECT, now = new Date()) {
  return writesForWords(items, projectId, now, { allowProd: false });
}

function writesForCategoryDocs(docs, projectId = STAGING_PROJECT, now = new Date(), { allowProd = false } = {}) {
  assertProjectAllowed(projectId, { allowProd });
  const db = `projects/${projectId}/databases/(default)/documents`;
  return docs.map((c) => ({
    update: {
      name: `${db}/kagedaily_categories/${c.name}`,
      fields: Object.fromEntries(
        Object.entries({ ...c, updated_at: now }).map(([k, v]) => [k, encodeValue(v)])
      ),
    },
  }));
}

module.exports = {
  STAGING_PROJECT,
  PROD_PROJECT,
  SOURCE_MAP,
  PHASE2_SOURCE_MAP,
  PHASE2_FOOD_CHILDREN,
  PHASE2_ANIMAL_CHILDREN,
  PHASE2_TOP_LEVEL,
  MIN_LEN,
  MAX_LEN,
  DEFAULT_TARGET_PER_LEN,
  norm,
  isHiddenTag,
  lengthTag,
  autoTags,
  isPlayableWord,
  qualityScore,
  isLowQuality,
  parseCatsRaw,
  parseWordsPayload,
  mergeCategoryList,
  candidateWordsForSource,
  proposeExpansion,
  assertStagingOnly,
  assertProjectAllowed,
  resolveProject,
  wordDocFields,
  writesForWords,
  writesForStaging,
  writesForCategoryDocs,
  categoryDocFor,
  phase2CategoryDocs,
  sourceMapFor,
  encodeValue,
};
