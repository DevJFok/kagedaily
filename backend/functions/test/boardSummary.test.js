const test = require('node:test');
const assert = require('node:assert/strict');
const { saveRow, readRows, summaryPath } = require('../lib/boardSummary');

function fakeDb(players) {
  const docs = new Map();
  const count = { reads: 0 };
  const snap = (p) => ({ exists: docs.has(p), data: () => docs.get(p) });
  const merge = (p, v) => docs.set(p, { ...docs.get(p), ...v, players: { ...(docs.get(p) || {}).players, ...v.players } });
  const db = {
    doc: (p) => ({ path: p, get: async () => { count.reads += 1; return snap(p); }, set: async (v) => merge(p, v) }),
    collection: () => ({ get: async () => { count.reads += players.length; return { docs: players.map((d) => ({ id: d.uid, data: () => d })) }; } }),
    runTransaction: async (fn) => fn({ get: async (r) => snap(r.path), set: (r, v) => docs.set(r.path, v) }),
  };
  return { db, docs, count };
}

test('the first view fills the summary, and later views cost one read', async () => {
  const { db, count } = fakeDb([{ uid: 'a', name: 'Ann', staircase: 10 }, { uid: 'b', name: 'Bo', staircase: 5 }]);
  assert.equal((await readRows(db, '2026-12-28')).length, 2);
  count.reads = 0;
  const rows = await readRows(db, '2026-12-28');
  assert.equal(count.reads, 1);
  assert.deepEqual(rows.map((r) => r.name).sort(), ['Ann', 'Bo']);
});

test('a new score updates the summary and keeps the others', async () => {
  const { db, docs } = fakeDb([{ uid: 'a', name: 'Ann', staircase: 10 }]);
  await saveRow(db, '2026-12-28', { uid: 'c', name: 'Cy', staircase: 7, updated_at: new Date() });
  assert.equal(docs.get(summaryPath('2026-12-28')).complete, undefined);
  assert.equal((await readRows(db, '2026-12-28')).length, 2);
  await saveRow(db, '2026-12-28', { uid: 'a', name: 'Annie', staircase: 10 });
  const rows = await readRows(db, '2026-12-28');
  assert.deepEqual(rows.map((r) => r.name).sort(), ['Annie', 'Cy']);
});
