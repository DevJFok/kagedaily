// Cloud Function: POST /score. Runs under the project's own service account, so no key is needed.
const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { submitScore } = require('./lib/scoreService');
const { createFirestoreStore } = require('./lib/firestoreStore');

if (!admin.apps.length) admin.initializeApp();

const ALLOWED_ORIGINS = ['https://kagedaily.com', 'https://staging.kagedaily.com'];

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Vary', 'Origin');
  }
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
}

exports.score = onRequest({ region: 'us-central1', cors: false, maxInstances: 10 }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });

  // TODO before launch: App Check token check and per-IP / per-account rate limit.
  try {
    const result = await submitScore(createFirestoreStore(), req.body, new Date());
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('score submit failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Player word submissions. Device ID is hashed before it is stored.
const crypto = require('crypto');
const { onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { intake } = require('./lib/intake');
const { createIntakeStore, createDecisionStore } = require('./lib/reviewStore');
const { decideReview } = require('./lib/reviewService');

exports.submitWord = onRequest({ region: 'us-central1', cors: false, maxInstances: 10 }, async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });

  const body = req.body || {};
  const device = String(body.device || '').slice(0, 100);
  if (!device) return res.status(400).json({ ok: false, error: 'nothing to add' });
  const deviceKey = crypto.createHash('sha256').update(device).digest('hex');
  const date = new Date().toISOString().slice(0, 10);

  try {
    const result = await intake(createIntakeStore(), { deviceKey, date, items: body.words, now: new Date() });
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('word submit failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// Runs when a reviewer sets a review to approve or reject. Writes words and bans, or returns the review.
exports.onReviewDecided = onDocumentUpdated('kagedaily_reviews/{reviewId}', async (event) => {
  const after = event.data && event.data.after && event.data.after.data();
  if (!after) return;
  const status = String(after.status || '').toLowerCase();
  if (status !== 'approve' && status !== 'reject') return;
  await decideReview(createDecisionStore(), event.params.reviewId, new Date());
});
