// Fixed-window rate limit per client IP. Each window is one document in rate_limits.
const crypto = require('crypto');

const WINDOW_MS = 60 * 1000;

// Hashed so raw IP addresses are never stored. Uses the first address in X-Forwarded-For. Through the website
// (Firebase Hosting) that is the visitor's real address: Hosting drops whatever the client sent (checked on
// staging, 29 Dec 2026). A direct call to the function's own address is not covered by that; App Check is.
function clientKey(req) {
  const forwarded = String(req.get('x-forwarded-for') || '').split(',')[0].trim();
  const ip = forwarded || (req.socket && req.socket.remoteAddress) || 'unknown';
  return crypto.createHash('sha256').update(ip).digest('hex').slice(0, 32);
}

// store: { hit(docId, limit, expiresAt) } returns true when the request fits in the limit and counts it.
async function allowRequest(store, { bucket, key, limit, now }) {
  const windowStart = Math.floor(now.getTime() / WINDOW_MS);
  const docId = `${bucket}_${key}_${windowStart}`;
  const expiresAt = new Date((windowStart + 2) * WINDOW_MS);
  return store.hit(docId, limit, expiresAt);
}

// Fails open: if the limit check errors, the request is allowed so a storage hiccup does not block players.
async function withinLimit(store, req, { bucket, limit, now }) {
  try {
    return await allowRequest(store, { bucket, key: clientKey(req), limit, now });
  } catch (err) {
    console.error('rate limit check failed', err && err.message);
    return true;
  }
}

module.exports = { allowRequest, withinLimit, clientKey, WINDOW_MS };
