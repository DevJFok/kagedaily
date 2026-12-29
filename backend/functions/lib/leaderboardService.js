// Cross-game daily leaderboard. One entry per auth uid (Google or anonymous) per game day.
// Updated when a daily score is saved with a verified uid.
// Production homepage games: Entendre, Staircase, Gallery, Which First, Word Chain.
// MadeHere is staging-only and is added only when this process runs in the staging project.
const registry = require('./games');
const { orderUpEnabled } = require('./orderupService');
const { breachEnabled } = require('./breachService');
const { stockEnabled } = require('./stockService');
// The list itself is in games.js. These five save scores everywhere; MadeHere, OrderUp, Breach (staging only) and
// the stock game are added by gamesFor.
const GAMES = registry.ids((g) => !['madehere', 'orderup', 'breach', 'stock'].includes(g.id));

// OrderUp and the stock game run in the staging and production projects. The stock game is archived.
function gamesFor(env = process.env) {
  const on = { orderup: orderUpEnabled(env), breach: breachEnabled(env), stock: stockEnabled(env) };
  return GAMES.concat(registry.ids((g) => !GAMES.includes(g.id) && on[g.id] !== false));
}

function viewsFor(env = process.env) {
  return ['overall'].concat(BOARD_GAMES);
}

// The board shows only the current games. Archived games still save scores.
const BOARD_GAMES = registry.ids((g) => g.on_leaderboard && (g.id !== 'orderup' || orderUpEnabled(process.env))
  && (!g.staging_only || breachEnabled(process.env)));

const VIEWS = ['overall'].concat(BOARD_GAMES);
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 500;
const { isOffensive } = require('./nameFilter');
const HANDLE_RE = /^[A-Za-z0-9_-]{3,16}$/;

const ADJECTIVES = [
  'Swift', 'Bright', 'Calm', 'Bold', 'Keen', 'Lucky', 'Quiet', 'Wild', 'Clever', 'Brave',
  'Nimble', 'Sunny', 'Cosmic', 'Hidden', 'Rapid', 'Gentle', 'Mighty', 'Silver', 'Coral', 'Amber',
];
const NOUNS = [
  'Otter', 'Kite', 'Pine', 'Fox', 'Heron', 'Maple', 'Sparrow', 'Cedar', 'Finch', 'River',
  'Comet', 'Pebble', 'Willow', 'Falcon', 'Orchid', 'Badger', 'Harbor', 'Canyon', 'Lumen', 'Quill',
];

function leaderboardPlayersPath(date) {
  return `leaderboards/${date}/players`;
}

function leaderboardEntryPath(date, uid) {
  return `${leaderboardPlayersPath(date)}/${uid}`;
}

function profilePath(uid) {
  return `profiles/${uid}`;
}

function gameScorePath(gameId, uid, date) {
  return `scores/${gameId}/${uid}/${date}`;
}

function otherGames(gameId, env = process.env) {
  return gamesFor(env).filter((g) => g !== gameId);
}

// Paths for every other homepage game’s daily score for this uid/date.
function otherGameScorePaths(gameId, uid, date) {
  return otherGames(gameId).map((g) => ({ gameId: g, path: gameScorePath(g, uid, date) }));
}

// Back-compat: first other game (older two-game helpers/tests).
function otherGame(gameId) {
  return otherGames(gameId)[0] || 'entendre';
}

function otherGameScorePath(gameId, uid, date) {
  return gameScorePath(otherGame(gameId), uid, date);
}

// Chosen / random handles: 3–16 letters, digits, _ or -.
function publicHandle(raw) {
  const cleaned = String(raw == null ? '' : raw).trim().slice(0, 16);
  if (HANDLE_RE.test(cleaned) && !isOffensive(cleaned)) return cleaned;
  return '';
}

function randomHandle(seed) {
  let n = typeof seed === 'number' ? seed >>> 0 : Math.floor(Math.random() * 0xffffffff);
  const adj = ADJECTIVES[n % ADJECTIVES.length];
  n = Math.floor(n / ADJECTIVES.length) ^ 0x9e3779b9;
  const noun = NOUNS[n % NOUNS.length];
  const num = (n % 90) + 10;
  return publicHandle(adj + noun + num) || 'Player' + String(num);
}

function scoreOf(doc) {
  if (!doc || typeof doc !== 'object') return null;
  if (typeof doc.score === 'number' && Number.isFinite(doc.score)) return doc.score;
  if (typeof doc.total === 'number' && Number.isFinite(doc.total)) return doc.total;
  return null;
}

