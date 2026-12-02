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
