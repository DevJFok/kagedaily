// Vercel function: POST /api/score. Thin wrapper around the score service.
const { submitScore } = require('../lib/scoreService');
const { createFirestoreStore } = require('../lib/firestoreStore');

// Origins allowed to call the API from a browser.
const ALLOWED_ORIGINS = ['https://kagedaily.com', 'https://staging.kagedaily.com'];

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

module.exports = async function handler(req, res) {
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
};