function resolveName({ name, previous, profile }) {
  // The saved name wins, so a browser cannot post under a different one than the player chose.
  return publicHandle(profile && profile.handle)
    || publicHandle(name)
    || publicHandle(previous && previous.name)
    || '';
}

function emptyScores(env = process.env) {
  const scores = {};
  gamesFor(env).forEach((g) => { scores[g] = null; });
  return scores;
}

// Builds the entry written under leaderboards/{date}/players/{uid}.
// otherScores: { [gameId]: number|null } for every game except the one being saved.
function buildEntry({ uid, name, gameId, score, otherScores, otherScore, previous, profile, now, flags }) {
  const games = gamesFor();
  const scores = emptyScores();
  let total = 0;
  // When each game's score was first saved, to break ties.
  const reached = {};
  games.forEach((g) => {
    const at = g === gameId ? now.getTime() : previous && previous[`${g}_at`];
    if (at) reached[`${g}_at`] = at;
  });
  games.forEach((g) => {
    let v = null;
    if (g === gameId) {
      v = typeof score === 'number' ? score : null;
    } else if (otherScores && typeof otherScores[g] === 'number') {
      v = otherScores[g];
    } else if (typeof otherScore === 'number' && (g === otherGame(gameId) || games.length === 2)) {
      // Legacy single-otherScore path (two-game era / older tests).
      v = otherScore;
    } else if (previous && typeof previous[g] === 'number') {
      v = previous[g];
    }
    scores[g] = v;
    if (typeof v === 'number') total += v;
  });
  const handle = resolveName({ name, previous, profile }) || randomHandle();
  return {
    uid,
    name: handle,
    ...scores,
    total,
    ...reached,
    // Kept for the top-three popup and recaps: the closest MadeHere pin, and whether this is a test account.
    ...keptFlags(previous, flags),
    updated_at: now,
  };
}

// The test robot's rounds are saved like anyone's but only the robot itself sees its row.
function boardRows(docs, uid) {
  return docs.filter((d) => !d.robot || (!!uid && d.uid === uid));
}

function keptFlags(previous, flags) {
  const out = {};
  if ((previous && previous.robot) || (flags && flags.robot)) out.robot = true;
  const km = flags && typeof flags.pinKm === 'number' ? flags.pinKm : previous && previous.madehere_km;
  if (typeof km === 'number') out.madehere_km = km;
  return out;
}

function dayMax(docs, field) {
  let max = 0;
  docs.forEach((row) => {
    const v = row && row[field];
    if (typeof v === 'number' && v > max) max = v;
  });
  return max;
}

function dayMaxes(docs) {
  const maxes = {};
  BOARD_GAMES.forEach((g) => { maxes[g] = dayMax(docs, g); });
  return maxes;
}

const PAR = Object.fromEntries(registry.REGISTRY.map((x) => [x.id, x.par]));

// A game is worth 0-100: the score over that game's par (100 for every live game).
function gamePoints(score, max, par) {
  const full = par || max || 0;
  if (typeof score !== 'number' || !(full > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((100 * score) / full)));
}

// Overall is the points of every game added up (a game not played adds 0).
function overallScore(row, maxes) {
  const m = maxes && typeof maxes === 'object' ? maxes : {};
  return BOARD_GAMES.reduce((sum, g) => sum + gamePoints(row[g], m[g], PAR[g]), 0);
}

function gamesPlayed(row) {
  return BOARD_GAMES.reduce((n, g) => n + (row[g] != null ? 1 : 0), 0);
}

function compareOverall(a, b, maxes) {
  const oa = overallScore(a, maxes);
  const ob = overallScore(b, maxes);
  if (ob !== oa) return ob - oa;
  if (gamesPlayed(b) !== gamesPlayed(a)) return gamesPlayed(b) - gamesPlayed(a);
  const at = (row) => Math.max(0, ...BOARD_GAMES.map((g) => row[`${g}_at`] || 0)) || Infinity;
  if (at(a) !== at(b)) return at(a) - at(b);
  return String(a.name || '').localeCompare(String(b.name || ''));
}

function compareGame(field) {
  return (a, b) => {
    const va = typeof a[field] === 'number' ? a[field] : -1;
    const vb = typeof b[field] === 'number' ? b[field] : -1;
    if (vb !== va) return vb - va;
    const ta = a[`${field}_at`] || Infinity, tb = b[`${field}_at`] || Infinity;
    if (ta !== tb) return ta - tb; // the same score: whoever got there first
    return String(a.name || '').localeCompare(String(b.name || ''));
  };
}

function normalizeLimit(raw) {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, n);
}

