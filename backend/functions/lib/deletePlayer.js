// Finds and removes everything kept about one player, for "Delete my data" requests.
// Run through scripts/delete-player.js. Totals that don't identify anyone (score curves, counts) stay.
const { claimPath } = require('./handles');

// db: Firestore. rtdb: Realtime Database or null. auth: Firebase Auth.
async function findPlayer({ db, rtdb, auth }, uid) {
  if (!/^[A-Za-z0-9:_-]{6,128}$/.test(String(uid || ''))) throw new Error('that is not a player id');
  const docs = new Set();
  const summaries = [];
  const realtime = [];
  const each = async (query) => (await query.get()).docs.forEach((d) => docs.add(d.ref.path));

  // Daily scores, other rounds, and the duplicate-post ledger that points at them.
  for (const game of await db.collection('scores').listDocuments()) {
    await each(db.collection(`${game.path}/${uid}`));
    await each(db.collection(`${game.path}/rounds`).where('uid', '==', uid));
    const requests = await db.collection(`${game.path}/requests`).get();
    requests.docs.forEach((d) => {
      const path = String(d.data().score_path || '');
      if (path.includes(`/${uid}/`) || docs.has(path)) docs.add(d.ref.path);
    });
  }
  // Leaderboard rows, both the player's own document and the day's summary.
  for (const day of await db.collection('leaderboards').listDocuments()) {
    if ((await db.doc(`${day.path}/players/${uid}`).get()).exists) docs.add(`${day.path}/players/${uid}`);
    const summary = await db.doc(day.path).get();
    if (summary.exists && ((summary.data() || {}).players || {})[uid]) summaries.push(day.path);
  }
  // Profile and name claim.
  if ((await db.doc(`profiles/${uid}`).get()).exists) docs.add(`profiles/${uid}`);
  await each(db.collection('handles').where('uid', '==', uid));
  // Saved game records are named {something}_{uid}: round starts, pins, runs.
  for (const col of await db.listCollections()) {
    if (!col.id.startsWith('kagedaily_')) continue;
    (await col.listDocuments()).forEach((d) => { if (d.id.endsWith(`_${uid}`)) docs.add(d.path); });
  }
  if (rtdb) {
    if ((await rtdb.ref(`scores/${uid}`).get()).exists()) realtime.push(`scores/${uid}`);
    const rooms = (await rtdb.ref('rooms').get()).val() || {};
    Object.keys(rooms).forEach((code) => {
      if (((rooms[code] || {}).players || {})[uid]) realtime.push(`rooms/${code}/players/${uid}`);
    });
  }
  let account = null;
  try { account = await auth.getUser(uid); } catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
  return { uid, docs: [...docs].sort(), summaries, realtime, account: !!account };
}

// remove: FieldValue.delete(); field: (...names) => FieldPath.
async function deletePlayer({ db, rtdb, auth, remove, field }, found) {
  for (const path of found.summaries) await db.doc(path).update(field('players', found.uid), remove);
  for (const path of found.docs) await db.doc(path).delete();
  for (const path of found.realtime) await rtdb.ref(path).remove();
  if (found.account) await auth.deleteUser(found.uid);
}

// Player ids behind a leaderboard name on one date (guests can only tell us the name and dates).
async function findByName(db, name, date) {
  const want = String(name).toLowerCase();
  const rows = await db.collection(`leaderboards/${date}/players`).get();
  const ids = rows.docs.filter((d) => String(d.data().name || '').toLowerCase() === want).map((d) => d.id);
  const claim = await db.doc(claimPath(name)).get();
  if (claim.exists && !ids.includes(claim.data().uid)) ids.push(claim.data().uid);
  return ids;
}

module.exports = { findPlayer, deletePlayer, findByName };
