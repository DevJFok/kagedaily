// Generate a KH-41-style word-content batch from WordNet lemmas (DICT_STR) +
// wordnet-db lex/hypernym judgment into EXISTING category ids only.
// Does not write Firestore — commit the JSON and apply via apply-word-content.js.
const fs = require('fs');
const path = require('path');
const {
  loadWordnet,
  assignCategories,
  assignCategoriesBroad,
  norm,
  isPlayableWord,
  isLowQuality,
  qualityScore,
} = require('../lib/wordnetCategoryAssign');
const { parseWordsPayload, parseCatsRaw, isHiddenTag } = require('../lib/dictionaryExpand');
const { proposeDictStrHighConfidence } = require('../lib/dictStrHighConfidence');

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return fallback;
  return process.argv[i + 1];
}

function parseDictStr(wordsJsText) {
  const m = wordsJsText.match(/var DICT_STR = "([^"]*)"/);
  if (!m) throw new Error('DICT_STR not found');
  return [...new Set(m[1].toLowerCase().split(/\s+/).filter((w) => isPlayableWord(w)))];
}

function loadWordSet(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return new Set();
  const out = new Set();
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\n/)) {
    const w = norm(line);
    if (isPlayableWord(w)) out.add(w);
  }
  return out;
}

function liveCategoriesFromPayload(payload) {
  const { byCat } = parseWordsPayload(payload);
  return new Set([...byCat.keys()].filter((c) => !isHiddenTag(c)));
}

function proposeBatch({
  wn,
  dictLemmas,
  payload,
  liveCategories,
  limit = 5000,
  commonWords = new Set(),
  batchLabel = 'KH-56 dict expand batch 1',
  corporaAdditions = [],
  mode = 'strict',
}) {
  const { byWord, banned } = parseWordsPayload(payload);
  const creates = [];
  const retags = [];
  const seenCreate = new Set();
  const assignFn = mode === 'broad' ? assignCategoriesBroad : assignCategories;

  const NATURE_ONLY = new Set([
    'animal', 'plants', 'bird', 'fish', 'insect', 'mammal', 'reptile', 'dog',
    'tree', 'flower', 'herb',
  ]);
  const TAXONOMIC_GLOSS = /\b(genus|subgenus|family|subfamily|order|phylum|class)\b/i;

  function natureOnly(cats) {
    return cats.length > 0 && cats.every((c) => NATURE_ONLY.has(c));
  }

  function taxonomicPrimary(w) {
    const offs = wn.indexNoun.get(w) || [];
    if (!offs[0]) return false;
    const s = wn.dataNoun.get(offs[0]);
    return !!(s && TAXONOMIC_GLOSS.test(s.gloss));
  }

  for (const lemma of dictLemmas) {
    const w = norm(lemma);
    if (!isPlayableWord(w) || banned.has(w) || isLowQuality(w)) continue;
    const assigned = assignFn(wn, w, { liveCategories });
    if (!assigned) continue;

    const existing = byWord.get(w);
    if (!existing) {
      const common = commonWords.has(w) ? 1 : 0;
      // Deprioritize obscure taxonomic plant/animal genera in strict mode only.
      const obscureTaxon = mode === 'strict'
        && !common
        && natureOnly(assigned.categories)
        && taxonomicPrimary(w);
      creates.push({
        word: w,
        categories: assigned.categories,
        why: `${batchLabel}: ${assigned.why}`,
        quality: assigned.quality,
        common,
        obscureTaxon: obscureTaxon ? 1 : 0,
      });
      seenCreate.add(w);
      continue;
    }
    const have = new Set(existing.categories.filter((c) => !isHiddenTag(c)));
    const missing = assigned.categories.filter((c) => !have.has(c));
    if (!missing.length) continue;
    retags.push({
      word: w,
      categories: missing,
      why: `${batchLabel}: ${assigned.why} (retag)`,
      quality: assigned.quality,
      common: commonWords.has(w) ? 1 : 0,
      allPlayable: assigned.categories,
    });
  }

  // Corpora / ISO high-confidence fill (still DICT_STR ∩ existing cats only).
  for (const row of corporaAdditions) {
    const w = norm(row.word);
    if (!w || seenCreate.has(w) || byWord.has(w) || banned.has(w) || isLowQuality(w)) continue;
    const cats = (row.playableCats || row.categories || []).map(norm).filter((c) => liveCategories.has(c));
    if (!cats.length) continue;
    creates.push({
      word: w,
      categories: cats.sort(),
      why: `${batchLabel}: corpora/ISO ${row.why || 'high-confidence'}`,
      quality: qualityScore(w),
      common: commonWords.has(w) ? 1 : 0,
    });
    seenCreate.add(w);
  }

  const rank = (a, b) => (
    (a.obscureTaxon || 0) - (b.obscureTaxon || 0)
    || b.common - a.common
    || b.quality - a.quality
    || a.word.localeCompare(b.word)
  );
  creates.sort(rank);
  retags.sort(rank);

  // Prefer playable creates, then retags, then obscure taxonomic leftovers.
  const picked = [];
  const pushCreate = (row) => {
    picked.push({ word: row.word, categories: row.categories, why: row.why, action: 'create' });
  };
  for (const row of creates) {
    if (picked.length >= limit) break;
    if (row.obscureTaxon) continue;
    pushCreate(row);
  }
  for (const row of retags) {
    if (picked.length >= limit) break;
    picked.push({ word: row.word, categories: row.categories, why: row.why, action: 'retag' });
  }
  for (const row of creates) {
    if (picked.length >= limit) break;
    if (!row.obscureTaxon) continue;
    pushCreate(row);
  }

  const byCategory = {};
  for (const row of picked) {
    for (const c of row.categories) byCategory[c] = (byCategory[c] || 0) + 1;
  }

  return {
    note: mode === 'broad'
      ? `${batchLabel}. LOW-CONFIDENCE broaden pass: WordNet lex defaults into existing cats (person→occupation, artifact→tool, communication/abstract/verb/adj→talking, etc.). Fine-tune later. Staging only.`
      : `${batchLabel}. Source: Princeton WordNet 3.1 lemmas (in-repo DICT_STR) + wordnet-db lex/hypernym judgment; corpora/ISO fill when needed. Existing category ids only. Multi-category when clear. Staging apply via run-word-content.txt.`,
    new_categories: [],
    category_docs: [],
    words: picked.map(({ word, categories, why }) => ({ word, categories, why })),
    meta: {
      mode,
      limit,
      create_candidates: creates.length,
      retag_candidates: retags.length,
      picked: picked.length,
      picked_create: picked.filter((p) => p.action === 'create').length,
      picked_retag: picked.filter((p) => p.action === 'retag').length,
      by_category: byCategory,
      quality_min: picked.length ? Math.min(...picked.map((p) => qualityScore(p.word))) : 0,
      common_preferred: picked.filter((p) => commonWords.has(p.word)).length,
    },
  };
}

