// Cloud Function: POST /score. Runs under the project's own service account, so no key is needed.
const { setGlobalOptions } = require('firebase-functions/v2');
const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { submitScore, nearToday } = require('./lib/scoreService');
const { isArchived } = require('./lib/games');
const { verifyScore, VERIFIED } = require('./lib/verifyScore');
const roundStart = require('./lib/roundStart');
const dailyTotals = require('./lib/dailyTotals');
const themeClash = require('./lib/themeClash');
const pastDay = require('./lib/pastDay');
const wordChainDaily = require('./shared/word-chain-daily');
const staircaseDaily = require('./shared/staircase-daily');
const { createFirestoreStore } = require('./lib/firestoreStore');
const { withinLimit, clientKey } = require('./lib/rateLimit');
const { createRateLimitStore } = require('./lib/rateLimitStore');
const { maxInstancesFor, projectId, STAGING_PROJECT } = require('./lib/instanceLimits');
const {
  gamesFor, leaderboardEntryPath, profilePath,
  BOARD_GAMES, formatBoard, normalizeLimit, normalizeView, publicHandle, rankAll,
  boardRows,
} = require('./lib/leaderboardService');
const rewards = require('./lib/rewards');
const friends = require('./lib/friendsService');
const pastDays = new Map();
const {
  seedProducts, publicProduct, validateProduct, dailyIds, liveProducts, catalogSeedKey,
} = require('./lib/madeHereCatalog');
const madeHereReveal = require('./lib/madeHereReveal');
const { playerRequest } = require('./lib/playerAdmin');
const { podiumFor } = require('./lib/podium');
const { orderUpEnabled, view, dayOver, totalScore, readyTopics, checkTopic, ROUNDS } = require('./lib/orderupService');
const { createOrderUpStore } = require('./lib/orderupStore');
const orderUpPractice = require('./lib/orderupPractice');
const orderUpRoom = require('./lib/orderupRoom');
const feedback = require('./lib/feedback');
const breach = require('./lib/breachService');
const { createBreachStore } = require('./lib/breachStore');
const photos = require('./lib/madeHerePhotos');
const media = require('./lib/media');
const items = require('./lib/items');
const { createMadeHereStore } = require('./lib/madeHereDays');
const madeHereHq = require('./lib/madeHereHq');
const stock = require('./lib/stockService');
const { createStockStore } = require('./lib/stockStore');

if (!admin.apps.length) admin.initializeApp();

// Staging's regional Cloud Run CPU quota is tight. Fractional CPU (forces concurrency 1)
// keeps each revision healthcheck cheaper so one-at-a-time deploys stay under quota.
// Production keeps the Gen2 defaults (1 CPU, concurrency 80).
if (projectId(process.env) === STAGING_PROJECT) {
  setGlobalOptions({ region: 'us-central1', cpu: 0.5, concurrency: 1 });
}

const ALLOWED_ORIGINS = ['https://kagedaily.com', 'https://staging.kagedaily.com'];

// App Check. Requests without a valid token are refused with 401. Production monitor logs through
// 2026-12-08 were valid, so enforcement is on for both projects.
const APP_CHECK_ENFORCE = true;

// The game's day: the puzzle and the per-device word cap both turn over at midnight New York time.
const GAME_TIME_ZONE = 'America/New_York';
function gameDate(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: GAME_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

// Browser posts send text/plain, so the body may arrive as a raw string rather than parsed JSON.
function bodyOf(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const raw = req.rawBody ? req.rawBody.toString('utf8') : (typeof req.body === 'string' ? req.body : '');
  try { return raw ? JSON.parse(raw) : {}; } catch (e) { return {}; }
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Vary', 'Origin');
  }
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Firebase-AppCheck, X-KD-Test');
}

// Checks the App Check token and logs the result. Returns true when the request may continue.
async function appCheckAllows(req, endpoint) {
  const token = req.get('X-Firebase-AppCheck');
  let status = 'missing';
  if (token) {
    try { await admin.appCheck().verifyToken(token); status = 'valid'; } catch (e) { status = 'invalid'; }
  }
  console.log(JSON.stringify({ appcheck: status, endpoint, enforced: APP_CHECK_ENFORCE }));
  return status === 'valid' || !APP_CHECK_ENFORCE;
}

// A signed-in request must come with a Firebase ID token. The uid is taken from the token, never from the body.
async function verifiedUid(req) {
  const user = await verifiedUser(req);
  return user ? user.uid : null;
}

// Same as verifiedUid. Google and anonymous tokens both count (leaderboard includes both).
async function verifiedUser(req) {
  const m = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
  if (!m) return null;
  try {
    const decoded = await admin.auth().verifyIdToken(m[1]);
    return { uid: decoded.uid, anonymous: !!(decoded.firebase && decoded.firebase.sign_in_provider === 'anonymous'), admin: decoded.admin === true };
  } catch (e) {
    return null;
  }
}

// What the server reads to score a round itself.
function scoreSources() {
  const db = admin.firestore();
  const read = async (ref) => {
    const snap = await db.doc(ref).get();
    return snap.exists ? snap.data() : null;
  };
  return {
    // Today's five are chosen here if nobody has loaded the game yet.
    madeHereDay: (date) => madeHereStore().day(date, gameDate(new Date())),
    madeHerePins: (uid, date) => madeHereReveal.createPinStore(db).read(uid, date),
    word: (word) => read(`kagedaily_words/${word}`),
    scheduled: async (game, date) => {
      if (game === 'staircase') {
        const [stair, chain] = await Promise.all([read(`kagedaily_staircase_archive/${date}`), read(`${LETTER_ARCHIVE}/${date}`)]);
        return themeClash.staircaseScheduled(date, (stair || {}).category, (chain || {}).theme);
      }
      const day = (await read(`${LETTER_ARCHIVE}/${date}`)) || {};
      return String((game === 'word-chain-theme' ? day.theme : day.letter) || '').toLowerCase();
    },
  };
}

// Records when a round started (staging only), so the score endpoint can tell an impossible time.
if (roundStart.startChecksEnabled(process.env)) {
  exports.start = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(10) }, async (req, res) => {
    cors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
    if (!(await appCheckAllows(req, 'start'))) return res.status(401).json({ ok: false, error: 'app check failed' });
    if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'start', limit: 60, now: new Date() }))) {
      return res.status(429).json({ ok: false, error: 'too many requests' });
    }
    try {
      const uid = await verifiedUid(req);
      if (!uid) return res.status(401).json({ ok: false, error: 'sign-in token required' });
      const body = bodyOf(req);
      const game = String(body.game_id || '');
      const date = String(body.date || '');
      const now = new Date();
      if (!VERIFIED.includes(game) || !nearToday(date, now)) return res.status(400).json({ ok: false, error: 'bad request' });
      await roundStart.recordStart(admin.firestore(), game, date, uid, now, req.get('X-KD-Test') === '1');
      return res.json({ ok: true });
    } catch (err) {
      console.error('start failed', err && err.message);
      return res.status(500).json({ ok: false, error: 'server error' });
    }
  });
}

