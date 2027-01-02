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

  // The places are looked through side by side, so a long history doesn't make the admin wait.
  // Daily scores, other rounds, and the duplicate-post ledger that points at them.
  const scores = async () => Promise.all((await db.collection('scores').listDocuments()).map(async (game) => {
    await each(db.collection(`${game.path}/${uid}`));
    await each(db.collection(`${game.path}/rounds`).where('uid', '==', uid));
    const requests = await db.collection(`${game.path}/requests`).get();
    requests.docs.forEach((d) => {
      const path = String(d.data().score_path || '');
      if (path.includes(`/${uid}/`) || docs.has(path)) docs.add(d.ref.path);
    });
  }));
  // Leaderboard rows, both the player's own document and the day's summary.
  const boards = async () => Promise.all((await db.collection('leaderboards').listDocuments()).map(async (day) => {
    const [row, summary] = await Promise.all([db.doc(`${day.path}/players/${uid}`).get(), db.doc(day.path).get()]);
    if (row.exists) docs.add(`${day.path}/players/${uid}`);
    if (summary.exists && ((summary.data() || {}).players || {})[uid]) summaries.push(day.path);
  }));
  // Profile and name claim.
  const profile = async () => {
    if ((await db.doc(`profiles/${uid}`).get()).exists) docs.add(`profiles/${uid}`);
    await each(db.collection('handles').where('uid', '==', uid));
  };
  // Saved game records are named {something}_{uid}: round starts, pins, runs.
  const records = async () => Promise.all((await db.listCollections()).filter((c) => c.id.startsWith('kagedaily_')).map(async (col) => {
    (await col.listDocuments()).forEach((d) => { if (d.id.endsWith(`_${uid}`)) docs.add(d.path); });
  }));
  const live = async () => {
    if (!rtdb) return;
    const [own, rooms] = await Promise.all([rtdb.ref(`scores/${uid}`).get(), rtdb.ref('rooms').get()]);
    if (own.exists()) realtime.push(`scores/${uid}`);
    const all = rooms.val() || {};
    Object.keys(all).forEach((code) => {
      if (((all[code] || {}).players || {})[uid]) realtime.push(`rooms/${code}/players/${uid}`);
    });
  };
  // Friends: their own list, and their place on other players' lists and requests.
  const friendOf = [];
  const friends = async () => {
    (await db.collection('kagedaily_friends').get()).docs.forEach((d) => {
      const data = d.data() || {};
      if (d.id === uid) docs.add(d.ref.path);
      else if ((data.friends || {})[uid] || (data.requests || {})[uid]) friendOf.push(d.ref.path);
    });
  };
  await Promise.all([scores(), boards(), profile(), records(), live(), friends()]);
  friendOf.sort();
  summaries.sort();
  realtime.sort();
  let account = null;
  try { account = await auth.getUser(uid); } catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
  return { uid, docs: [...docs].sort(), summaries, friendOf, realtime, account: !!account };
}

// remove: FieldValue.delete(); field: (...names) => FieldPath.
async function deletePlayer({ db, rtdb, auth, remove, field }, found) {
  for (const path of found.summaries) await db.doc(path).update(field('players', found.uid), remove);
  for (const path of found.friendOf || []) {
    await db.doc(path).update(field('friends', found.uid), remove, field('requests', found.uid), remove);
  }
  for (const path of found.docs) await db.doc(path).delete();
  for (const path of found.realtime) await rtdb.ref(path).remove();
  if (found.account) await auth.deleteUser(found.uid);
}

// Player ids behind a leaderboard name (guests can only tell us the name). Without a date, every day is looked at.
async function findByName(db, name, date) {
  const want = String(name).toLowerCase();
  const days = date ? [`leaderboards/${date}`] : (await db.collection('leaderboards').listDocuments()).map((d) => d.path);
  const found = await Promise.all(days.map(async (day) => {
    const rows = await db.collection(`${day}/players`).get();
    return rows.docs.filter((d) => String(d.data().name || '').toLowerCase() === want).map((d) => d.id);
  }));
  const ids = [...new Set(found.flat())];
  const claim = await db.doc(claimPath(name)).get();
  if (claim.exists && !ids.includes(claim.data().uid)) ids.push(claim.data().uid);
  return ids;
}

module.exports = { findPlayer, deletePlayer, findByName };