function normalizeView(raw) {
  const v = String(raw == null ? 'overall' : raw).trim().toLowerCase();
  return viewsFor().includes(v) ? v : 'overall';
}

function publicRow(row, view, rank, maxes) {
  const base = {
    rank,
    name: publicHandle(row.name) || 'Player',
  };
  const games = gamesFor();
  games.forEach((g) => {
    base[g] = typeof row[g] === 'number' ? row[g] : null;
  });
  if (games.includes(view)) {
    return { ...base, score: row[view] };
  }
  return {
    ...base,
    overall: overallScore(row, maxes),
    points: Object.fromEntries(BOARD_GAMES.filter((g) => base[g] != null).map((g) => [g, gamePoints(row[g], maxes && maxes[g], PAR[g])])),
    total: typeof row.total === 'number' ? row.total : 0,
  };
}

// Full ranking for a view (keeps uid for the sticky “you” lookup).
// Every live game is out of 100 from SCALE_FROM. Rows saved on the older scales are shown converted. A score
// saved by the current code carries `<game>_at`, so one without it on an old day is on the old scale.
const SCALE_FROM = '2026-12-28';
const OLD_MAX = { madehere: 200, staircase: 100, 'word-chain': 900, orderup: 420 };

function toCurrentScale(row, date) {
  let out = row;
  Object.keys(OLD_MAX).forEach((g) => {
    let v = row && row[g];
    if (typeof v !== 'number') return;
    const thousands = g === 'madehere' && v > 200; // MadeHere's first scale
    if (!thousands && !(date && date <= SCALE_FROM && !row[`${g}_at`])) return;
    if (thousands) v = (v * 200) / 26200;
    out = { ...out, [g]: Math.min(100, Math.round((v * 100) / OLD_MAX[g])) };
  });
  return out;
}

function rankAll(allDocs, view, date) {
  const docs = allDocs.map((row) => toCurrentScale(row, date));
  const v = normalizeView(view);
  if (BOARD_GAMES.includes(v)) {
    const field = v;
    return docs.filter((d) => typeof d[field] === 'number')
      .slice()
      .sort(compareGame(field))
      .map((row, i) => ({ ...publicRow(row, v, i + 1), uid: row.uid || null }));
  }
  const maxes = dayMaxes(docs);
  return docs.filter((d) => gamesPlayed(d) > 0)
    .sort((a, b) => compareOverall(a, b, maxes))
    .map((row, i) => ({ ...publicRow(row, 'overall', i + 1, maxes), uid: row.uid || null }));
}

function stripUid(row) {
  const { uid, ...rest } = row;
  return rest;
}

// Public rows for the homepage. Optional meUid adds `me` (full-board rank, even outside the limit).
// extra(uid), if given, adds fields (streak, champion) to each row before the uid is removed.
function formatBoard(docs, limit, view, meUid, date, extra) {
  // Equal scores share a place (1, 1, 1, 4). The order among them stays: whoever got there first.
  const ranked = rankAll(docs, view, date);
  const scoreOn = (row) => (normalizeView(view) === 'overall' ? row.overall : row.score);
  let place = 0;
  ranked.forEach((row, i) => {
    if (!i || scoreOn(row) !== scoreOn(ranked[i - 1])) place = i + 1;
    row.rank = place;
  });
  const open = (row) => stripUid(extra && row.uid ? { ...row, ...extra(row.uid) } : row);
  const entries = ranked.slice(0, normalizeLimit(limit)).map(open);
  let me = null;
  if (meUid) {
    const found = ranked.find((row) => row.uid === meUid);
    me = found ? open(found) : null;
  }
  return { entries, me };
}

// Back-compat helper used by older tests.
function formatEntries(docs, limit, view) {
  return formatBoard(docs, limit, view, null).entries;
}

module.exports = {
  boardRows,
  GAMES,
  VIEWS,
  BOARD_GAMES,
  gamesFor,
  viewsFor,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  HANDLE_RE,
  leaderboardPlayersPath,
  leaderboardEntryPath,
  profilePath,
  gameScorePath,
  otherGames,
  otherGameScorePaths,
  otherGame,
  otherGameScorePath,
  publicHandle,
  randomHandle,
  scoreOf,
  resolveName,
  emptyScores,
  buildEntry,
  dayMax,
  dayMaxes,
  gamePoints,
  overallScore,
  gamesPlayed,
  compareOverall,
  compareGame,
  normalizeLimit,
  normalizeView,
  publicRow,
  rankAll,
  formatBoard,
  formatEntries,
};