async function loadPayload(wordsUrl) {
  const res = await fetch(wordsUrl);
  if (!res.ok) throw new Error(`words fetch failed: ${res.status}`);
  return res.json();
}

async function main() {
  const repoRoot = path.resolve(__dirname, '../../..');
  const wordnetDir = argValue(
    '--wordnet-dir',
    path.join(repoRoot, 'node_modules/wordnet-db/dict')
  );
  const wordsJs = argValue('--words-js', path.join(repoRoot, 'entendre/words.js'));
  const wordsUrl = argValue('--words-url', 'https://staging.kagedaily.com/api/words');
  const payloadPath = argValue('--payload', '');
  const commonPath = argValue('--common', '');
  const mode = argValue('--mode', 'strict'); // strict | broad
  if (mode !== 'strict' && mode !== 'broad') throw new Error('--mode must be strict or broad');
  const outPath = argValue(
    '--out',
    path.join(repoRoot, mode === 'broad' ? 'seed/dict-expand-batch-broad.json' : 'seed/dict-expand-batch-1.json')
  );
  const limit = Number(argValue('--limit', mode === 'broad' ? '50000' : '5000'));
  const batchLabel = argValue(
    '--label',
    mode === 'broad' ? 'KH-56 dict expand broad ~50k' : 'KH-56 dict expand batch 1'
  );

  if (!fs.existsSync(path.join(wordnetDir, 'index.noun'))) {
    throw new Error(`wordnet dict not found at ${wordnetDir} (npm install wordnet-db)`);
  }

  const wordsJsText = fs.readFileSync(wordsJs, 'utf8');
  const wn = loadWordnet(wordnetDir);
  const dictLemmas = parseDictStr(wordsJsText);
  // Touch CATS_RAW so we fail fast if words.js is incomplete (source continuity).
  parseCatsRaw(wordsJsText);

  const payload = payloadPath
    ? JSON.parse(fs.readFileSync(path.resolve(payloadPath), 'utf8'))
    : await loadPayload(wordsUrl);
  const liveCategories = liveCategoriesFromPayload(payload);
  const commonWords = loadWordSet(commonPath);

  let corporaAdditions = [];
  if (mode === 'strict') {
    try {
      const hc = await proposeDictStrHighConfidence({ wordsJsText, payload });
      corporaAdditions = hc.additions || [];
    } catch (err) {
      console.error(`corpora high-confidence fill skipped: ${err.message}`);
    }
  }

  const batch = proposeBatch({
    wn,
    dictLemmas,
    payload,
    liveCategories,
    limit,
    commonWords,
    batchLabel,
    corporaAdditions,
    mode,
  });

  fs.writeFileSync(path.resolve(outPath), JSON.stringify(batch, null, 2) + '\n');
  console.log(JSON.stringify({
    out: path.resolve(outPath),
    live_categories: liveCategories.size,
    dict_lemmas: dictLemmas.length,
    common_list: commonWords.size,
    ...batch.meta,
  }, null, 2));
}

module.exports = {
  proposeBatch,
  parseDictStr,
  liveCategoriesFromPayload,
  loadWordSet,
};

if (require.main === module) {
  main().catch((err) => {
    console.error(err.stack || err);
    process.exit(1);
  });
}