exports.score = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(10) }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });

  if (!(await appCheckAllows(req, 'score'))) return res.status(401).json({ ok: false, error: 'app check failed' });
  if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'score', limit: 60, now: new Date() }))) {
    return res.status(429).json({ ok: false, error: 'too many requests' });
  }
  try {
    const body = bodyOf(req);
    // Archived games are admin-only now and take no new scores.
    const asked = String(body.game_id || 'entendre').trim().toLowerCase();
    if (isArchived(asked)) return res.status(400).json({ ok: false, error: 'game is archived' });
    // The test robot is kept off the board. It and admins are also left out of saved pin distances.
    const robot = req.get('X-KD-Test') === '1';
    let test = req.get('X-KD-Test') === '1';
    if (body.uid) {
      const user = await verifiedUser(req);
      if (!user) return res.status(401).json({ ok: false, error: 'sign-in token required' });
      body.uid = user.uid;
      test = test || user.admin;
      // Keep client display_name (chosen/random handle). Do not replace with Google account name.
    }
    const checked = await verifyScore(body, scoreSources());
    if (!checked.ok) return res.status(400).json(checked);
    if (roundStart.startChecksEnabled(process.env) && VERIFIED.includes(asked)) {
      // body.uid was replaced by the token's uid above; without one there is no start to compare with.
      const at = body.uid ? await roundStart.startedAt(admin.firestore(), asked, checked.body.date, body.uid) : null;
      const late = roundStart.timingError(asked, body.proof, at, Date.now());
      if (late) return res.status(400).json({ ok: false, error: late });
    }
    const result = await submitScore(createFirestoreStore(), checked.body, new Date(), { test, robot, pinKm: checked.pinKm });
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('score submit failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// The theme each game ran on a date (today or earlier; the caller rejects later dates).
async function themesOn(db, date) {
  const read = async (ref) => (await db.doc(ref).get()).data() || {};
  const id = admin.firestore.FieldPath.documentId();
  const stats = async (game) => (await db.collection(`stats/${game}/daily`).where(id, '>=', `${date}_`).where(id, '<', `${date}_\uf8ff`).get())
    .docs.map((d) => ({ id: d.id, count: d.data().n }));
  const [stairStats, stair, chainStats, chain, orderUp, madeHere] = await Promise.all([
    stats('staircase'), read(`kagedaily_staircase_archive/${date}`), stats('word-chain'), read(`${LETTER_ARCHIVE}/${date}`),
    read(`kagedaily_orderup_schedule/${date}`), madeHereStore().stored(date),
  ]);
  return dailyTotals.themesFor({
    date, stairStats, stairScheduled: themeClash.staircaseScheduled(date, stair.category, chain.theme), chainStats, chain, orderUp, madeHere,
    autoStaircase: staircaseDaily.autoCategory,
    autoWordChain: wordChainDaily.themeForDate, autoLetter: wordChainDaily.letterForDate,
  });
}

// Read-only totals for the owner's report. GET /api/daily-totals?date=YYYY-MM-DD (New York date, default today).
// Public: numbers and each game's theme only; rate limited, and each date is worked out at most once every ten minutes.
const totalsCache = new Map();
exports.dailyTotals = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  res.set('Cache-Control', 'no-store');
  if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'totals', limit: 20, now: new Date() }))) {
    return res.status(429).json({ ok: false, error: 'too many requests' });
  }
  const today = gameDate(new Date());
  const date = String(req.query.date || today);
  if (!dailyTotals.validDate(date, today)) return res.status(400).json({ ok: false, error: 'bad date' });
  try {
    let hit = totalsCache.get(date);
    if (!hit || Date.now() - hit.at > 10 * 60 * 1000) {
      const db = admin.firestore();
      const byDate = async (name) => (await db.collection(name).where('date', '==', date).get()).docs.map((d) => d.data());
      const [starts, runs, rows] = await Promise.all([byDate('kagedaily_starts'), byDate('kagedaily_orderup_runs'), boardSummary.readRows(db, date)]);
      const uids = [...new Set([...starts, ...runs, ...rows].map((d) => d.uid).filter(Boolean))];
      const admins = new Set();
      for (let i = 0; i < uids.length; i += 100) {
        const found = await admin.auth().getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
        for (const u of found.users) if (u.customClaims && u.customClaims.admin === true) admins.add(u.uid);
      }
      const owners = await Promise.all(dailyTotals.COUNTED_PLAYERS
        .map(async (name) => ((await db.doc(`handles/${name}`).get()).data() || {}).uid));
      // A theme that can't be read must not cost the report its numbers.
      const themes = await themesOn(db, date).catch((err) => { console.error('daily themes failed', err && err.message); return null; });
      hit = { at: Date.now(), games: dailyTotals.countTotals({ starts, runs, rows, admins, counted: dailyTotals.countedUids(rows, owners) }), themes };
      totalsCache.set(date, hit);
    }
    res.set('Cache-Control', 'public, max-age=300, s-maxage=600');
    return res.json({ ok: true, date, games: hit.games, themes: hit.themes });
  } catch (err) {
    console.error('daily totals failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// What ran in OrderUp on a past day, for the recap pages. GET /api/orderup-day?date=YYYY-MM-DD.
// Past dates only, no player data, rate limited. It reads the stored day and never builds one.
exports.orderupDay = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  res.set('Cache-Control', 'no-store');
  if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'orderupday', limit: 20, now: new Date() }))) {
    return res.status(429).json({ ok: false, error: 'too many requests' });
  }
  const date = String(req.query.date || '');
  if (!pastDay.validPast(date, gameDate(new Date()))) return res.status(400).json({ ok: false, error: 'bad date' });
  try {
    const snap = await admin.firestore().doc(`kagedaily_orderup_schedule/${date}`).get();
    const day = snap.exists && Array.isArray(snap.data().topics) ? snap.data() : null;
    if (!day) return res.status(404).json({ ok: false, error: 'no day stored' });
    res.set('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    return res.json({ ok: true, date, topics: pastDay.publicDay(day) });
  } catch (err) {
    console.error('past day failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// The signed-in player's own daily scores, newest 60 days: { ok, scores: { 'YYYY-MM-DD': score } }.
// Served at /api/my-scores. Reads scores/{game}/{uid}/{date}, written by the score API. Never cached.
// ?game=staircase reads Staircase; anything else (or omitted) reads Entendre.
// The documents are read unsorted and sorted here, so Firestore needs no extra index. One player has few documents.
exports.myScores = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(10) }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  res.set('Cache-Control', 'no-store');
  if (!(await appCheckAllows(req, 'myScores'))) return res.status(401).json({ ok: false, error: 'app check failed' });
  if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'myscores', limit: 60, now: new Date() }))) {
    return res.status(429).json({ ok: false, error: 'too many requests' });
  }
  const uid = await verifiedUid(req);
  if (!uid) return res.status(401).json({ ok: false, error: 'sign-in token required' });
  const gameId = String(req.query.game || 'entendre').trim().toLowerCase();
  if (!gamesFor().includes(gameId)) return res.status(400).json({ ok: false, error: 'unknown game' });
  try {
    const snap = await admin.firestore().collection(`scores/${gameId}/${uid}`).get();
    const docs = snap.docs.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.id))
      .sort((x, y) => (x.id < y.id ? 1 : -1)).slice(0, 60);
    const scores = {};
    docs.forEach((d) => {
      const v = d.data() || {};
      const s = typeof v.score === 'number' ? v.score : (typeof v.total === 'number' ? v.total : null);
      if (s !== null) scores[d.id] = s;
    });
    return res.json({ ok: true, scores });
  } catch (err) {
    console.error('my scores read failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Player word submissions. Device ID is hashed before it is stored.
const crypto = require('crypto');
const { onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { intake } = require('./lib/intake');
const { createIntakeStore, createDecisionStore } = require('./lib/reviewStore');
const { fixReason } = require('./lib/approval');
const boardSummary = require('./lib/boardSummary');
const handles = require('./lib/handles');
const { decideReview, undoReview } = require('./lib/reviewService');
const { buildWordPayload } = require('./lib/wordPayload');
const { buildGalleryImagePayload } = require('./lib/galleryImagePayload');
const { buildArchivePayload } = require('./lib/archivePayload');
const { released, cacheSeconds } = require('./lib/releaseGate');
const { summarize, statsPathFor, endlessStatsPathFor } = require('./lib/statsService');
const { normCategory, CATEGORY } = require('./lib/validateScore');
const { incrementWord, readPopularity } = require('./lib/staircasePopularity');

function createPopularityStore() {
  const db = admin.firestore();
  function collectionRef(path) {
    const parts = String(path).split('/').filter(Boolean);
    let ref = db;
    for (let i = 0; i < parts.length; i++) {
      ref = i % 2 === 0 ? ref.collection(parts[i]) : ref.doc(parts[i]);
    }
    return ref;
  }
  return {
    doc(path) { return db.doc(path); },
    runTransaction(fn) { return db.runTransaction(fn); },
    async list(prefix) {
      const snap = await collectionRef(prefix).get();
      return snap.docs.map((d) => ({ id: d.id, data: d.data() || {} }));
    },
  };
}

exports.submitWord = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(10) }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
  if (!(await appCheckAllows(req, 'submitWord'))) return res.status(401).json({ ok: false, error: 'app check failed' });
  if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'submit', limit: 30, now: new Date() }))) {
    return res.status(429).json({ ok: false, error: 'too many requests' });
  }

  const body = bodyOf(req);
  const device = String(body.device || '').slice(0, 100);
  if (!device) return res.status(400).json({ ok: false, error: 'nothing to add' });
  const deviceKey = crypto.createHash('sha256').update(device).digest('hex');
  // The daily cap resets at midnight New York time, the same moment the puzzle changes.
  const date = gameDate(new Date());

  try {
    const result = await intake(createIntakeStore(), { deviceKey, date, items: body.words, now: new Date() });
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('word submit failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Runs when a reviewer sets a review to approve or reject. Writes words and bans, or returns the review.
// maxInstances is set so it does not reserve Google's default of 100 copies, which pushes deploys over the CPU quota.
exports.onReviewDecided = onDocumentUpdated({ document: 'kagedaily_reviews/{reviewId}', region: 'us-central1', maxInstances: maxInstancesFor(3) }, async (event) => {
  const after = event.data && event.data.after && event.data.after.data();
  if (!after) return;
  const status = String(after.status || '').toLowerCase();
  if (status !== 'approve' && status !== 'reject') return;
  await decideReview(createDecisionStore(), event.params.reviewId, new Date());
});

// Word list for the game. Production Hosting still rewrites /api/words here.
// Staging Hosting serves a versioned gzip snapshot. Games read /dict/words.meta.json,
// then fetch /dict/words.<hash>.json.gz. /api/words still rewrites to the full JSON
// fallback. The ~68k dictionary is not built inside this request.
exports.words = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(3) }, async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  try {
    const db = admin.firestore();
    const [wordsSnap, bannedSnap] = await Promise.all([
      db.collection('kagedaily_words').get(),
      db.collection('kagedaily_banned').get(),
    ]);
    res.set('Cache-Control', 'public, max-age=3600');
    return res.json(buildWordPayload(wordsSnap.docs.map((d) => d.data()), bannedSnap.docs.map((d) => d.data())));
  } catch (err) {
    console.error('words read failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Gallery shared image library metadata. Served at /api/gallery-images.
// Binaries live in Storage (gallery/images/{variance}.jpg); this returns metadata + public URLs.
exports.galleryImages = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(3) }, async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  try {
    const snap = await admin.firestore().collection('gallery_images').get();
    // Prefer the seeded GCS gallery bucket; fall back to Firebase default if present.
    const bucket = process.env.GALLERY_STORAGE_BUCKET
      || 'swift-implement-516522-s8-gallery';
    res.set('Cache-Control', 'public, max-age=300, must-revalidate');
    return res.json(buildGalleryImagePayload(snap.docs, { bucket }));
  } catch (err) {
    console.error('gallery images read failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Daily schedules by date. Served at /api/archive through Hosting.
// ?game=staircase|gallery|which-first|word-chain|madehere selects the matching Firestore collection.
// Entendre (default) returns the A/B category payload; other games return archiveRows tables.
// MadeHere is staging-only. Its schedule unit is the day's five product ids.
const PACK_ARCHIVE = {
  gallery: 'kagedaily_gallery_archive',
  'which-first': 'kagedaily_which_first_archive',
};
const LETTER_ARCHIVE = 'kagedaily_word_chain_archive';
const MADEHERE_ARCHIVE = 'kagedaily_madehere_archive';

// MadeHere is live on both projects.
function madeHereScheduleEnabled() {
  return true;
}

const MADEHERE_PRODUCTS = 'kagedaily_madehere_products';

async function loadMadeHereCatalog() {
  const col = admin.firestore().collection(MADEHERE_PRODUCTS);
  const snap = await col.get();
  const have = new Set(snap.docs.map((d) => d.id));
  const missing = seedProducts().filter((p) => !have.has(p.id));
  if (missing.length) {
    const batch = admin.firestore().batch();
    missing.forEach((p) => {
      batch.set(col.doc(p.id), { ...p, seeded: true, updated_at: new Date() });
    });
    await batch.commit();
  }
  const fresh = missing.length ? await col.get() : snap;
  return liveProducts(fresh.docs.map((d) => ({ id: d.id, ...d.data() })));
}

// Public reads come from one saved copy; admin edits rebuild it.
let madeHere = null;
function madeHereStore() {
  if (!madeHere) {
    const db = admin.firestore();
    const seedKey = catalogSeedKey(media.records);
    madeHere = createMadeHereStore(db, {
      seedKey,
      build: async () => {
        const [catalog, own] = await Promise.all([loadMadeHereCatalog(), photos.readIndex(db)]);
        // Keep the shared-format copy in step. A failure here must not stop the game.
        try {
          await items.syncItems(db, 'madehere', catalog.map((p) => items.productItem(p)), { full: true });
          await items.syncMedia(db);
        } catch (err) {
          console.error('madehere item sync failed', err && err.message);
        }
        return photos.applyPhotos(media.applyMedia(catalog, own), own);
      },
    });
  }
  return madeHere;
}

// POST: one pin in, that product's places and fact out. See lib/madeHereReveal.js.
async function madeHerePin(req, res) {
  cors(req, res);
  if (!(await appCheckAllows(req, 'score'))) return res.status(401).json({ ok: false, error: 'app check failed' });
  if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'pin', limit: 60, now: new Date() }))) {
    return res.status(429).json({ ok: false, error: 'too many requests' });
  }
  try {
    const db = admin.firestore();
    const out = await madeHereReveal.reveal({
      body: bodyOf(req),
      uid: await verifiedUid(req),
      today: gameDate(new Date()),
      store: madeHereStore(),
      pins: madeHereReveal.createPinStore(db),
      plannedIds: (date) => madeHerePlanned(db, date),
    });
    res.set('Cache-Control', 'no-store');
    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error('madehere pin failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
}

// The ids picked ahead for a date, by the admin or in the code.
async function madeHerePlanned(db, date) {
  const snap = await db.doc(`${MADEHERE_ARCHIVE}/${date}`).get();
  return (snap.exists && snap.data().product_ids) || require('./lib/madeHereDays').PLAN[date] || [];
}

exports.madeHereProducts = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(3) }, async (req, res) => {
  if (!madeHereScheduleEnabled()) return res.status(400).json({ ok: false, error: 'unknown game' });
  if (req.method === 'OPTIONS') { cors(req, res); return res.status(204).end(); }
  if (req.method === 'POST') return madeHerePin(req, res);
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  try {
    const db = admin.firestore();
    const photoId = String((req.query && req.query.photo) || '');
    if (photoId) {
      const photo = /^[a-z0-9-]{1,80}$/.test(photoId) ? await photos.readPhoto(db, photoId) : null;
      if (!photo) return res.status(404).json({ ok: false, error: 'no photo' });
      // The address carries a version, so a changed photo gets a new address.
      res.set('Cache-Control', 'public, max-age=31536000, immutable');
      res.set('Content-Type', photo.type);
      return res.status(200).send(Buffer.from(photo.data, 'base64'));
    }
    const store = madeHereStore();
    const today = gameDate(new Date());
    const date = String((req.query && req.query.day) || '');
    const [products, day] = await Promise.all([
      store.catalog(),
      /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today ? store.day(date, today) : null,
    ]);
    // Neither list carries an answer. "held" marks products practice and rooms must leave alone.
    const held = await madeHereReveal.heldIds(store, today, (d) => madeHerePlanned(db, d));
    // two_pins marks the products practice and rooms may use once the two-pin game has started.
    const two = madeHereHq.hqDay(today);
    // The company is named so the HQ question is clear; where its HQ is stays on the server.
    const asks = (p) => { const hq = madeHereHq.hqOf(p); return hq ? { hq_company: hq.company } : {}; };
    const open = (p) => ({ ...madeHereReveal.withoutAnswer(p), ...(held.has(p.id) ? { held: true } : {}), ...(two && madeHereHq.hqOf(p) ? { two_pins: true, ...asks(p) } : {}) });
    res.set('Cache-Control', 'public, max-age=60, s-maxage=60');
    return res.json({ ok: true, products: products.map(open),
      day: day ? { date: day.date, ...(day.two_pins ? { two_pins: true } : {}), products: media.withCurrentPhotos(day.products, products).map((p) => ({ ...madeHereReveal.withoutAnswer(p), ...(day.two_pins ? asks(p) : {}) })) } : null,
      ...(two ? { two_pins: true } : {}) });
  } catch (err) {
    console.error('madehere catalog read failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Sends a schedule without the days that have not started.
function sendReleased(res, archiveRows, maxAge) {
  const now = new Date();
  res.set('Cache-Control', `public, max-age=${cacheSeconds(now, maxAge)}, must-revalidate`);
  return res.json({ archiveRows: released(archiveRows, now) });
}

exports.archive = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(3) }, async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  try {
    const game = String(req.query.game || 'entendre').trim().toLowerCase();
    if (game === 'staircase') {
      const [snap, chain] = await Promise.all(['kagedaily_staircase_archive', LETTER_ARCHIVE]
        .map((name) => admin.firestore().collection(name).get()));
      const byDate = (docs, field) => Object.fromEntries(docs.docs.map((d) => d.data())
        .filter((e) => e && e.date && e[field]).map((e) => [e.date, e[field]]));
      const schedule = themeClash.staircaseSchedule(byDate(snap, 'category'), byDate(chain, 'theme'));
      const archiveRows = [['date', 'category']];
      Object.keys(schedule).sort().forEach((date) => archiveRows.push([date, schedule[date]]));
      return sendReleased(res, archiveRows, 60);
    }
    if (PACK_ARCHIVE[game]) {
      const snap = await admin.firestore().collection(PACK_ARCHIVE[game]).get();
      const archiveRows = [['date', 'pack_id']];
      snap.docs.map((d) => d.data()).filter((e) => e && e.date && e.pack_id)
        .sort((a, b) => (a.date < b.date ? -1 : 1))
        .forEach((e) => archiveRows.push([e.date, e.pack_id]));
      return sendReleased(res, archiveRows, 60);
    }
    if (game === 'word-chain') {
      const snap = await admin.firestore().collection(LETTER_ARCHIVE).get();
      const archiveRows = [['date', 'letter', 'theme']];
      snap.docs.map((d) => d.data()).filter((e) => e && e.date && (e.letter || e.theme))
        .sort((a, b) => (a.date < b.date ? -1 : 1))
        .forEach((e) => archiveRows.push([e.date, e.letter || '', e.theme || '']));
      return sendReleased(res, archiveRows, 60);
    }
    if (game === 'madehere') {
      if (!madeHereScheduleEnabled()) return res.status(400).json({ ok: false, error: 'unknown game' });
      const snap = await admin.firestore().collection(MADEHERE_ARCHIVE).get();
      const archiveRows = [['date', 'ids']];
      snap.docs.map((d) => d.data()).filter((e) => e && e.date && Array.isArray(e.product_ids) && e.product_ids.length)
        .sort((a, b) => (a.date < b.date ? -1 : 1))
        .forEach((e) => archiveRows.push([e.date, e.product_ids.join(',')]));
      return sendReleased(res, archiveRows, 60);
    }
    if (game !== 'entendre') return res.status(400).json({ ok: false, error: 'unknown game' });
    const snap = await admin.firestore().collection('kagedaily_archive').get();
    return sendReleased(res, buildArchivePayload(snap.docs.map((d) => d.data())).archiveRows, 300);
  } catch (err) {
    console.error('archive read failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Staircase: record an accepted word toward that day's category popularity counters.
// One increment per device+word+day+category. Served at /api/staircase-word.
exports.staircaseWord = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(5) }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
  if (!(await appCheckAllows(req, 'staircaseWord'))) return res.status(401).json({ ok: false, error: 'app check failed' });
  if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'stairword', limit: 60, now: new Date() }))) {
    return res.status(429).json({ ok: false, error: 'too many requests' });
  }
  const body = bodyOf(req);
  const device = String(body.device || '').slice(0, 100);
  if (!device) return res.status(400).json({ ok: false, error: 'missing device' });
  const deviceKey = crypto.createHash('sha256').update(device).digest('hex').slice(0, 40);
  try {
    const result = await incrementWord(createPopularityStore(), {
      date: String(body.date || gameDate(new Date())),
      category: body.category,
      word: body.word,
      deviceKey,
      now: new Date(),
    });
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('staircase word count failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Staircase: word counts for a day+category. Used at finish for relative scoring. /api/staircase-popularity
exports.staircasePopularity = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(5) }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  res.set('Cache-Control', 'no-store');
  if (!(await appCheckAllows(req, 'staircasePopularity'))) return res.status(401).json({ ok: false, error: 'app check failed' });
  if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'stairpop', limit: 60, now: new Date() }))) {
    return res.status(429).json({ ok: false, error: 'too many requests' });
  }
  try {
    const result = await readPopularity(createPopularityStore(), {
      date: String(req.query.date || ''),
      category: req.query.category || req.query.a || '',
    });
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('staircase popularity read failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Cross-game daily board for the homepage. Served at /api/leaderboard.
// Defaults to today's New York game day. ?view=overall|entendre|staircase|gallery|which-first|word-chain, plus madehere on staging.
// Optional Bearer token: response includes `me` (that player's full-board rank for the sticky row).
exports.leaderboard = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(5) }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  const date = String(req.query.date || gameDate(new Date()));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ ok: false, error: 'bad date' });
  const limit = normalizeLimit(req.query.limit);
  const view = normalizeView(req.query.view);
  const user = await verifiedUser(req);
  try {
    const docs = boardRows(await boardSummary.readRows(admin.firestore(), date), user && user.uid);
    // Flames and the champion are extras: if they can't be read, the board still shows.
    let extra, champion = null;
    try {
      const day = rewards.cachedDays((d) => boardSummary.readRows(admin.firestore(), d).then((rows) => boardRows(rows)), gameDate(new Date()), pastDays, Date.now());
      const uids = rankAll(docs, view, date).map((row) => row.uid).filter(Boolean).slice(0, limit);
      if (user) uids.push(user.uid);
      const run = await rewards.streaks(day, date, [...new Set(uids)]);
      const best = await rewards.champion(day, date);
      if (best) champion = { name: best.name };
      extra = (uid) => ({ streak: run.get(uid) || 0, champion: !!best && uid === best.uid });
    } catch (err) {
      console.error('rewards read failed', err && err.message);
    }
    const board = formatBoard(docs, limit, view, user ? user.uid : null, date, extra);
    res.set('Cache-Control', user ? 'private, no-store' : 'public, max-age=30, must-revalidate');
    return res.json({
      ok: true,
      date,
      period: 'daily',
      view,
      games: BOARD_GAMES,
      champion,
      metric: view === 'overall' ? 'points_out_of_100_per_game' : view,
      entries: board.entries,
      me: board.me,
      // Asked for once when a round ends; only today's board has a podium.
      podium: req.query.podium === '1' && user && date === gameDate(new Date()) && BOARD_GAMES.includes(view)
        ? podiumFor(docs, view, user.uid, date) : undefined,
    });
  } catch (err) {
    console.error('leaderboard read failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Friends. Served at /api/friends. GET returns { ok, people, requests }. POST { action } where action is
// request (room, to), accept (from), decline (from) or remove (id). Guests and Google players both count.
exports.friends = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(3) }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
  res.set('Cache-Control', 'no-store');
  if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'friends', limit: 40, now: new Date() }))) {
    return res.status(429).json({ ok: false, error: 'too many requests' });
  }
  const user = await verifiedUser(req);
  if (!user) return res.status(401).json({ ok: false, error: 'sign-in token required' });
  try {
    const db = admin.firestore();
    const store = friends.createFriendsStore(db);
    const now = Date.now();
    if (req.method === 'GET') {
      const today = gameDate(new Date());
      const day = rewards.cachedDays((d) => boardSummary.readRows(db, d).then((rows) => boardRows(rows)), today, pastDays, now);
      const handle = async (uid) => {
        const snap = await db.doc(profilePath(uid)).get();
        return publicHandle(snap.exists ? (snap.data() || {}).handle : '');
      };
      return res.json(await friends.list(store, day, handle, { me: user.uid, date: today, now }));
    }
    const body = bodyOf(req);
    const me = user.uid;
    let out;
    if (body.action === 'request') {
      // The database address is not always in the function's own settings, so name it.
      const rtdb = admin.app().options.databaseURL ? admin.database() : admin.app().database(`https://${process.env.GCLOUD_PROJECT}-default-rtdb.firebaseio.com`);
      const room = async (code) => (await rtdb.ref(`rooms/${code}`).once('value')).val();
      out = await friends.request(store, room, { me, to: String(body.to || ''), code: String(body.room || ''), now });
    } else if (body.action === 'accept' || body.action === 'decline') {
      out = await friends.answer(store, { me, from: String(body.from || ''), accept: body.action === 'accept', now });
    } else if (body.action === 'remove') {
      out = await friends.remove(store, { me, id: String(body.id || ''), now });
    } else out = { ok: false, error: 'bad request' };
    return res.status(out.ok ? 200 : 400).json(out);
  } catch (err) {
    console.error('friends failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Chosen leaderboard handle for the signed-in (or anonymous) player. Served at /api/profile.
// GET returns { ok, handle }. POST { handle } saves it and renames today's board row when present.
exports.profile = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(5) }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
  res.set('Cache-Control', 'no-store');
  if (!(await appCheckAllows(req, 'profile'))) return res.status(401).json({ ok: false, error: 'app check failed' });
  if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'profile', limit: 30, now: new Date() }))) {
    return res.status(429).json({ ok: false, error: 'too many requests' });
  }
  const user = await verifiedUser(req);
  if (!user) return res.status(401).json({ ok: false, error: 'sign-in token required' });
  const ref = admin.firestore().doc(profilePath(user.uid));
  try {
    if (req.method === 'GET') {
      const snap = await ref.get();
      const handle = publicHandle(snap.exists ? (snap.data() || {}).handle : '');
      return res.json({ ok: true, handle: handle || null });
    }
    // Guests keep the name they were given; choosing one needs a Google sign-in.
    if (user.anonymous) return res.status(403).json({ ok: false, error: 'sign in' });
    const body = bodyOf(req);
    const handle = publicHandle(body.handle || body.display_name);
    if (!handle) return res.status(400).json({ ok: false, error: 'bad handle' });
    const now = new Date();
    const today = gameDate(now);
    const db = admin.firestore();
    const row = await handles.claim(db, {
      uid: user.uid,
      handle,
      now,
      profilePath: profilePath(user.uid),
      entryPath: leaderboardEntryPath(today, user.uid),
      todayRows: await boardSummary.readRows(db, today),
    });
    if (row.taken) return res.status(409).json({ ok: false, error: 'taken' });
    if (row.entry) await boardSummary.saveRow(db, today, row.entry);
    return res.json({ ok: true, handle });
  } catch (err) {
    console.error('profile failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Results-curve numbers, from scores already stored. Served at /api/stats. Never cached.
// mode=endless reads the all-time endless curve for the pair (no date needed); otherwise the daily curve for the date.
exports.stats = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(5) }, async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  const endless = req.query.mode === 'endless';
  const date = String(req.query.date || '');
  const a = normCategory(req.query.a);
  const b = normCategory(req.query.b);
  const score = Math.round(Number(req.query.score));
  if ((!endless && !/^\d{4}-\d{2}-\d{2}$/.test(date)) || !CATEGORY.test(a) || !CATEGORY.test(b) || !Number.isFinite(score) || score < 0 || score > 100000) {
    return res.status(400).json({ ok: false, error: 'bad stats request' });
  }
  const gameId = String(req.query.game || 'entendre').trim().toLowerCase();
  if (!gamesFor().includes(gameId)) return res.status(400).json({ ok: false, error: 'unknown game' });
  try {
    const path = endless ? endlessStatsPathFor(gameId, a, b) : statsPathFor(gameId, date, a, b);
    const snap = await admin.firestore().doc(path).get();
    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, ...summarize(snap.exists ? snap.data() : null, score) });
  } catch (err) {
    console.error('stats read failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Review tools. A Firebase ID token whose custom claim admin is true. Used only by the admin page.
async function adminUid(req) {
  const m = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
  if (!m) return null;
  try {
    const decoded = await admin.auth().verifyIdToken(m[1]);
    return decoded.admin === true ? decoded.uid : null;
  } catch (e) {
    return null;
  }
}

function millis(ts) {
  return ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null;
}

function reviewGameOf(raw) {
  const g = String(raw || 'entendre').trim().toLowerCase();
  if (g === 'staircase') return 'staircase';
  if (g === 'word-chain' || g === 'wordchain') return 'word-chain';
  return 'entendre';
}

exports.adminReviews = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  if (!(await adminUid(req))) return res.status(403).json({ ok: false, error: 'admin only' });
  const want = String(req.query.game || 'entendre').trim().toLowerCase();
  if (want === 'refused') {
    try {
      res.set('Cache-Control', 'no-store');
      return res.json({ ok: true, ...(await createIntakeStore().topRefused(7, 100)) });
    } catch (err) {
      console.error('admin refused read failed', err && err.message);
      return res.status(500).json({ ok: false, error: 'server error' });
    }
  }
  if (!['entendre', 'staircase', 'word-chain', 'wordchain'].includes(want)) {
    return res.status(400).json({ ok: false, error: 'unknown game' });
  }
  const game = reviewGameOf(want);
  try {
    // Pending docs without game are treated as Entendre (legacy intake before game tagging).
    const snap = await admin.firestore().collection('kagedaily_reviews').where('status', '==', 'pending').limit(200).get();
    const tree = await createDecisionStore().loadTree();
    const reviews = snap.docs.map((d) => {
      const r = d.data();
      const reason = fixReason(r.category_to_add || String(r.categories || ''), tree);
      return {
        id: d.id, word: r.word || '', categories: r.categories || '', category_to_add: r.category_to_add || '',
        plural: r.plural || '', singular: r.singular || '', needs_fix: !!reason, fix_reason: reason, created_at: millis(r.created_at),
        game: reviewGameOf(r.game),
      };
    }).filter((r) => r.game === game);
    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, game, reviews });
  } catch (err) {
    console.error('admin reviews read failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Approve, reject, or undo one review. Applied inline so the admin UI gets a real result immediately
// (avoids the old pattern where approve looked saved, then bounced back to pending ~1 min later when
// onReviewDecided found a bad/empty category). The trigger remains as a backup and is idempotent.
exports.adminDecide = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
  const uid = await adminUid(req);
  if (!uid) return res.status(403).json({ ok: false, error: 'admin only' });
  const body = bodyOf(req);
  const id = String(body.id || '').trim();
  const status = String(body.status || '').trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id) || !['approve', 'reject', 'undo'].includes(status)) {
    return res.status(400).json({ ok: false, error: 'bad decision' });
  }
  const ref = admin.firestore().doc(`kagedaily_reviews/${id}`);
  try {
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ ok: false, error: 'no such review' });
    const store = createDecisionStore();
    if (status === 'undo') {
      const undone = await undoReview(store, id);
      if (!undone.ok) return res.status(400).json({ ok: false, error: undone.error || 'nothing to undo' });
      return res.json({ ok: true, result: 'undone' });
    }
    const update = { status, decided_by: uid, decided_at: new Date(), decision: status };
    if (status === 'approve') {
      update.category_to_add = String(body.category_to_add || '').trim().toLowerCase();
      update.plural = String(body.plural || '').trim().toLowerCase();
      update.singular = String(body.singular || '').trim().toLowerCase();
    }
    await ref.set(update, { merge: true });
    const result = await decideReview(store, id, new Date());
    if (result.result === 'returned') {
      return res.status(400).json({
        ok: false,
        error: result.reason || 'needs fix — check categories',
        needs_fix: true,
      });
    }
    return res.json({ ok: true, result: result.result || status });
  } catch (err) {
    console.error('admin decide failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Banned-word list for authorized reviewers (same admin claim as the rest of /admin/).
exports.adminBanned = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  const uid = await adminUid(req);
  if (!uid) return res.status(403).json({ ok: false, error: 'admin only' });
  const db = admin.firestore();
  try {
    if (req.method === 'GET') {
      const snap = await db.collection('kagedaily_banned').limit(2000).get();
      const words = snap.docs.map((d) => {
        const r = d.data() || {};
        return { word: r.word || d.id, banned_at: millis(r.banned_at) };
      }).sort((a, b) => (a.word < b.word ? -1 : 1));
      res.set('Cache-Control', 'no-store');
      return res.json({ ok: true, words });
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
    const body = bodyOf(req);
    const word = String(body.word || '').trim().toLowerCase();
    const action = String(body.action || 'ban').trim().toLowerCase();
    if (!/^[a-z]+$/.test(word) || word.length < 2 || word.length > 30) {
      return res.status(400).json({ ok: false, error: 'bad word' });
    }
    if (action === 'unban') {
      await db.doc(`kagedaily_banned/${word}`).delete();
      return res.json({ ok: true, word, action: 'unban' });
    }
    if (action !== 'ban') return res.status(400).json({ ok: false, error: 'bad action' });
    await db.doc(`kagedaily_banned/${word}`).set({ word, banned_at: new Date(), banned_by: uid }, { merge: true });
    return res.json({ ok: true, word, action: 'ban' });
  } catch (err) {
    console.error('admin banned failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Daily puzzle schedule (admin only). GET lists scheduled days; POST sets or clears one day.
// Firestore collections are the source of truth; games read them through /api/archive?game=….
// Entendre: A/B categories. Staircase: one category. Gallery/Which First: pack_id. Word Chain: letter.
// MadeHere: five product ids for the day. Staging only.
const {
  categoryWords, sharedCount, wordsInCategory, partitionPair, validateArchiveChange,
  staircaseCategories, validateStaircaseArchiveChange, lengthsForWords, normCat,
  validatePackArchiveChange, validateLetterArchiveChange, validateMadeHereArchiveChange, LETTERS,
} = require('./lib/archiveAdmin');
const { prepareManualWord, prepareWordEdit } = require('./lib/adminWord');
const { normalizeCategories } = require('./lib/categories');
const {
  buildCategoryBrowser, categoryDetail, wordMembershipRows,
} = require('./lib/adminCategoryBrowser');
const { loadWordRows, loadWordsInCategory, EDITOR_FIELDS } = require('./lib/wordLoad');
const { loadWordDocsFromSnapshot, wordsSnapshotUrl } = require('./lib/playableSnapshot');

function wordLoadOptions(fields) {
  return {
    fields,
    documentId: admin.firestore.FieldPath.documentId(),
  };
}

// Category pickers rebuild this map from every approved word. Cache briefly so
// opening Entendre then Staircase does not rescan the 68k dictionary twice.
const PLAYABLE_TTL_MS = 60 * 1000;
let playableCache = null;
let playableCacheAt = 0;

function invalidatePlayableMap() {
  playableCache = null;
  playableCacheAt = 0;
}

async function playableMap() {
  const now = Date.now();
  if (playableCache && now - playableCacheAt < PLAYABLE_TTL_MS) return playableCache;
  let rows;
  // Hosting cuts rewritten function calls off at 60s. The published snapshot is the
  // same list Staircase plays, and it builds the category map in well under that limit.
  const snapshotUrl = wordsSnapshotUrl(projectId(process.env));
  if (snapshotUrl) {
    try {
      rows = await loadWordDocsFromSnapshot(snapshotUrl);
    } catch (err) {
      console.error('word snapshot unavailable, scanning Firestore', err && err.message);
    }
  }
  if (!rows) rows = await loadWordRows(admin.firestore(), wordLoadOptions(['word', 'categories']));
  playableCache = categoryWords(rows);
  playableCacheAt = now;
  return playableCache;
}

const ADMIN_WORD_SCAN = {
  region: 'us-central1',
  cors: false,
  timeoutSeconds: 120,
  memory: '512MiB',
};

async function loadWordDocs() {
  return loadWordRows(admin.firestore(), wordLoadOptions(EDITOR_FIELDS));
}

async function loadCategoryDocs() {
  const snap = await admin.firestore().collection('kagedaily_categories').get();
  return snap.docs.map((d) => ({ id: d.id, name: d.id, ...d.data() }));
}

function gameOf(req, body) {
  const fromQuery = String((req.query && req.query.game) || '').trim().toLowerCase();
  const fromBody = String((body && body.game) || '').trim().toLowerCase();
  const g = fromQuery || fromBody || 'entendre';
  return g === 'wordchain' ? 'word-chain' : g;
}

exports.adminArchive = onRequest({ ...ADMIN_WORD_SCAN, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  if (!(await adminUid(req))) return res.status(403).json({ ok: false, error: 'admin only' });
  try {
    const game = gameOf(req);
    if (game === 'staircase') {
      const [map, snap] = await Promise.all([
        playableMap(),
        admin.firestore().collection('kagedaily_staircase_archive').get(),
      ]);
      const categories = staircaseCategories(map);
      const days = snap.docs.map((d) => d.data()).filter((e) => e && e.date)
        .map((e) => {
          const set = map.get(e.category);
          const lengths = set ? lengthsForWords(set) : [];
          return {
            date: e.date,
            category: e.category || '',
            words: set ? set.size : 0,
            lengths: lengths.length,
          };
        })
        .sort((x, y) => (x.date < y.date ? -1 : 1));
      res.set('Cache-Control', 'no-store');
      return res.json({ ok: true, game: 'staircase', today: gameDate(new Date()), days, categories });
    }
    if (PACK_ARCHIVE[game]) {
      const snap = await admin.firestore().collection(PACK_ARCHIVE[game]).get();
      const days = snap.docs.map((d) => d.data()).filter((e) => e && e.date)
        .map((e) => ({ date: e.date, pack_id: e.pack_id || '' }))
        .sort((x, y) => (x.date < y.date ? -1 : 1));
      res.set('Cache-Control', 'no-store');
      return res.json({ ok: true, game, today: gameDate(new Date()), days });
    }
    if (game === 'word-chain') {
      const snap = await admin.firestore().collection(LETTER_ARCHIVE).get();
      const days = snap.docs.map((d) => d.data()).filter((e) => e && e.date)
        .map((e) => ({ date: e.date, letter: e.letter || '', theme: e.theme || '' }))
        .sort((x, y) => (x.date < y.date ? -1 : 1));
      res.set('Cache-Control', 'no-store');
      return res.json({
        ok: true, game: 'word-chain', today: gameDate(new Date()), days,
        letters: LETTERS.map((letter) => ({ name: letter })),
        // The automatic pool first, then every other category a day can be given.
        themes: [...new Set([...wordChainDaily.THEMES,
          ...(await admin.firestore().collection('kagedaily_categories').get()).docs
            .map((d) => String(d.data().name || d.id).toLowerCase()).sort()])],
        auto_themes: Object.fromEntries(Array.from({ length: 60 }, (_, i) => {
          const date = gameDate(new Date(Date.now() + i * 86400000));
          return [date, wordChainDaily.themeForDate(date)];
        })),
      });
    }
    if (game === 'madehere') {
      if (!madeHereScheduleEnabled()) return res.status(400).json({ ok: false, error: 'unknown game' });
      const snap = await admin.firestore().collection(MADEHERE_ARCHIVE).get();
      const days = snap.docs.map((d) => d.data()).filter((e) => e && e.date)
        .map((e) => ({ date: e.date, product_ids: Array.isArray(e.product_ids) ? e.product_ids : [] }))
        .sort((x, y) => (x.date < y.date ? -1 : 1));
      res.set('Cache-Control', 'no-store');
      const today = gameDate(new Date());
      // Days picked ahead in the code show here too, until an admin entry replaces them.
      const set = new Set(days.map((d) => d.date));
      Object.entries(require('./lib/madeHereDays').PLAN).forEach(([date, ids]) => {
        if (date >= today && !set.has(date)) days.push({ date, product_ids: ids });
      });
      days.sort((a, b) => (a.date < b.date ? -1 : 1));
      // What players are getting today, so the page can show it even when nothing was scheduled.
      const live = await madeHereStore().stored(today);
      return res.json({ ok: true, game: 'madehere', today, days, live: live ? live.products.map((p) => p.id) : null });
    }
    if (game !== 'entendre') return res.status(400).json({ ok: false, error: 'unknown game' });
    const [map, snap] = await Promise.all([playableMap(), admin.firestore().collection('kagedaily_archive').get()]);
    const days = snap.docs.map((d) => d.data()).filter((e) => e && e.date)
      .map((e) => ({ date: e.date, category_a: e.category_a || '', category_b: e.category_b || '',
        shared: sharedCount(map, e.category_a, e.category_b) }))
      .sort((x, y) => (x.date < y.date ? -1 : 1));
    const categories = [...map.entries()].map(([name, set]) => ({ name, words: set.size }))
      .sort((x, y) => (x.name < y.name ? -1 : 1));
    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, game: 'entendre', today: gameDate(new Date()), days, categories });
  } catch (err) {
    console.error('admin archive read failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Staircase and Word Chain never share a theme on one day. A null argument means "what is scheduled now".
async function sameThemeError(date, staircase, wordChain) {
  const read = async (col) => (await admin.firestore().doc(`${col}/${date}`).get()).data() || {};
  const a = (staircase === null ? (await read('kagedaily_staircase_archive')).category : staircase)
    || staircaseDaily.autoCategory(date);
  const b = (wordChain === null ? (await read(LETTER_ARCHIVE)).theme : wordChain) || wordChainDaily.themeForDate(date);
  return a === b ? `Staircase and Word Chain can’t both use “${a}” on ${date}. Change the other game first.` : '';
}

exports.adminArchiveSet = onRequest({ ...ADMIN_WORD_SCAN, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
  const uid = await adminUid(req);
  if (!uid) return res.status(403).json({ ok: false, error: 'admin only' });
  try {
    const body = bodyOf(req);
    const game = gameOf(req, body);
    if (game === 'staircase') {
      const map = await playableMap();
      const checked = validateStaircaseArchiveChange(body, map);
      if (!checked.ok) return res.status(400).json(checked);
      const v = checked.value;
      const ref = admin.firestore().doc(`kagedaily_staircase_archive/${v.date}`);
      const clash = await sameThemeError(v.date, v.clear ? '' : v.category, null);
      if (clash) return res.status(400).json({ ok: false, error: clash });
      if (v.clear) {
        await ref.delete();
        return res.json({ ok: true, game: 'staircase', cleared: v.date });
      }
      await ref.set({ date: v.date, category: v.category, updated_by: uid, updated_at: new Date() });
      return res.json({ ok: true, game: 'staircase', date: v.date, category: v.category, lengths: v.lengths });
    }
    if (PACK_ARCHIVE[game]) {
      const checked = validatePackArchiveChange(body);
      if (!checked.ok) return res.status(400).json(checked);
      const v = checked.value;
      const ref = admin.firestore().doc(`${PACK_ARCHIVE[game]}/${v.date}`);
      if (v.clear) {
        await ref.delete();
        return res.json({ ok: true, game, cleared: v.date });
      }
      await ref.set({ date: v.date, pack_id: v.pack_id, updated_by: uid, updated_at: new Date() });
      return res.json({ ok: true, game, date: v.date, pack_id: v.pack_id });
    }
    if (game === 'word-chain') {
      const checked = validateLetterArchiveChange(body);
      if (!checked.ok) return res.status(400).json(checked);
      const v = checked.value;
      const ref = admin.firestore().doc(`${LETTER_ARCHIVE}/${v.date}`);
      const clash = await sameThemeError(v.date, null, v.clear ? '' : v.theme);
      if (clash) return res.status(400).json({ ok: false, error: clash });
      if (v.clear) {
        await ref.delete();
        return res.json({ ok: true, game: 'word-chain', cleared: v.date });
      }
      await ref.set({ date: v.date, letter: v.letter, theme: v.theme, updated_by: uid, updated_at: new Date() });
      return res.json({ ok: true, game: 'word-chain', date: v.date, letter: v.letter, theme: v.theme });
    }
    if (game === 'madehere') {
      if (!madeHereScheduleEnabled()) return res.status(400).json({ ok: false, error: 'unknown game' });
      const catalog = await loadMadeHereCatalog();
      const checked = validateMadeHereArchiveChange(body, dailyIds(catalog));
      if (!checked.ok) return res.status(400).json(checked);
      const v = checked.value;
      if (await madeHereStore().isStored(v.date)) {
        // Today can be swapped if the admin confirms; earlier days never change.
        const today = v.date === gameDate(new Date());
        if (!today || v.clear || body.replace_today !== true) {
          return res.status(409).json({ ok: false, today: today && !v.clear,
            error: 'that day has already been played, so it can’t change' });
        }
        if (!(await madeHereStore().replace(v.date, v.product_ids))) {
          return res.status(400).json({ ok: false, error: 'pick five different daily products' });
        }
      }
      const ref = admin.firestore().doc(`${MADEHERE_ARCHIVE}/${v.date}`);
      if (v.clear) {
        await ref.delete();
        return res.json({ ok: true, game: 'madehere', cleared: v.date });
      }
      await ref.set({ date: v.date, product_ids: v.product_ids, updated_by: uid, updated_at: new Date() });
      return res.json({ ok: true, game: 'madehere', date: v.date, product_ids: v.product_ids });
    }
    if (game !== 'entendre') return res.status(400).json({ ok: false, error: 'unknown game' });
    const map = await playableMap();
    const checked = validateArchiveChange(body, map);
    if (!checked.ok) return res.status(400).json(checked);
    const v = checked.value;
    const ref = admin.firestore().doc(`kagedaily_archive/${v.date}`);
    if (v.clear) {
      await ref.delete();
      return res.json({ ok: true, game: 'entendre', cleared: v.date });
    }
    await ref.set({ date: v.date, category_a: v.category_a, category_b: v.category_b, updated_by: uid, updated_at: new Date() });
    return res.json({ ok: true, game: 'entendre', date: v.date, shared: sharedCount(map, v.category_a, v.category_b) });
  } catch (err) {
    console.error('admin archive set failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

function categorySummaries(map) {
  return [...map.entries()].map(([name, set]) => ({ name, words: set.size }))
    .sort((x, y) => (x.name < y.name ? -1 : 1));
}

function liveCountMap(map) {
  const out = new Map();
  for (const [name, set] of map.entries()) out.set(name, set.size);
  return out;
}

// Category browser + full membership list for one category (shared DB).
// GET with no category → tree-aware picker rows (level/parent/children + live word counts).
// GET ?category= → selected node detail + rich word rows for the editor.
exports.adminMadeHereProducts = onRequest({ ...ADMIN_WORD_SCAN, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
  const uid = await adminUid(req);
  if (!uid) return res.status(403).json({ ok: false, error: 'admin only' });
  if (!madeHereScheduleEnabled()) return res.status(400).json({ ok: false, error: 'unknown game' });
  try {
    if (req.method === 'GET') {
      const products = photos.markPhotos(await loadMadeHereCatalog(), await photos.readIndex(admin.firestore()));
      res.set('Cache-Control', 'no-store');
      return res.json({ ok: true, products });
    }
    const body = bodyOf(req);
    // Our own copy of a photo: upload a picture file, or copy the current Wikimedia one.
    if (body.action === 'upload_photo' || body.action === 'copy_photo') {
      const product = (await loadMadeHereCatalog()).find((p) => p.id === body.id);
      if (!product) return res.status(400).json({ ok: false, error: 'save the product first' });
      let buf;
      let credit = body.credit;
      let page = body.page;
      if (body.action === 'copy_photo') {
        const got = await photos.copyFromWikimedia(product.image);
        if (!got.ok) return res.status(400).json(got);
        buf = got.buf;
        credit = product.image_credit;
        page = product.image_page;
      } else {
        buf = Buffer.from(String(body.data || ''), 'base64');
      }
      const saved = await photos.savePhoto(admin.firestore(), product, buf, { credit, page }, uid);
      if (saved.ok) await madeHereStore().rebuild();
      return res.status(saved.ok ? 200 : 400).json(saved);
    }
    const checked = validateProduct(body);
    if (!checked.ok) return res.status(400).json(checked);
    const product = checked.value;
    const ref = admin.firestore().doc(`${MADEHERE_PRODUCTS}/${product.id}`);
    const existing = await ref.get();
    const create = body.create === true;
    if (create && existing.exists) return res.status(400).json({ ok: false, error: 'product id already exists: ' + product.id });
    if (!create && !existing.exists) return res.status(400).json({ ok: false, error: 'unknown product: ' + product.id });
    await ref.set({
      ...product,
      seeded: existing.exists ? !!existing.data().seeded : false,
      updated_by: uid,
      updated_at: new Date(),
    });
    await items.syncItems(admin.firestore(), 'madehere', [items.productItem(publicProduct(product))], { by: uid })
      .catch((err) => console.error('madehere item sync failed', err && err.message));
    await madeHereStore().rebuild();
    return res.json({ ok: true, product, created: create });
  } catch (err) {
    console.error('madehere product save failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

exports.adminCategoryWords = onRequest({ ...ADMIN_WORD_SCAN, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  if (!(await adminUid(req))) return res.status(403).json({ ok: false, error: 'admin only' });
  try {
    const category = normCat(req.query.category);
    const [catDocs, map] = await Promise.all([loadCategoryDocs(), playableMap()]);
    const categories = buildCategoryBrowser(catDocs, liveCountMap(map));
    // Playable tags not present in the tree (length / starts-with leftovers already filtered) still
    // appear as flat picker rows so older Word DB links keep working.
    const known = new Set(categories.map((c) => c.name));
    for (const row of categorySummaries(map)) {
      if (known.has(row.name)) continue;
      categories.push({
        name: row.name,
        level: null,
        parent: null,
        path: [],
        words: row.words,
        children: [],
      });
      known.add(row.name);
    }
    categories.sort((a, b) => {
      const la = a.level == null ? 99 : a.level;
      const lb = b.level == null ? 99 : b.level;
      if (la !== lb) return la - lb;
      return a.name < b.name ? -1 : 1;
    });
    res.set('Cache-Control', 'no-store');
    if (!category) return res.json({ ok: true, categories });

    const detail = categoryDetail(categories, category);
    let inCat = await loadWordsInCategory(admin.firestore(), category, wordLoadOptions());
    if (!inCat.length && map.has(category)) {
      const want = map.get(category);
      const wordDocs = await loadWordDocs();
      inCat = wordDocs.filter((w) => w && want.has(String(w.word || w.id || '').toLowerCase()));
    }
    if (!inCat.length && !map.has(category)) {
      return res.status(404).json({
        ok: false,
        error: 'no words in category: ' + category,
        categories,
        category: detail.name,
        level: detail.level,
        parent: detail.parent,
        path: detail.path,
        children: detail.children,
      });
    }
    const membership = wordMembershipRows(inCat);
    // Keep legacy `words: string[]` for older clients; `entries` is the editor payload.
    return res.json({
      ok: true,
      category: detail.name,
      level: detail.level,
      parent: detail.parent,
      path: detail.path,
      children: detail.children,
      known: detail.known,
      words: membership.map((w) => w.word),
      entries: membership,
      count: membership.length,
      categories,
    });
  } catch (err) {
    console.error('admin category words failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Entendre answer sheet for a category pair: both (AB), A-only, B-only.
exports.adminEntendreAnswers = onRequest({ ...ADMIN_WORD_SCAN, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  if (!(await adminUid(req))) return res.status(403).json({ ok: false, error: 'admin only' });
  try {
    const a = normCat(req.query.a);
    const b = normCat(req.query.b);
    if (!a || !b) return res.status(400).json({ ok: false, error: 'pick both categories' });
    if (a === b) return res.status(400).json({ ok: false, error: 'pick two different categories' });
    const map = await playableMap();
    if (!map.has(a)) return res.status(404).json({ ok: false, error: 'no words in category: ' + a });
    if (!map.has(b)) return res.status(404).json({ ok: false, error: 'no words in category: ' + b });
    const part = partitionPair(map, a, b);
    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, ...part });
  } catch (err) {
    console.error('admin entendre answers failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Manual add/merge or edit membership for a word in the shared word DB.
// body.action === 'edit' → add/remove categories + plural/singular on an existing word.
// otherwise → create/merge (legacy Word DB “Add custom word” form).
exports.adminWord = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
  const uid = await adminUid(req);
  if (!uid) return res.status(403).json({ ok: false, error: 'admin only' });
  try {
    const body = bodyOf(req);
    const store = createDecisionStore();
    const tree = await store.loadTree();
    const action = String(body.action || '').trim().toLowerCase();
    const isEdit = action === 'edit';

    const word = String(body.word || '').trim().toLowerCase();
    const plural = String(body.plural || '').trim().toLowerCase();
    const singular = String(body.singular || '').trim().toLowerCase();
    const formNames = new Set([word, plural, singular].filter(Boolean));
    let existingWords = formNames.size ? await store.getWords([...formNames]) : {};
    // Reload primary for edit so plural/singular fields and linked forms are available.
    if (isEdit && word) {
      const snap = await admin.firestore().doc(`kagedaily_words/${word}`).get();
      if (snap.exists) {
        const data = snap.data() || {};
        existingWords[word] = {
          categories: normalizeCategories(data.categories),
          type: data.type || 'dictionary',
          plural: data.plural || '',
          singular: data.singular || '',
        };
        const linked = [data.plural, data.singular].map((v) => String(v || '').trim().toLowerCase()).filter(Boolean);
        if (linked.length) {
          const more = await store.getWords(linked);
          existingWords = Object.assign(existingWords, more);
        }
      }
    }

    const prepared = isEdit
      ? prepareWordEdit(body, { tree, existingWords })
      : prepareManualWord(body, { tree, existingWords });
    if (!prepared.ok) return res.status(400).json(prepared);
    const v = prepared.value;
    for (const write of v.writes) {
      const payload = {
        word: write.word,
        categories: normalizeCategories(write.categories),
        type: write.type,
        approved_at: new Date(),
        updated_by: uid,
      };
      if (Object.prototype.hasOwnProperty.call(write, 'plural')) {
        payload.plural = write.plural || null;
      }
      if (Object.prototype.hasOwnProperty.call(write, 'singular')) {
        payload.singular = write.singular || null;
      }
      await admin.firestore().doc(`kagedaily_words/${write.word}`).set(payload, { merge: true });
    }
    invalidatePlayableMap();
    // Manual add/edit means the word should be playable — drop any ban on the primary form.
    const banRef = admin.firestore().doc(`kagedaily_banned/${v.word}`);
    if ((await banRef.get()).exists) await banRef.delete();
    return res.json({
      ok: true,
      action: isEdit ? 'edit' : 'add',
      word: v.word,
      categories: v.categories,
      type: v.type,
      created: v.created,
      merged: v.merged,
      forms: v.writes.map((w) => w.word),
      plural: v.plural || '',
      singular: v.singular || '',
    });
  } catch (err) {
    console.error('admin word write failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Feedback form: POST { about, message }. No name or email is asked for or kept.
exports.feedback = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
  res.set('Cache-Control', 'no-store');
  if (req.rawBody && req.rawBody.length > feedback.MAX_BODY) return res.status(413).json({ ok: false, error: 'too long' });
  if (!(await appCheckAllows(req, 'feedback'))) return res.status(401).json({ ok: false, error: 'app check failed' });
  if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'feedback', limit: 3, now: new Date() }))) {
    return res.status(429).json({ ok: false, error: 'too many requests' });
  }
  try {
    const games = gamesFor().filter((id) => !isArchived(id));
    const out = feedback.check(bodyOf(req), games);
    if (!out.ok) return res.status(400).json({ ok: false, error: out.error });
    if (out.drop) return res.json({ ok: true });
    const now = new Date();
    const saved = await feedback.save(admin.firestore(), out.entry, clientKey(req), gameDate(now), now);
    if (!saved) return res.status(429).json({ ok: false, error: 'too many requests' });
    return res.json({ ok: true });
  } catch (err) {
    console.error('feedback failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Admin: read and delete feedback.
exports.adminFeedback = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(2) }, async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
  const uid = await adminUid(req);
  if (!uid) return res.status(403).json({ ok: false, error: 'admin only' });
  res.set('Cache-Control', 'no-store');
  try {
    const db = admin.firestore();
    if (req.method === 'GET') return res.json({ ok: true, items: await feedback.list(db) });
    const body = bodyOf(req);
    if (body.action !== 'delete' || !(await feedback.remove(db, body.id))) return res.status(400).json({ ok: false, error: 'bad request' });
    return res.json({ ok: true });
  } catch (err) {
    console.error('adminFeedback failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Delete one player's data, for "Delete my data" requests. Admins only; see lib/playerAdmin.js.
exports.adminPlayer = onRequest({ region: 'us-central1', cors: false, timeoutSeconds: 120, maxInstances: maxInstancesFor(1) }, async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
  const uid = await adminUid(req);
  if (!uid) return res.status(403).json({ ok: false, error: 'admin only' });
  res.set('Cache-Control', 'no-store');
  try {
    const project = process.env.GCLOUD_PROJECT;
    const out = await playerRequest({
      body: bodyOf(req),
      adminUid: uid,
      deps: {
        db: admin.firestore(),
        rtdb: admin.app().database(`https://${project}-default-rtdb.firebaseio.com`),
        auth: admin.auth(),
        remove: admin.firestore.FieldValue.delete(),
        field: (...names) => new admin.firestore.FieldPath(...names),
      },
    });
    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error('adminPlayer failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// OrderUp. GET /api/orderup returns today's run; POST judges one placement { round, step, index }.
// The player is identified by their ID token (Google or anonymous): one run per player per day.
if (orderUpEnabled(process.env)) {
  let roomPool = null; // one day's room topics, kept while this instance runs
  exports.orderup = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(10) }, async (req, res) => {
    cors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
    res.set('Cache-Control', 'no-store');
    if (!(await appCheckAllows(req, 'orderup'))) return res.status(401).json({ ok: false, error: 'app check failed' });
    if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'orderup', limit: 120, now: new Date() }))) {
      return res.status(429).json({ ok: false, error: 'too many requests' });
    }
    const player = await verifiedUser(req);
    if (!player) return res.status(401).json({ ok: false, error: 'sign-in token required' });
    const uid = player.uid;
    const test = player.admin || req.get('X-KD-Test') === '1';
    try {
      const store = createOrderUpStore(admin.firestore());
      await store.copyOnce();
      const today = gameDate(new Date());
      const day = await store.day(today);
      if (!day) return res.status(503).json({ ok: false, error: 'no puzzle today' });
      // Practice plays past days' topics and writes nothing.
      const sent = req.method === 'POST' ? bodyOf(req) : null;
      if (sent ? sent.room !== undefined : req.query.room === 'new') {
        if (!roomPool || roomPool.date !== today) {
          roomPool = { date: today, topics: await store.topics().then(async (all) => orderUpRoom.pool(all, day, store.picks, await store.played(today))) };
        }
        const out = orderUpRoom.handle({ today: day, body: sent, topics: roomPool.topics });
        return res.status(out.status).json(out.body);
      }
      if (sent ? sent.practice !== undefined : req.query.practice === '1') {
        const out = await orderUpPractice.handle({ today: day, body: sent, readDay: store.readDay, pastDays: store.pastDays });
        return res.status(out.status).json(out.body);
      }
      let run;
      let correct = null;
      let slip = null;
      let status = 200;
      let handle = '';
      let round;
      let life = false;
      if (req.method === 'POST') {
        const body = bodyOf(req);
        if (body.date !== today) return res.status(409).json({ ok: false, error: 'new day' });
        handle = publicHandle(body.display_name);
        round = Number(body.round);
        ({ run, correct, status, slip = null, life = false } = await store.place(day, uid, round, Number(body.step), Number(body.index), test));
        if (status === 400) return res.status(400).json({ ok: false, error: 'bad placement' });
      } else {
        run = await store.run(day, uid);
      }
      if (dayOver(run) && !run.recorded) {
        try {
          const saved = await submitScore(createFirestoreStore(), {
            game_id: 'orderup', date: today, category_a: 'orderup', category_b: 'daily', score: totalScore(run),
            mode: 'daily', uid, request_id: `orderup-${today}-${uid}`.slice(0, 64), display_name: handle,
          }, new Date(), { server: true, test, robot: req.get('X-KD-Test') === '1' });
          if (saved.status === 200) await store.markRecorded(today, uid);
        } catch (err) {
          console.error('orderup score save failed', err && err.message);
        }
      }
      // After a placement, show the topic just played, even if it has ended.
      return res.status(status).json({ ...view(day, run, status === 200 ? round : undefined), correct, slip, life });
    } catch (err) {
      console.error('orderup failed', err && err.message);
      return res.status(500).json({ ok: false, error: 'server error' });
    }
  });

  // Admin: list and edit topics, and pick each day's topic.
  exports.adminOrderUp = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(2) }, async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
    const uid = await adminUid(req);
    if (!uid) return res.status(403).json({ ok: false, error: 'admin only' });
    res.set('Cache-Control', 'no-store');
    try {
      const store = createOrderUpStore(admin.firestore());
      const today = gameDate(new Date());
      if (req.method === 'GET') {
        const dates = Array.from({ length: 14 }, (_, i) => new Date(Date.parse(today + 'T12:00:00Z') + i * 86400000).toISOString().slice(0, 10));
        const topics = (await store.topics()).sort((a, b) => a.seq - b.seq).map(({ updated_at, ...t }) => t);
        return res.json({ ok: true, today, topics, days: await store.schedule(dates) });
      }
      const body = bodyOf(req);
      if (body.action === 'save_topic') {
        const checked = checkTopic(body.topic);
        if (!checked.ok) return res.status(400).json(checked);
        if (body.create === true && (await store.topics()).some((t) => t.id === checked.topic.id)) {
          return res.status(400).json({ ok: false, error: 'a topic with that title already exists' });
        }
        return res.json({ ok: true, topic: await store.saveTopic(checked.topic) });
      }
      if (body.action === 'set_day') {
        const date = String(body.date || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return res.status(400).json({ ok: false, error: 'pick today or a later date' });
        let ids = null;
        if (!body.clear) {
          ids = Array.isArray(body.topic_ids) ? body.topic_ids.map(String) : [];
          const ready = new Set(readyTopics(await store.topics()).map((t) => t.id));
          // Up to three picks; rounds without one are filled automatically.
          if (!ids.length || ids.length > ROUNDS || new Set(ids).size !== ids.length || !ids.every((id) => ready.has(id))) {
            return res.status(400).json({ ok: false, error: 'choose an approved topic' });
          }
        }
        if (!(await store.setDay(date, ids))) return res.status(409).json({ ok: false, error: 'someone has already opened that day, so it can’t change' });
        return res.json({ ok: true });
      }
      return res.status(400).json({ ok: false, error: 'unknown action' });
    } catch (err) {
      console.error('adminOrderUp failed', err && err.message);
      return res.status(500).json({ ok: false, error: 'server error' });
    }
  });
}

// Breach (staging only). GET /api/breach returns today's run. POST { date, guess, number } checks one crack guess;
// POST { date, code } locks the defend code. The typed guess is compared and dropped: never stored or logged.
// The player is identified by their ID token (Google or anonymous): one run per player per day.
if (breach.breachEnabled(process.env)) {
  const reports = new Map(); // yesterday cannot change, so each instance reads it once

  exports.breach = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(10) }, async (req, res) => {
    cors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
    res.set('Cache-Control', 'no-store');
    if (!(await appCheckAllows(req, 'breach'))) return res.status(401).json({ ok: false, error: 'app check failed' });
    if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'breach', limit: 120, now: new Date() }))) {
      return res.status(429).json({ ok: false, error: 'too many requests' });
    }
    const uid = await verifiedUid(req);
    if (!uid) return res.status(401).json({ ok: false, error: 'sign-in token required' });
    try {
      const store = createBreachStore(admin.firestore());
      const today = gameDate(new Date());
      const day = await store.day(today);
      // Not a server fault: no day has been added in the admin page yet.
      if (!day) return res.json({ ok: false, error: 'no puzzle today' });
      let run;
      let replay = null;
      let status = 200;
      let handle = '';
      if (req.method === 'POST') {
        const body = bodyOf(req);
        if (body.date !== today) return res.status(409).json({ ok: false, error: 'new day' });
        handle = publicHandle(body.display_name);
        if (body.guess !== undefined) {
          const parsed = breach.parseGuess(body.guess);
          if (!parsed) return res.status(400).json({ ok: false, error: 'bad guess' });
          ({ run, status } = await store.guess(day, uid, Number(body.number), parsed));
        } else {
          ({ run, status, replay = null } = await store.lock(day, uid, body.code));
          if (status === 400) return res.status(400).json({ ok: false, error: 'bad code' });
        }
      } else {
        run = await store.run(today, uid);
      }
      const seen = breach.view(day, run);
      if (seen.phase === 'done' && !run.recorded) {
        try {
          const saved = await submitScore(createFirestoreStore(), {
            game_id: 'breach', date: today, category_a: 'breach', category_b: 'daily', score: seen.total,
            mode: 'daily', uid, request_id: `breach-${today}-${uid}`.slice(0, 64), display_name: handle,
          }, new Date(), { server: true });
          if (saved.status === 200) await store.markRecorded(today, uid);
        } catch (err) {
          console.error('breach score save failed', err && err.message);
        }
      }
      let report = null;
      if (req.method === 'GET') {
        const last = breach.shiftDate(today, -1);
        if (!reports.has(last)) {
          const built = await store.report(last);
          if (built) reports.set(last, built);
        }
        if (reports.has(last)) {
          const mine = (await store.run(last, uid)).defend;
          report = { ...reports.get(last), mine: mine ? { rank: Math.max(1, Math.round(mine.rank)), total: mine.total } : null };
        }
      }
      return res.status(status).json({ ...seen, replay, report });
    } catch (err) {
      console.error('breach failed', err && err.message);
      return res.status(500).json({ ok: false, error: 'server error' });
    }
  });

  // Admin: list and edit days, and pick which one runs on each date.
  exports.adminBreach = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(2) }, async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
    const uid = await adminUid(req);
    if (!uid) return res.status(403).json({ ok: false, error: 'admin only' });
    res.set('Cache-Control', 'no-store');
    try {
      const store = createBreachStore(admin.firestore());
      const today = gameDate(new Date());
      if (req.method === 'GET') {
        const dates = Array.from({ length: 14 }, (_, i) => breach.shiftDate(today, i));
        const sets = (await store.sets()).sort((a, b) => a.seq - b.seq).map(({ updated_at, ...s }) => s);
        return res.json({ ok: true, today, sets, days: await store.schedule(dates) });
      }
      const body = bodyOf(req);
      if (body.action === 'save_sets') {
        // One day or a pasted list of days; nothing is saved unless every one passes the checks.
        const list = Array.isArray(body.sets) ? body.sets : [];
        if (!list.length || list.length > 60) return res.status(400).json({ ok: false, error: 'paste 1 to 60 days' });
        const checked = list.map((set) => breach.checkSet(set));
        const bad = checked.findIndex((c) => !c.ok);
        if (bad >= 0) return res.status(400).json({ ok: false, error: 'day ' + (bad + 1) + ': ' + checked[bad].error });
        for (const c of checked) await store.saveSet(c.set);
        return res.json({ ok: true, saved: checked.length });
      }
      if (body.action === 'set_day') {
        const date = String(body.date || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return res.status(400).json({ ok: false, error: 'pick today or a later date' });
        const id = body.clear ? null : String(body.set_id || '');
        if (id && !breach.readySets(await store.sets()).some((s) => s.id === id)) {
          return res.status(400).json({ ok: false, error: 'choose an approved day' });
        }
        if (!(await store.setDay(date, id))) return res.status(409).json({ ok: false, error: 'someone has already opened that day, so it can’t change' });
        return res.json({ ok: true });
      }
      return res.status(400).json({ ok: false, error: 'unknown action' });
    } catch (err) {
      console.error('adminBreach failed', err && err.message);
      return res.status(500).json({ ok: false, error: 'server error' });
    }
  });
}

// The stock game (archived, sample prices). GET /api/stock returns today's run; POST locks one guess { date, round, guess }.
if (stock.stockEnabled(process.env)) {
  exports.stock = onRequest({ region: 'us-central1', cors: false, maxInstances: maxInstancesFor(10) }, async (req, res) => {
    cors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });
    res.set('Cache-Control', 'no-store');
    if (!(await appCheckAllows(req, 'stock'))) return res.status(401).json({ ok: false, error: 'app check failed' });
    if (!(await withinLimit(createRateLimitStore(), req, { bucket: 'stock', limit: 120, now: new Date() }))) {
      return res.status(429).json({ ok: false, error: 'too many requests' });
    }
    const uid = await verifiedUid(req);
    if (!uid) return res.status(401).json({ ok: false, error: 'sign-in token required' });
    try {
      const store = createStockStore(admin.firestore());
      const today = gameDate(new Date());
      const day = await store.day(today);
      let run;
      let status = 200;
      let handle = '';
      if (req.method === 'POST') {
        const body = bodyOf(req);
        if (body.date !== today) return res.status(409).json({ ok: false, error: 'new day' });
        handle = publicHandle(body.display_name);
        ({ run, status } = await store.guess(day, uid, Number(body.round), Number(body.guess)));
        if (status === 400) return res.status(400).json({ ok: false, error: 'bad guess' });
      } else {
        run = await store.run(today, uid);
      }
      if (stock.dayOver(run) && !run.recorded) {
        try {
          const saved = await submitScore(createFirestoreStore(), {
            game_id: 'stock', date: today, category_a: 'stock', category_b: 'daily', score: stock.totalScore(day, run),
            mode: 'daily', uid, request_id: `stock-${today}-${uid}`.slice(0, 64), display_name: handle,
          }, new Date(), { server: true });
          if (saved.status === 200) await store.markRecorded(today, uid);
        } catch (err) {
          console.error('stock score save failed', err && err.message);
        }
      }
      return res.status(status).json(stock.view(day, run));
    } catch (err) {
      console.error('stock failed', err && err.message);
      return res.status(500).json({ ok: false, error: 'server error' });
    }
  });
}
