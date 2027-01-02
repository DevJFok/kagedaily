// Works out a browser's score on the server from what the player did: pins for MadeHere, words for
// Staircase and Word Chain. The number the browser sends is ignored.
// The rules are copies of the game's own files in ../shared; a test keeps them identical.
const fs = require('fs');
const path = require('path');
const madeHere = require('../shared/madehere-scoring');
const hq = require('./madeHereHq');
const staircase = require('../shared/staircase-scoring');
const wordChain = require('../shared/word-chain-scoring');
const wordChainDaily = require('../shared/word-chain-daily');
const { normalizeCategories } = require('./categories');

const VERIFIED = ['madehere', 'staircase', 'word-chain'];
// More words than anyone types in a 60 second round.
const MAX_WORDS = 40;
const WORD = /^[a-z]{1,30}$/;

let lists = null;
function wordLists() {
  if (!lists) {
    const read = (name) => new Set(fs.readFileSync(path.join(__dirname, '../shared', name), 'utf8').split('\n').filter(Boolean));
    require('../shared/word-chain-extra');
    lists = { common: read('common.txt'), familiar: read('uncommon.txt'), extra: new Set(globalThis.WordChainExtra) };
  }
  return lists;
}

const refuse = (error) => ({ ok: false, error });
const clean = (words) => (Array.isArray(words) ? words.slice(0, MAX_WORDS) : [])
  .map((w) => String(w == null ? '' : w).trim().toLowerCase());

// deps: madeHereDay(date) -> { products } | null, madeHerePins(uid, date) -> { id: { lat, lon } },
//       word(w) -> { categories } | null,
//       scheduled(game, date) -> the admin's category or letter for that date, or ''.
// Two pins a product, each out of 10, from the pins the server recorded.
function twoPinScore(proof, day, kept) {
  let score = 0;
  let counted = 0;
  const km = {};
  const sent = new Set(proof.pins.map((p) => p && p.id));
  if (!day.products.some((p) => sent.has(p.id))) return refuse('wrong products');
  day.products.filter((p) => sent.has(p.id)).forEach((product) => {
    [[`${product.id}:hq`, [hq.hqOf(product)].filter(Boolean)], [product.id, product.locations]].forEach(([key, sites]) => {
      const first = kept[key];
      if (!first || !sites.length) return;
      counted += 1;
      const g = hq.grade({ lat: first.lat, lon: first.lon, continent: madeHere.continentOf(first.lat, first.lon) }, sites);
      score += g.score;
      // The closest-pin figures stay about the factory pin, as before.
      if (key === product.id) km[product.id] = Math.round(g.km * 10) / 10;
    });
  });
  if (!counted) return refuse('no recorded pins');
  return { ok: true, score: Math.min(score, madeHere.MAX_GAME), pinKm: km };
}

async function madeHereScore(proof, date, uid, deps) {
  if (!Array.isArray(proof.pins) || !proof.pins.length) return refuse('missing pins');
  const day = await deps.madeHereDay(date);
  if (!day) return refuse('no puzzle for that date');
  const left = new Map(day.products.map((p) => [p.id, p]));
  // Only pins the server recorded when it showed the answer count, at the place it recorded.
  const kept = uid ? await deps.madeHerePins(uid, date) : {};
  let score = 0;
  let counted = 0;
  const km = {};
  if (day.two_pins) return twoPinScore(proof, day, kept);
  for (const pin of proof.pins.slice(0, 10)) {
    const product = pin && left.get(pin.id);
    if (!product || typeof pin.lat !== 'number' || typeof pin.lon !== 'number'
      || !(Math.abs(pin.lat) <= 90) || !(Math.abs(pin.lon) <= 180)) continue;
    left.delete(pin.id);
    const first = kept[pin.id];
    if (!first) continue;
    counted += 1;
    const at = { lat: first.lat, lon: first.lon, continent: madeHere.continentOf(first.lat, first.lon) };
    const result = madeHere.scorePin(at, product);
    score += result.score;
    km[product.id] = Math.round(result.km * 10) / 10;
  }
  // None of the pins is for this day's products: the page was on a different puzzle, so record nothing.
  if (proof.pins.length && left.size === day.products.length) return refuse('wrong products');
  if (proof.pins.length && !counted) return refuse('no recorded pins');
  return { ok: true, score: Math.min(score, madeHere.MAX_GAME), pinKm: km };
}

