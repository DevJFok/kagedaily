const test = require('node:test');
const assert = require('node:assert/strict');
const { findPlayer, deletePlayer, findByName } = require('../lib/deletePlayer');

// A tiny stand-in for Firestore: documents by path.
function fake(docs) {
  const data = new Map(Object.entries(docs));
  const childIds = (col) => [...new Set([...data.keys()].filter((p) => p.startsWith(col + '/')).map((p) => p.slice(col.length + 1).split('/')[0]))];
  const doc = (p) => ({
    id: p.split('/').pop(), path: p,
    get: async () => ({ exists: data.has(p), data: () => data.get(p) }),
    delete: async () => data.delete(p),
    update: async (field) => { delete data.get(p)[field[0]][field[1]]; },
  });
  const collection = (col, where) => ({
    id: col.split('/').pop(), path: col,
    listDocuments: async () => childIds(col).map((id) => doc(`${col}/${id}`)),
    where: (k, op, v) => collection(col, [k, v]),
    limit: () => collection(col, where),
    get: async () => ({ docs: childIds(col).map((id) => `${col}/${id}`)
      .filter((p) => data.has(p) && (!where || data.get(p)[where[0]] === where[1]))
      .map((p) => ({ id: p.split('/').pop(), ref: doc(p), data: () => data.get(p) })) }),
  });
  return { data, doc, collection, listCollections: async () => [...new Set([...data.keys()].map((p) => p.split('/')[0]))].map((c) => collection(c)) };
}

const me = 'playerAAAA';
const other = 'playerBBBB';
const seed = () => fake({
  [`scores/madehere/${me}/2026-12-29`]: { uid: me },
  [`scores/madehere/${other}/2026-12-29`]: { uid: other },
  'scores/madehere/requests/r1': { score_path: `scores/madehere/${me}/2026-12-29` },
  'scores/madehere/requests/r2': { score_path: `scores/madehere/${other}/2026-12-29` },
  'leaderboards/2026-12-29': { complete: true, players: { [me]: '{}', [other]: '{}' } },
  [`leaderboards/2026-12-29/players/${me}`]: { name: 'AmberOtter' },
  [`leaderboards/2026-12-29/players/${other}`]: { name: 'Other' },
  [`profiles/${me}`]: { handle: 'AmberOtter' },
  'handles/amberotter': { uid: me },
  [`kagedaily_madehere_pins/2026-12-29_${me}`]: { uid: me },
  [`kagedaily_starts/staircase_2026-12-29_${me}`]: {},
  [`kagedaily_starts/staircase_2026-12-29_${other}`]: {},
});
const auth = () => ({ deleted: [], getUser: async () => ({}), async deleteUser(u) { this.deleted.push(u); } });

test('removes one player everywhere and nobody else', async () => {
  const db = seed();
  const deps = { db, rtdb: null, auth: auth(), remove: null, field: (...n) => n };
  await deletePlayer(deps, await findPlayer(deps, me));
  assert.deepEqual([...db.data.keys()].filter((p) => p.includes(me) || p === 'handles/amberotter' || p.endsWith('/r1')), []);
  assert.deepEqual(Object.keys(db.data.get('leaderboards/2026-12-29').players), [other]);
  assert.equal(db.data.size, 5);
  assert.deepEqual(deps.auth.deleted, [me]);
});

test('finds a guest by board name and date, and refuses a bad id', async () => {
  assert.deepEqual(await findByName(seed(), 'amberotter', '2026-12-29'), [me]);
  await assert.rejects(findPlayer({ db: seed(), auth: auth() }, '../x'));
});
