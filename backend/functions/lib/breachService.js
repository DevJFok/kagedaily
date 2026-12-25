// Breach: rules only, no Firebase. A game bot "cracks" codes by guessing the most predictable first.
// Nothing here calls an AI model. Staging only until it is approved for production.
const { projectId, STAGING_PROJECT } = require('./instanceLimits');

const breachEnabled = (env) => projectId(env) === STAGING_PROJECT;

const NUMBERS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const SYMBOLS = ['!', '@', '#', '$', '%', '&', '*', '?', '.', '_'];
// `parts` are the chips a code is made of, in the order most people would type them. The player may use any order.
const ROUNDS = [
  { kind: 'defend', parts: ['word', 'symbol'], tip: 'Only 240 codes exist here, so the bot needs very few guesses.' },
  { kind: 'defend', parts: ['word', 'number', 'symbol'], tip: 'A third chip took this to 7,200 codes. Order counts too.' },
  { kind: 'defend', parts: ['word', 'number', 'symbol', 'symbol'], tip: '144,000 codes. Longer only helps if your picks are not the obvious ones.' },
  { kind: 'hack', parts: ['word', 'symbol'], tip: 'The obvious code falls first. That is why attackers try it first.' },
];
const TYPES = ['word', 'number', 'symbol'];
const BASE = 200;
const SEED_MAX = 1000;

// A code is a list of tokens: one number per chip, unique across the three trays.
const FIRST = { word: 0, number: 100, symbol: 200 };
const typeOf = (token) => TYPES.find((t) => token >= FIRST[t] && token < FIRST[t] + 100);

function chipsFor(set, round, type) {
  if (type === 'word') return ROUNDS[round].kind === 'hack' ? set.hack_words : set.words;
  return type === 'number' ? NUMBERS : SYMBOLS;
}

function seedsFor(set, round, type) {
  const hack = ROUNDS[round].kind === 'hack';
  if (type === 'word') return hack ? set.hack_word_seeds : set.word_seeds;
  if (type === 'number') return set.number_seeds;
  return hack ? set.hack_symbol_seeds : set.symbol_seeds;
}

const chipText = (set, round, token) => chipsFor(set, round, typeOf(token))[token - FIRST[typeOf(token)]];

// Every different order of the round's chip types; two symbols swapped count as the same order.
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
const ORDERS = ROUNDS.map((r) => arrangements(r.parts));

// How predictable each order is before anyone has played: word first, symbol last, and best of all the usual order.
const ORDER_SEEDS = ORDERS.map((list, round) => list.map((o) => 1 + (o[0] === 'word' ? 12 : 0)
  + (o[o.length - 1] === 'symbol' ? 6 : 0) + (o.join() === ROUNDS[round].parts.join() ? 20 : 0)));

const orderOf = (round, code) => ORDERS[round].findIndex((o) => o.length === code.length && o.every((t, i) => typeOf(code[i]) === t));

function validCode(set, round, code) {
  if (!Array.isArray(code) || !code.every((c) => Number.isInteger(c) && typeOf(c))) return false;
  if (!code.every((c) => c - FIRST[typeOf(c)] < chipsFor(set, round, typeOf(c)).length)) return false;
  return orderOf(round, code) >= 0;
}

const sizesOf = (set, round, order) => ORDERS[round][order].map((t) => chipsFor(set, round, t).length);
const perOrder = (set, round) => sizesOf(set, round, 0).reduce((a, b) => a * b, 1);
const totalCodes = (set, round) => ORDERS[round].length * perOrder(set, round);

// Every code has a number: its order first, then its chips with the last one moving fastest.
function indexOf(set, round, code) {
  const order = orderOf(round, code);
  const sizes = sizesOf(set, round, order);
  return order * perOrder(set, round)
    + code.reduce((at, token, i) => at * sizes[i] + token - FIRST[ORDERS[round][order][i]], 0);
}

