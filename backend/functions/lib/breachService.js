// Breach: rules only, no Firebase. A game bot "cracks" codes by guessing the most predictable first.
// Nothing here calls an AI model. Staging only until it is approved for production.
const { projectId, STAGING_PROJECT } = require('./instanceLimits');

const breachEnabled = (env) => projectId(env) === STAGING_PROJECT;

const NUMBERS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const SYMBOLS = ['!', '@', '#', '$', '*', '?'];
const ROUNDS = [
  { kind: 'defend', slots: ['emoji', 'number'], tip: 'Only 60 codes exist here, so the bot needs very few guesses.' },
  { kind: 'defend', slots: ['word', 'number', 'symbol'], tip: 'A third slot took this to 720 codes. Every slot multiplies the bot’s work.' },
  { kind: 'defend', slots: ['word', 'emoji', 'number', 'symbol'], tip: '4,320 codes. Longer only helps if your picks are not the obvious ones.' },
  { kind: 'hack', slots: ['emoji', 'number'], tip: 'The obvious code falls first. That is why attackers try it first.' },
];
const BASE = 200;
const SEED_MAX = 1000;

function chipsFor(set, round, type) {
  const hack = ROUNDS[round].kind === 'hack';
  if (type === 'word') return set.words;
  if (type === 'emoji') return hack ? set.hack_emoji : set.emoji;
  return type === 'number' ? NUMBERS : SYMBOLS;
}

function seedsFor(set, round, type) {
  const hack = ROUNDS[round].kind === 'hack';
  if (type === 'word') return set.word_seeds;
  if (type === 'emoji') return hack ? set.hack_emoji_seeds : set.emoji_seeds;
  if (type === 'number') return hack ? set.hack_number_seeds : set.number_seeds;
  return set.symbol_seeds;
}

// A code is one chip index per slot; its number counts up with the last slot moving fastest.
const sizes = (set, round) => ROUNDS[round].slots.map((t) => chipsFor(set, round, t).length);
const totalCodes = (set, round) => sizes(set, round).reduce((a, b) => a * b, 1);

function validCode(set, round, code) {
  const n = sizes(set, round);
  return Array.isArray(code) && code.length === n.length && code.every((c, i) => Number.isInteger(c) && c >= 0 && c < n[i]);
}

const indexOf = (set, round, code) => sizes(set, round).reduce((at, n, i) => at * n + code[i], 0);

function codeAt(set, round, index) {
  const n = sizes(set, round);
  const code = new Array(n.length);
  for (let i = n.length - 1, left = index; i >= 0; i--) { code[i] = left % n[i]; left = Math.floor(left / n[i]); }
  return code;
}

// counts: { players, picks: { slot: { chip: n } }, codes: { "a_b": n } }
const codeKey = (code) => code.join('_');

// Weight = 200 x product of chip shares + players who locked that exact code. Kept scaled by the product of the slot
// totals (the same for every code in a round) so that equal weights compare exactly.
function weigh(set, round, counts) {
  const c = counts || {};
  const per = ROUNDS[round].slots.map((type, slot) => {
    const picks = (c.picks && c.picks[slot]) || {};
    return seedsFor(set, round, type).map((seed, chip) => seed + (picks[chip] || 0));
  });
  const scale = per.reduce((p, list) => p * list.reduce((a, b) => a + b, 0), 1);
  let weights = [BASE];
  per.forEach((list) => {
    const next = [];
    weights.forEach((w) => list.forEach((n) => next.push(w * n)));
    weights = next;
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
const ordered = (weights) => weights.map((w, i) => i).sort((a, b) => weights[b] - weights[a] || mix(a) - mix(b));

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

const CONTENT = ['theme', 'words', 'word_seeds', 'emoji', 'emoji_seeds', 'number_seeds', 'symbol_seeds', 'hack_theme', 'hack_emoji', 'hack_emoji_seeds', 'hack_number_seeds'];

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
    emoji: list(s.emoji),
    hack_theme: text(s.hack_theme, 80),
    hack_emoji: list(s.hack_emoji),
  };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(set.id) || !set.theme) return { ok: false, error: 'give the day a theme' };
  if (!set.hack_theme) return { ok: false, error: 'give the hack round a theme' };
  if (set.words.length !== 12) return { ok: false, error: 'enter exactly 12 words' };
  const badWord = set.words.find((w) => !/^[A-Z]{5}$/.test(w));
  if (badWord !== undefined) return { ok: false, error: '“' + badWord + '” is not exactly 5 letters' };
  if (new Set(set.words).size !== 12) return { ok: false, error: 'the 12 words must all be different' };
  for (const [key, label] of [['emoji', 'emoji'], ['hack_emoji', 'hack emoji']]) {
    if (set[key].length !== 6 || set[key].some((e) => !e) || new Set(set[key]).size !== 6) return { ok: false, error: 'enter 6 different ' + label };
  }
  for (const [key, length, label] of [['word_seeds', 12, 'word'], ['emoji_seeds', 6, 'emoji'], ['number_seeds', 10, 'number'],
    ['symbol_seeds', 6, 'symbol'], ['hack_emoji_seeds', 6, 'hack emoji'], ['hack_number_seeds', 10, 'hack number']]) {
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
      slots: r.slots.map((type) => ({ type, chips: chipsFor(day, i, type) })),
    })),
    results: results.map((r) => ({ code: r.code, rank: Math.max(1, Math.round(r.rank)), total: r.total, points: r.points })),
  };
}

module.exports = {
  breachEnabled, ROUNDS, NUMBERS, SYMBOLS, chipsFor, totalCodes, validCode, indexOf, codeAt, codeKey, weigh, rankOf, pointsFor,
  score, top, replay, shiftDate, readySets, setForDate, buildDay, checkSet, view,
};
