// One document per day holding every player's board row, so showing the leaderboard costs one read, not one per player.
// Each row is kept as a JSON string. The player documents stay the source of truth.
const { leaderboardPlayersPath } = require('./leaderboardService');

const summaryPath = (date) => `leaderboards/${date}`;

function pack(row) {
  const { updated_at, ...rest } = row;
  return JSON.stringify(rest);
}

const unpack = (players) => Object.values(players || {}).map((s) => JSON.parse(s));

// Called after a score or a new nickname is saved. A failure only leaves the board briefly behind.
async function saveRow(db, date, row) {
  try {
    await db.doc(summaryPath(date)).set({ players: { [row.uid]: pack(row) } }, { merge: true });
  } catch (err) {
    console.error('board summary write failed', err && err.message);
  }
}

// Every row for the date. The first read of a day fills the summary from the player documents.
async function readRows(db, date) {
  const ref = db.doc(summaryPath(date));
  const snap = await ref.get();
  const data = snap.exists ? snap.data() || {} : {};
  if (data.complete) return unpack(data.players);
  const all = await db.collection(leaderboardPlayersPath(date)).get();
  const rows = all.docs.map((d) => ({ ...d.data(), uid: (d.data() || {}).uid || d.id }));
  if (!rows.length) return rows;
  try {
    return await db.runTransaction(async (tx) => {
      const now = await tx.get(ref);
      const saved = (now.exists && (now.data() || {}).players) || {};
      // Rows already in the summary are at least as new as the ones just read.
      const players = {};
      rows.forEach((row) => { players[row.uid] = saved[row.uid] || pack(row); });
      Object.keys(saved).forEach((uid) => { players[uid] = saved[uid]; });
      tx.set(ref, { complete: true, players });
      return unpack(players);
    });
  } catch (err) {
    console.error('board summary fill failed', err && err.message);
    return rows;
  }
}

module.exports = { summaryPath, saveRow, readRows };
