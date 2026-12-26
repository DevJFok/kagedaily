// Breach: rules only, no Firebase. Round 1 is cracking a fictional person's code from clues; round 2 is defending
// one code against a game bot that tries the most predictable ones first. Nothing here calls an AI model.
// The days themselves (with their answers) are added through the admin page and live only in Firestore.
// Staging only until it is approved for production.
const { projectId, STAGING_PROJECT } = require('./instanceLimits');

const breachEnabled = (env) => projectId(env) === STAGING_PROJECT;

const NUMBERS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const SYMBOLS = ['!', '@', '#', '$', '%', '&', '*', '?', '.', '_'];
const TYPES = ['word', 'number', 'symbol'];

// ---- Round 1: crack ----

const MAX_GUESSES = 6;
const MAX_LENGTH = 20;
const CRACK_POINTS = [200, 170, 140, 110, 80, 50];
const POLICY = '1 word + 2-digit number + 1 symbol';

// A guess is one word, one two-digit number and one symbol, in any order, with nothing else.
// The page has a copy of this check, so text in any other shape never leaves the browser.
function parseGuess(text) {
  const s = String(text == null ? '' : text).trim().toUpperCase();
  if (!s || s.length > MAX_LENGTH) return null;
  const tokens = s.match(/[A-Z]+|[0-9]+|[!-/:-@[-`{-~]/g) || [];
  if (tokens.join('') !== s || tokens.length !== 3) return null;
  const typeOfText = (t) => (/^[A-Z]+$/.test(t) ? 'word' : /^[0-9]+$/.test(t) ? 'number' : 'symbol');
  const out = { order: tokens.map(typeOfText) };
  tokens.forEach((t) => { out[typeOfText(t)] = t; });
  if (!out.word || !out.number || !out.symbol || out.number.length !== 2) return null;
  return out;
}

// What the player learns about a guess. `number` says which way the answer lies.
function markGuess(answer, guess) {
  const a = Number(answer.number);
  const g = Number(guess.number);
  return {
    word: guess.word === answer.word,
    number: a === g ? 'right' : a > g ? 'higher' : 'lower',
    symbol: guess.symbol === answer.symbol,
    order: guess.order.join() === answer.order.join(),
  };
}

const isCrack = (m) => m.word && m.number === 'right' && m.symbol && m.order;
const crackPoints = (guesses) => {
  const at = (guesses || []).findIndex(isCrack);
  return at >= 0 && at < CRACK_POINTS.length ? CRACK_POINTS[at] : 0;
};
const crackOver = (guesses) => (guesses || []).some(isCrack) || (guesses || []).length >= MAX_GUESSES;

// ---- Round 2: defend ----

const PARTS = ['word', 'number', 'symbol', 'symbol'];
const DEFEND_MAX = 200;
const BASE = 200;
const SEED_MAX = 1000;

// A code is a list of tokens: one number per chip, unique across the three trays.
const FIRST = { word: 0, number: 100, symbol: 200 };
const typeOf = (token) => TYPES.find((t) => token >= FIRST[t] && token < FIRST[t] + 100);

function chipsFor(day, type) {
  if (type === 'word') return day.defend.words;
  return type === 'number' ? NUMBERS : SYMBOLS;
}
const seedsFor = (day, type) => day.defend[type + '_weights'];
const chipText = (day, token) => chipsFor(day, typeOf(token))[token - FIRST[typeOf(token)]];

// Every different order of the chip types; the two symbols swapped count as the same order.
function arrangements(parts) {
  if (!parts.length) return [[]];
  const out = [];
  [...new Set(parts)].forEach((type) => {
    const rest = parts.slice();
    rest.splice(rest.indexOf(type), 1);
    arrangements(rest).forEach((tail) => out.push([type].concat(tail)));
  });
  return out;
}
const ORDERS = arrangements(PARTS);
// How predictable each order is before anyone has played: word first, symbols last, and best of all the usual order.
const ORDER_SEEDS = ORDERS.map((o) => 1 + (o[0] === 'word' ? 12 : 0)
  + (o[o.length - 1] === 'symbol' ? 6 : 0) + (o.join() === PARTS.join() ? 20 : 0));

const orderOf = (code) => ORDERS.findIndex((o) => o.length === code.length && o.every((t, i) => typeOf(code[i]) === t));

function validCode(day, code) {
  if (!Array.isArray(code) || !code.every((c) => Number.isInteger(c) && typeOf(c))) return false;
  if (!code.every((c) => c - FIRST[typeOf(c)] < chipsFor(day, typeOf(c)).length)) return false;
  return orderOf(code) >= 0;
}

const sizesOf = (day, order) => ORDERS[order].map((t) => chipsFor(day, t).length);
const perOrder = (day) => sizesOf(day, 0).reduce((a, b) => a * b, 1);
const totalCodes = (day) => ORDERS.length * perOrder(day);

// Every code has a number: its order first, then its chips with the last one moving fastest.
function indexOf(day, code) {
  const order = orderOf(code);
  const sizes = sizesOf(day, order);
  return order * perOrder(day) + code.reduce((at, token, i) => at * sizes[i] + token - FIRST[ORDERS[order][i]], 0);
}

function codeAt(day, index) {
  const each = perOrder(day);
  const order = Math.floor(index / each);
  const types = ORDERS[order];
  const sizes = sizesOf(day, order);
  const code = new Array(types.length);
  for (let i = types.length - 1, left = index % each; i >= 0; i--) {
    code[i] = FIRST[types[i]] + (left % sizes[i]);
    left = Math.floor(left / sizes[i]);
  }
  return code;
}

// counts: { players, order: { n: count }, picks: { word: { chip: n }, number: {...}, symbol: {...} }, codes: { "a_b": n } }
const codeKey = (code) => code.join('_');

function addCode(counts, code) {
  const c = counts || {};
  const picks = { ...c.picks };
  code.forEach((token) => {
    const type = typeOf(token);
    const chip = token - FIRST[type];
    picks[type] = { ...picks[type], [chip]: ((picks[type] || {})[chip] || 0) + 1 };
  });
  const order = orderOf(code);
  const key = codeKey(code);
  return {
    players: (c.players || 0) + 1,
    order: { ...c.order, [order]: ((c.order || {})[order] || 0) + 1 },
    picks,
    codes: { ...c.codes, [key]: ((c.codes || {})[key] || 0) + 1 },
  };
}

// Seed weight plus player picks, for each chip of one kind.
function chipWeights(day, counts, type) {
  const picks = (counts && counts.picks && counts.picks[type]) || {};
  return seedsFor(day, type).map((seed, chip) => seed + (picks[chip] || 0));
}
const orderWeights = (counts) => ORDER_SEEDS.map((seed, i) => seed + ((counts && counts.order && counts.order[i]) || 0));
const sum = (list) => list.reduce((a, b) => a + b, 0);

// Weight = 200 x order share x product of chip shares + players who locked that exact code. Kept scaled by the
// product of the totals (the same for every code) so that equal weights compare exactly.
function weigh(day, counts) {
  const c = counts || {};
  const chips = {};
  TYPES.forEach((type) => { chips[type] = chipWeights(day, c, type); });
  const orders = orderWeights(c);
  const scale = PARTS.reduce((p, type) => p * sum(chips[type]), sum(orders));
  const weights = new Float64Array(totalCodes(day));
  let at = 0;
  ORDERS.forEach((types, order) => {
    const lists = types.map((t) => chips[t]);
    (function fill(i, w) {
      if (i === lists.length) { weights[at++] = w; return; }
      for (let k = 0; k < lists[i].length; k++) fill(i + 1, w * lists[i][k]);
    })(0, BASE * orders[order]);
  });
  Object.entries(c.codes || {}).forEach(([key, n]) => {
    const code = key.split('_').map(Number);
    if (validCode(day, code)) weights[indexOf(day, code)] += n * scale;
  });
  return weights;
}

// Rank 1 is the most predictable. Tied codes share the middle rank of their group.
function rankOf(weights, index) {
  const mine = weights[index];
  let above = 0;
  let same = 0;
  for (const w of weights) {
    if (w > mine) above++;
    else if (w === mine) same++;
  }
  return above + (same + 1) / 2;
}

const pointsFor = (rank, total) => (total > 1 ? Math.round((DEFEND_MAX * (rank - 1)) / (total - 1)) : 0);

function score(day, counts, code) {
  const weights = weigh(day, counts);
  const rank = rankOf(weights, indexOf(day, code));
  return { rank, total: weights.length, points: pointsFor(rank, weights.length) };
}

// Ties are listed in a fixed scrambled order.
const mix = (i) => Math.imul(i + 1, 2654435761) >>> 0;
const ordered = (weights) => Array.from(weights.keys()).sort((a, b) => weights[b] - weights[a] || mix(a) - mix(b));

const top = (day, counts, n = 5) => ordered(weigh(day, counts)).slice(0, n).map((i) => codeAt(day, i));

// The guesses shown after a code is locked: a sample of the codes ahead of the player's, then the player's.
function replay(day, counts, code, rank, frames = 18) {
  const at = Math.max(1, Math.round(rank));
  const mine = indexOf(day, code);
  const ahead = ordered(weigh(day, counts)).filter((i) => i !== mine).slice(0, at - 1);
  const take = Math.min(frames, ahead.length);
  const out = [];
  for (let k = 0; k < take; k++) {
    const i = take === 1 ? 0 : Math.round((k * (ahead.length - 1)) / (take - 1));
    out.push({ n: i + 1, code: codeAt(day, ahead[i]) });
  }
  out.push({ n: at, code });
  return out;
}

// Why the bot got to a code when it did: the player's choices that many others, or the obvious guess, would share.
function reasons(day, counts, code) {
  const out = [];
  const orders = orderWeights(counts);
  if (orders[orderOf(code)] >= Math.max(...orders)) out.push('Word, then number, then symbols is the order people use most.');
  else if (typeOf(code[0]) === 'word') out.push('Putting the word first is what most people do.');
  const seen = new Set();
  code.forEach((token) => {
    const type = typeOf(token);
    if (seen.has(token)) return;
    seen.add(token);
    const weights = chipWeights(day, counts, type);
    const mine = weights[token - FIRST[type]];
    if (mine * weights.length < 1.6 * sum(weights)) return;
    const text = chipText(day, token);
    if (type === 'word') out.push(text + ' is an obvious word for this target.');
    else if (type === 'number') out.push(text + ' is one of the first digits people pick.');
    else out.push(text + ' is one of the first symbols people reach for.');
  });
  if (counts && counts.codes && counts.codes[codeKey(code)]) out.push('Someone else locked exactly this code.');
  if (!out.length) out.push('Nothing here was an obvious pick, so the bot had to dig for it.');
  return out.slice(0, 3);
}

// ---- Days ----

const EPOCH = Date.UTC(2026, 0, 1);
const dayNumber = (date) => Math.round((Date.parse(date + 'T00:00:00Z') - EPOCH) / 86400000);
const shiftDate = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);

const readySets = (all) => (all || []).filter((s) => s.status === 'approved' && checkSet(s).ok).sort((a, b) => (a.seq || 0) - (b.seq || 0));

// The admin's pick when it is still approved, otherwise the approved days in turn.
function setForDate(all, date, pickedId) {
  const ready = readySets(all);
  if (!ready.length) return null;
  return ready.find((s) => s.id === pickedId) || ready[((dayNumber(date) % ready.length) + ready.length) % ready.length];
}

// A copy of the day, saved once, so later edits never change a day people have played.
function buildDay(set, date) {
  const copy = JSON.parse(JSON.stringify({ target: set.target, clues: set.clues, answer: set.answer, defend: set.defend }));
  return { date, set_id: set.id, ...copy };
}

// A day typed or pasted into the admin page.
function checkSet(input) {
  const s = input || {};
  const d = s.defend || {};
  const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
  const set = {
    id: text(s.id, 60) || text(s.target, 80).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60),
    status: s.status === 'approved' ? 'approved' : 'draft',
    target: text(s.target, 80),
    clues: (Array.isArray(s.clues) ? s.clues : []).map((c) => text(c, 160)).filter(Boolean),
    answer: text(s.answer, MAX_LENGTH + 1).toUpperCase(),
    defend: { theme: text(d.theme, 80), words: (Array.isArray(d.words) ? d.words : []).map((w) => text(w, 12).toUpperCase()) },
  };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(set.id) || !set.target) return { ok: false, error: 'give the day a target' };
  if (set.clues.length < 3 || set.clues.length > 4) return { ok: false, error: 'enter 3 or 4 clues' };
  const answer = parseGuess(set.answer);
  if (!answer) return { ok: false, error: 'the answer must be one word, a 2-digit number and one symbol' };
  if (!SYMBOLS.includes(answer.symbol)) return { ok: false, error: 'the answer’s symbol must be one of ' + SYMBOLS.join(' ') };
  if (!set.defend.theme) return { ok: false, error: 'give the defend round a theme' };
  if (set.defend.words.length !== 12) return { ok: false, error: 'enter exactly 12 defend words' };
  const bad = set.defend.words.find((w) => !/^[A-Z]{5}$/.test(w));
  if (bad !== undefined) return { ok: false, error: '“' + bad + '” is not exactly 5 letters' };
  if (new Set(set.defend.words).size !== 12) return { ok: false, error: 'the 12 words must all be different' };
  for (const [key, length, label] of [['word_weights', 12, 'word'], ['number_weights', 10, 'number'], ['symbol_weights', 10, 'symbol']]) {
    const values = (Array.isArray(d[key]) ? d[key] : []).map((v) => (v === '' || v == null ? NaN : Number(v)));
    if (values.length !== length || values.some((v) => !Number.isInteger(v) || v < 0 || v > SEED_MAX) || !values.some((v) => v > 0)) {
      return { ok: false, error: label + ' weights must be ' + length + ' whole numbers from 0 to ' + SEED_MAX };
    }
    set.defend[key] = values;
  }
  return { ok: true, set };
}

// The chips are shown in an order that changes each day, so no position is a shortcut.
function shuffled(list, seed) {
  const key = (i) => {
    let h = 2166136261;
    for (const ch of seed + ':' + i) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
  };
  return list.map((v, i) => [key(i), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

// What the browser may see. The answer, the weights, pick counts and rankings are never included.
function view(day, run) {
  const guesses = (run && run.guesses) || [];
  const defend = (run && run.defend) || null;
  const over = crackOver(guesses);
  const crack = crackPoints(guesses);
  return {
    ok: true,
    date: day.date,
    phase: !over ? 'crack' : defend ? 'done' : 'defend',
    total: crack + (defend ? defend.points : 0),
    crack: { target: day.target, clues: day.clues, policy: POLICY, max: MAX_GUESSES, length: MAX_LENGTH,
      guesses, cracked: guesses.some(isCrack), points: crack },
    // The defend round is only sent once the crack round is over.
    defend: !over ? null : {
      theme: day.defend.theme,
      codes: totalCodes(day),
      slots: PARTS.length,
      trays: TYPES.map((type) => ({
        type,
        take: PARTS.filter((p) => p === type).length,
        chips: shuffled(chipsFor(day, type).map((text, i) => ({ token: FIRST[type] + i, text })), day.date + type),
      })),
      result: defend && { code: defend.code, rank: Math.max(1, Math.round(defend.rank)), total: defend.total,
        points: defend.points, reasons: defend.reasons },
    },
  };
}

module.exports = {
  breachEnabled, NUMBERS, SYMBOLS, FIRST, PARTS, ORDERS, MAX_GUESSES, MAX_LENGTH, CRACK_POINTS, POLICY,
  parseGuess, markGuess, isCrack, crackPoints, crackOver,
  chipText, totalCodes, validCode, indexOf, codeAt, codeKey, addCode, weigh, rankOf, pointsFor, score, top, replay, reasons,
  shiftDate, readySets, setForDate, buildDay, checkSet, view,
};
