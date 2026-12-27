// Feedback form. What a player types is only ever stored as a string and shown with textContent: Firestore has no
// query language to inject into, and nothing here is run or turned into HTML.
const MAX_MESSAGE = 1000;
const MAX_BODY = 8000; // bytes: 1,000 characters is at most 4,000, plus the wrapper
const PER_PLAYER_A_DAY = 10;
const ALL_A_DAY = 300; // keeps a flood inside the free tier
const COLLECTION = 'kagedaily_feedback';

// Control and invisible direction characters are dropped; line breaks stay, at most two in a row.
function cleanText(value) {
  return String(value)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2066-\u2069\uFEFF]/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// games: the ids the form offers. A filled "website" box means a script filled the form in.
function check(body, games) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  if (b.website) return { ok: true, drop: true };
  const about = typeof b.about === 'string' && (b.about === 'other' || games.includes(b.about)) ? b.about : '';
  if (!about) return { ok: false, error: 'choose what it is about' };
  if (typeof b.message !== 'string') return { ok: false, error: 'write a message' };
  const message = cleanText(b.message);
  if (!message) return { ok: false, error: 'write a message' };
  if (message.length > MAX_MESSAGE) return { ok: false, error: 'keep it under 1,000 characters' };
  return { ok: true, entry: { about, message } };
}

// Saves unless today's limits are used up. who is a hash of the address, kept only in the day's counter.
async function save(db, entry, who, date, now) {
  const all = db.doc(`${COLLECTION}_days/${date}`);
  const mine = db.doc(`${COLLECTION}_days/${date}_${who}`);
  const ref = db.collection(COLLECTION).doc();
  return db.runTransaction(async (tx) => {
    const [a, m] = [await tx.get(all), await tx.get(mine)];
    const total = a.exists ? a.data().count : 0;
    const own = m.exists ? m.data().count : 0;
    if (total >= ALL_A_DAY || own >= PER_PLAYER_A_DAY) return false;
    const expires_at = new Date(now.getTime() + 2 * 86400000);
    tx.set(all, { count: total + 1, expires_at });
    tx.set(mine, { count: own + 1, expires_at });
    tx.set(ref, { ...entry, date, created_at: now });
    return true;
  });
}

async function list(db, limit = 200) {
  const snap = await db.collection(COLLECTION).orderBy('created_at', 'desc').limit(limit).get();
  return snap.docs.map((d) => {
    const r = d.data();
    const at = r.created_at && r.created_at.toDate ? r.created_at.toDate() : new Date(r.created_at);
    return { id: d.id, about: r.about, message: r.message, date: r.date, at: at.toISOString() };
  });
}

async function remove(db, id) {
  if (!/^[A-Za-z0-9]{1,40}$/.test(String(id || ''))) return false;
  await db.doc(`${COLLECTION}/${id}`).delete();
  return true;
}

module.exports = { MAX_MESSAGE, MAX_BODY, PER_PLAYER_A_DAY, ALL_A_DAY, cleanText, check, save, list, remove };
