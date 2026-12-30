// When a round started, so a score posted impossibly soon (or long after a timed round) can be refused.
// The limits are far looser than any real player: they stop instant scripted posts without blocking slow phones.
// On for staging and production; off anywhere else (local runs, tests).
const { projectId, STAGING_PROJECT } = require('./instanceLimits');
const PRODUCTION_PROJECT = 'kagedaily';

const startChecksEnabled = (env) => [STAGING_PROJECT, PRODUCTION_PROJECT].includes(projectId(env));

const TIMED = ['staircase', 'word-chain'];
// A 60 second round, plus room for a slow connection or a page left in the background.
const LATE_AFTER_SECONDS = 300;
const COLLECTION = 'kagedaily_starts';
const startPath = (game, date, uid) => `${COLLECTION}/${game}_${date}_${uid}`;

// The least time it could take to enter what the player says they did.
function minSeconds(game, proof) {
  const p = proof || {};
  if (game === 'madehere') return Math.min(Array.isArray(p.pins) ? p.pins.length : 0, 5) * 1.5;
  const words = (Array.isArray(p.words) ? p.words : Array.isArray(p.chain) ? p.chain : []).slice(0, 40);
  const letters = words.reduce((n, w) => n + Math.min(String(w || '').length, 30), 0);
  // 15 letters a second is far beyond thumbs on a phone; a chain word also takes a moment to think of.
  return Math.max(letters / 15, game === 'word-chain' ? words.length * 0.7 : 0);
}

// Why the score can't be accepted, or null when its timing is possible. Times are milliseconds.
function timingError(game, proof, startedAt, now) {
  if (startedAt == null) return 'round start not recorded';
  const seconds = (now - startedAt) / 1000;
  if (seconds < minSeconds(game, proof)) return 'too fast';
  if (TIMED.includes(game) && seconds > LATE_AFTER_SECONDS) return 'too late';
  return null;
}

// The first start of a day's round wins; later calls change nothing.
async function recordStart(db, game, date, uid, now, test) {
  try {
    await db.doc(startPath(game, date, uid)).create({ game, date, uid, at: now, ...(test ? { test: true } : {}) });
  } catch (err) {
    if (err.code !== 6) throw err; // 6 = already exists
  }
}

async function startedAt(db, game, date, uid) {
  const snap = await db.doc(startPath(game, date, uid)).get();
  if (!snap.exists) return null;
  const at = snap.data().at;
  return at.toMillis ? at.toMillis() : new Date(at).getTime();
}

module.exports = { startChecksEnabled, timingError, minSeconds, recordStart, startedAt, startPath, LATE_AFTER_SECONDS };
