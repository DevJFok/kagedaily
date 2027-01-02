// Friends: asked for from a private room, accepted by the other player, then shown as a ranking.
// One document per player, written only by the server: kagedaily_friends/<uid> = { friends: {uid: {name, at}},
// requests: {fromUid: {name, at}} }. Player ids come from the sign-in token or from a room both are in.
const { rankAll, publicHandle } = require('./leaderboardService');
const rewards = require('./rewards');

const REQUEST_MS = 7 * 86400000;
const MAX_FRIENDS = 100;
const MAX_REQUESTS = 50;
const UID = /^[A-Za-z0-9]{1,128}$/;
const ROOM = /^[0-9]{5}$/;

const friendsPath = (uid) => `kagedaily_friends/${uid}`;

function clean(doc, now) {
  const friends = { ...((doc && doc.friends) || {}) };
  const requests = {};
  Object.entries((doc && doc.requests) || {}).forEach(([from, r]) => {
    if (r && now - r.at < REQUEST_MS) requests[from] = r;
  });
  return { friends, requests };
}

// store: get(uid) -> doc or null; both(a, b, change(docA, docB)) reads and writes the two in one transaction.
// room(code) -> { players: {uid: {name}} } or null.
async function request(store, room, { me, to, code, now }) {
  if (!ROOM.test(code || '') || !UID.test(to || '') || to === me) return { ok: false, error: 'bad request' };
  const data = await room(code);
  const players = (data && data.players) || {};
  if (!players[me] || !players[to]) return { ok: false, error: 'not in that room' };
  const myName = publicHandle(players[me].name) || 'Player';
  const theirName = publicHandle(players[to].name) || 'Player';
  return store.both(me, to, (a, b) => {
    const mine = clean(a, now), theirs = clean(b, now);
    if (mine.friends[to]) return { result: { ok: true, status: 'friends' } };
    // They had already asked me: asking back is a yes.
    if (mine.requests[to]) {
      delete mine.requests[to];
      mine.friends[to] = { name: theirName, at: now };
      theirs.friends[me] = { name: myName, at: now };
      delete theirs.requests[me];
      return { a: mine, b: theirs, result: { ok: true, status: 'friends' } };
    }
    if (theirs.requests[me]) return { result: { ok: true, status: 'asked' } };
    if (Object.keys(theirs.requests).length >= MAX_REQUESTS) return { result: { ok: true, status: 'asked' } };
    theirs.requests[me] = { name: myName, myName: theirName, at: now };
    return { b: theirs, result: { ok: true, status: 'asked' } };
  });
}

async function answer(store, { me, from, accept, now }) {
  if (!UID.test(from || '') || from === me) return { ok: false, error: 'bad request' };
  return store.both(me, from, (a, b) => {
    const mine = clean(a, now), theirs = clean(b, now);
    const asked = mine.requests[from];
    if (!asked) return { result: { ok: false, error: 'no request' } };
    delete mine.requests[from];
    if (!accept) return { a: mine, result: { ok: true } };
    if (Object.keys(mine.friends).length >= MAX_FRIENDS || Object.keys(theirs.friends).length >= MAX_FRIENDS) {
      return { result: { ok: false, error: 'friend list full' } };
    }
    mine.friends[from] = { name: asked.name, at: now };
    theirs.friends[me] = { name: asked.myName || null, at: now };
    delete theirs.requests[me];
    return { a: mine, b: theirs, result: { ok: true } };
  });
}

async function remove(store, { me, id, now }) {
  if (!UID.test(id || '') || id === me) return { ok: false, error: 'bad request' };
  return store.both(me, id, (a, b) => {
    const mine = clean(a, now), theirs = clean(b, now);
    delete mine.friends[id];
    delete theirs.friends[me];
    return { a: mine, b: theirs, result: { ok: true } };
  });
}

// The player and their friends with today's scores and streaks. day(date) -> that day's board rows.
// handle(uid) -> the name the player chose, used when they haven't played today.
async function list(store, day, handle, { me, date, now }) {
  const doc = clean(await store.get(me), now);
  const ids = [me, ...Object.keys(doc.friends)];
  const rows = await day(date);
  const ranked = new Map(rankAll(rows, 'overall', date).map((r) => [r.uid, r]));

  // Days in a row, overall and for each game. A game not yet played today doesn't break its streak.
  const runs = new Map(ids.map((u) => [u, {}]));
  const alive = new Map();
  for (let back = 0; back < rewards.MAX_STREAK_DAYS; back++) {
    const d = rewards.shift(date, -back);
    const byUid = back ? new Map(rankAll(await day(d), 'overall', d).map((r) => [r.uid, r])) : ranked;
    let any = false;
    ids.forEach((u) => {
      const row = byUid.get(u);
      const run = runs.get(u);
      const games = row ? Object.keys(row.points || {}) : [];
      ['all', 'staircase', 'word-chain', 'madehere', 'orderup'].forEach((g) => {
        const key = `${u} ${g}`;
        if (alive.get(key) === false) return;
        const played = g === 'all' ? !!row : games.includes(g);
        if (played) run[g] = (run[g] || 0) + 1;
        else if (back) alive.set(key, false);
        if (alive.get(key) !== false) any = true;
      });
    });
    if (!any) break;
  }

  const people = await Promise.all(ids.map(async (u) => {
    const row = ranked.get(u);
    const name = (row && row.name) || (await handle(u)) || (doc.friends[u] && doc.friends[u].name) || 'Player';
    return {
      id: u, me: u === me, name,
      overall: row ? row.overall : null,
      points: row ? row.points : {},
      streaks: runs.get(u),
    };
  }));
  return {
    ok: true,
    people,
    requests: Object.entries(doc.requests).map(([id, r]) => ({ id, name: r.name, at: r.at })),
  };
}

function createFriendsStore(db) {
  return {
    async get(uid) {
      const snap = await db.doc(friendsPath(uid)).get();
      return snap.exists ? snap.data() : null;
    },
    both(a, b, change) {
      const refA = db.doc(friendsPath(a)), refB = db.doc(friendsPath(b));
      return db.runTransaction(async (tx) => {
        const [sa, sb] = [await tx.get(refA), await tx.get(refB)];
        const out = change(sa.exists ? sa.data() : null, sb.exists ? sb.data() : null);
        if (out.a) tx.set(refA, out.a);
        if (out.b) tx.set(refB, out.b);
        return out.result;
      });
    },
  };
}

module.exports = { REQUEST_MS, MAX_FRIENDS, friendsPath, request, answer, remove, list, createFriendsStore };