async function staircaseScore(proof, date, category, deps) {
  if (!Array.isArray(proof.words)) return refuse('missing words');
  const scheduled = await deps.scheduled('staircase', date);
  if (scheduled && scheduled !== category) return refuse('wrong category');
  const fills = {};
  for (const word of clean(proof.words)) {
    if (!WORD.test(word) || word.length < 3 || fills[word.length]) continue;
    // The word itself or the singular it is a plural of may be what is filed under the category.
    for (const form of [word, ...staircase.singulars(word)]) {
      const doc = await deps.word(form);
      if (doc && normalizeCategories(doc.categories).includes(category)) { fills[word.length] = word; break; }
    }
  }
  const { common } = wordLists();
  return { ok: true, score: staircase.scoreForFills(fills, (w) => !common.has(w)) };
}

async function wordChainScore(proof, date, deps) {
  if (!Array.isArray(proof.chain)) return refuse('missing words');
  const letter = (await deps.scheduled('word-chain', date)) || wordChainDaily.letterForDate(date);
  const theme = (await deps.scheduled('word-chain-theme', date)) || wordChainDaily.themeForDate(date);
  const filed = async (word) => {
    const doc = await deps.word(word);
    return !!doc && normalizeCategories(doc.categories).includes(theme);
  };
  const themed = new Set();
  const { common, familiar, extra } = wordLists();
  const words = clean(proof.chain);
  const used = new Set();
  const counted = [];
  let need = letter;
  for (const word of words) {
    // Each word must link to the one before it. A word the server does not know scores nothing.
    if (!WORD.test(word) || word.charAt(0) !== need || used.has(word)) break;
    used.add(word);
    need = word.charAt(word.length - 1);
    if (!extra.has(word) && !(await deps.word(word))) continue;
    counted.push(word);
    // The word itself or its simple singular may be what is filed under the theme.
    for (const form of [word, ...wordChain.singulars(word)]) {
      if (await filed(form)) { themed.add(word); break; }
    }
  }
  return { ok: true, score: wordChain.scoreFromChain(counted, letter, { common, familiar }, (w) => themed.has(w)).score, letter };
}

// Returns { ok, body } with the score replaced by the server's, or { ok: false, error }.
async function verifyScore(body, deps) {
  const game = String((body && body.game_id) || '').trim().toLowerCase();
  if (!VERIFIED.includes(game)) return { ok: true, body };
  if (String(body.mode || '').trim().toLowerCase() !== 'daily') return refuse('daily rounds only');
  const date = String(body.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return refuse('wrong date');
  const proof = body.proof && typeof body.proof === 'object' ? body.proof : {};
  const category = String(body.category_a || '').trim().toLowerCase();
  const out = game === 'madehere' ? await madeHereScore(proof, date, body.uid, deps)
    : game === 'staircase' ? await staircaseScore(proof, date, category, deps)
      : await wordChainScore(proof, date, deps);
  if (!out.ok) return out;
  const next = { ...body, score: out.score };
  if (out.letter) next.category_a = out.letter;
  // The results curve is kept per pair, so the pair is fixed by the game too.
  next.category_b = { madehere: 'dailyplus', staircase: 'staircase', 'word-chain': 'word chain' }[game];
  if (game === 'madehere') next.category_a = 'madehere';
  return out.pinKm ? { ok: true, body: next, pinKm: out.pinKm } : { ok: true, body: next };
}

module.exports = { verifyScore, VERIFIED, MAX_WORDS };