function codeAt(set, round, index) {
  const each = perOrder(set, round);
  const order = Math.floor(index / each);
  const types = ORDERS[round][order];
  const sizes = sizesOf(set, round, order);
  const code = new Array(types.length);
  for (let i = types.length - 1, left = index % each; i >= 0; i--) {
    code[i] = FIRST[types[i]] + (left % sizes[i]);
    left = Math.floor(left / sizes[i]);
  }
  return code;
}

// counts: { players, order: { n: count }, picks: { word: { chip: n }, number: {...}, symbol: {...} }, codes: { "a_b": n } }
const codeKey = (code) => code.join('_');

function addCode(counts, round, code) {
  const c = counts || {};
  const picks = { ...c.picks };
  code.forEach((token) => {
    const type = typeOf(token);
    const chip = token - FIRST[type];
    picks[type] = { ...picks[type], [chip]: ((picks[type] || {})[chip] || 0) + 1 };
  });
  const order = orderOf(round, code);
  const key = codeKey(code);
  return {
    players: (c.players || 0) + 1,
    order: { ...c.order, [order]: ((c.order || {})[order] || 0) + 1 },
    picks,
    codes: { ...c.codes, [key]: ((c.codes || {})[key] || 0) + 1 },
  };
}

// Weight = 200 x order share x product of chip shares + players who locked that exact code. Kept scaled by the
// product of the totals (the same for every code in a round) so that equal weights compare exactly.
function weigh(set, round, counts) {
  const c = counts || {};
  const chips = {};
  TYPES.forEach((type) => {
    if (!ROUNDS[round].parts.includes(type)) return;
    const picks = (c.picks && c.picks[type]) || {};
    chips[type] = seedsFor(set, round, type).map((seed, chip) => seed + (picks[chip] || 0));
  });
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const orders = ORDER_SEEDS[round].map((seed, i) => seed + ((c.order && c.order[i]) || 0));
  const scale = ROUNDS[round].parts.reduce((p, type) => p * sum(chips[type]), sum(orders));
  const weights = new Float64Array(totalCodes(set, round));
  let at = 0;
  ORDERS[round].forEach((types, order) => {
    const lists = types.map((t) => chips[t]);
    (function fill(i, w) {
      if (i === lists.length) { weights[at++] = w; return; }
      for (let k = 0; k < lists[i].length; k++) fill(i + 1, w * lists[i][k]);
    })(0, BASE * orders[order]);
  });
  Object.entries(c.codes || {}).forEach(([key, n]) => {
    const code = key.split('_').map(Number);
    if (validCode(set, round, code)) weights[indexOf(set, round, code)] += n * scale;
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

function pointsFor(kind, rank, total) {
  const defence = total > 1 ? (100 * (rank - 1)) / (total - 1) : 0;
  return Math.round(kind === 'hack' ? 100 - defence : defence);
}

function score(set, round, counts, code) {
  const weights = weigh(set, round, counts);
  const rank = rankOf(weights, indexOf(set, round, code));
  return { rank, total: weights.length, points: pointsFor(ROUNDS[round].kind, rank, weights.length) };
}

// Ties are listed in a fixed scrambled order, so the first chip of each row is not always shown first.
const mix = (i) => Math.imul(i + 1, 2654435761) >>> 0;
const ordered = (weights) => Array.from(weights.keys()).sort((a, b) => weights[b] - weights[a] || mix(a) - mix(b));

const top = (set, round, counts, n = 5) => ordered(weigh(set, round, counts)).slice(0, n).map((i) => codeAt(set, round, i));

// The guesses shown after a round is locked: a sample of the codes ahead of the player's, then the player's.
function replay(set, round, counts, code, rank, frames = 18) {
  const at = Math.max(1, Math.round(rank));
  const mine = indexOf(set, round, code);
  const ahead = ordered(weigh(set, round, counts)).filter((i) => i !== mine).slice(0, at - 1);
  const take = Math.min(frames, ahead.length);
  const out = [];
  for (let k = 0; k < take; k++) {
    const i = take === 1 ? 0 : Math.round((k * (ahead.length - 1)) / (take - 1));
    out.push({ n: i + 1, code: codeAt(set, round, ahead[i]) });
  }
  out.push({ n: at, code });
  return out;
}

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

const CONTENT = ['theme', 'words', 'word_seeds', 'number_seeds', 'symbol_seeds', 'hack_theme', 'hack_words', 'hack_word_seeds', 'hack_symbol_seeds'];

// A copy of the day, saved once, so later edits never change a day people have played.
function buildDay(set, date) {
  const day = { date, set_id: set.id };
  CONTENT.forEach((k) => { day[k] = Array.isArray(set[k]) ? set[k].slice() : set[k]; });
  return day;
}

// A day typed into the admin page.
function checkSet(input) {
  const s = input || {};
  const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
  const list = (v) => (Array.isArray(v) ? v : []).map((x) => text(x, 12));
  const set = {
    id: text(s.id, 60) || text(s.theme, 80).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60),
    status: s.status === 'approved' ? 'approved' : 'draft',
    theme: text(s.theme, 80),
    words: list(s.words).map((w) => w.toUpperCase()),
    hack_theme: text(s.hack_theme, 80),
    hack_words: list(s.hack_words).map((w) => w.toUpperCase()),
  };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(set.id) || !set.theme) return { ok: false, error: 'give the day a theme' };
  if (!set.hack_theme) return { ok: false, error: 'give the hack round a theme' };
  for (const [key, label] of [['words', 'words'], ['hack_words', 'hack words']]) {
    if (set[key].length !== 12) return { ok: false, error: 'enter exactly 12 ' + label };
    const bad = set[key].find((w) => !/^[A-Z]{5}$/.test(w));
    if (bad !== undefined) return { ok: false, error: '“' + bad + '” is not exactly 5 letters' };
    if (new Set(set[key]).size !== 12) return { ok: false, error: 'the 12 ' + label + ' must all be different' };
  }
  for (const [key, length, label] of [['word_seeds', 12, 'word'], ['number_seeds', 10, 'number'], ['symbol_seeds', 10, 'symbol'],
    ['hack_word_seeds', 12, 'hack word'], ['hack_symbol_seeds', 10, 'hack symbol']]) {
    const values = (Array.isArray(s[key]) ? s[key] : []).map((v) => (v === '' || v == null ? NaN : Number(v)));
    if (values.length !== length || values.some((v) => !Number.isInteger(v) || v < 0 || v > SEED_MAX) || !values.some((v) => v > 0)) {
      return { ok: false, error: label + ' weights must be ' + length + ' whole numbers from 0 to ' + SEED_MAX };
    }
    set[key] = values;
  }
  return { ok: true, set };
}

// What the browser may see. Seed weights, pick counts and rankings are never included.
function view(day, run) {
  const results = (run && run.rounds) || [];
  return {
    ok: true,
    date: day.date,
    round: results.length,
    over: results.length >= ROUNDS.length,
    total: results.reduce((sum, r) => sum + r.points, 0),
    rounds: ROUNDS.map((r, i) => ({
      kind: r.kind,
      tip: r.tip,
      theme: r.kind === 'hack' ? day.hack_theme : day.theme,
      codes: totalCodes(day, i),
      slots: r.parts.length,
      trays: TYPES.filter((t) => r.parts.includes(t)).map((type) => ({
        type, first: FIRST[type], take: r.parts.filter((p) => p === type).length, chips: chipsFor(day, i, type),
      })),
    })),
    results: results.map((r) => ({ code: r.code, rank: Math.max(1, Math.round(r.rank)), total: r.total, points: r.points })),
  };
}

module.exports = {
  breachEnabled, ROUNDS, ORDERS, NUMBERS, SYMBOLS, FIRST, chipsFor, chipText, totalCodes, validCode, indexOf, codeAt, codeKey, addCode,
  weigh, rankOf, pointsFor,
  score, top, replay, shiftDate, readySets, setForDate, buildDay, checkSet, view,
};
