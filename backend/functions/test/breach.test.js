const test = require('node:test');
const assert = require('node:assert');
const rules = require('../lib/breachService');
const { createBreachStore } = require('../lib/breachStore');
const seed = require('../data/breach-days.json').sets;

const day = rules.buildDay(seed[0], '2026-12-25');
const flat = (n) => new Array(n).fill(1);
const even = { ...day, word_seeds: flat(12), emoji_seeds: flat(6), number_seeds: flat(10), symbol_seeds: flat(6), hack_emoji_seeds: flat(6), hack_number_seeds: flat(10) };

test('there are 14 approved days and every one passes the admin checks', () => {
  assert.strictEqual(seed.length, 14);
  assert.strictEqual(new Set(seed.map((s) => s.id)).size, 14);
  seed.forEach((s) => assert.deepStrictEqual([s.id, rules.checkSet(s).error], [s.id, undefined]));
});

test('code counts are 60, 720, 4320 and 60', () => {
  assert.deepStrictEqual([0, 1, 2, 3].map((r) => rules.totalCodes(day, r)), [60, 720, 4320, 60]);
});

test('with zero players the ranking comes from the seeds alone', () => {
  // Golf: flag emoji (30) and the number 1 (26) are the heaviest seeds.
  assert.deepStrictEqual(rules.score(day, 0, {}, [0, 1]), { rank: 1, total: 60, points: 0 });
  assert.deepStrictEqual(rules.score(day, 0, undefined, [0, 1]), rules.score(day, 0, { players: 0, picks: {}, codes: {} }, [0, 1]));
  assert.ok(rules.score(day, 0, {}, [5, 4]).points > 80);
});

test('tied codes share the middle rank of their group', () => {
  // Every code is equal: all 60 sit at rank 30.5 and score 50.
  assert.deepStrictEqual(rules.score(even, 0, {}, [3, 3]), { rank: 30.5, total: 60, points: 50 });
  assert.strictEqual(rules.rankOf([5, 3, 3, 1], 1), 2.5);
  assert.strictEqual(rules.rankOf([5, 3, 3, 1], 2), 2.5);
  assert.strictEqual(rules.rankOf([5, 3, 3, 1], 3), 4);
});

test('defence points run from 0 to 100 and hack points are the reverse', () => {
  assert.strictEqual(rules.pointsFor('defend', 1, 60), 0);
  assert.strictEqual(rules.pointsFor('defend', 60, 60), 100);
  assert.strictEqual(rules.pointsFor('hack', 1, 60), 100);
  assert.strictEqual(rules.pointsFor('hack', 60, 60), 0);
});

test('weight is 200 x chip shares + players on that exact code', () => {
  const counts = { picks: { 0: { 2: 4 }, 1: { 3: 4 } }, codes: { '2_3': 4 } };
  const weights = rules.weigh(even, 0, counts);
  const scale = (6 + 4) * (10 + 4);
  const at = rules.indexOf(even, 0, [2, 3]);
  assert.ok(Math.abs(weights[at] / scale - (200 * (5 / 10) * (5 / 14) + 4)) < 1e-9);
  assert.strictEqual(rules.rankOf(weights, at), 1);
});

test('codes and their numbers convert both ways', () => {
  for (const i of [0, 1, 59, 717, 4319]) assert.strictEqual(rules.indexOf(day, 2, rules.codeAt(day, 2, i)), i);
  assert.ok(!rules.validCode(day, 0, [6, 0]));
  assert.ok(!rules.validCode(day, 0, [0]));
  assert.ok(!rules.validCode(day, 0, ['0', 0]));
});

test('the replay counts up to the player and ends on their code', () => {
  const code = [5, 4];
  const { rank } = rules.score(day, 0, {}, code);
  const frames = rules.replay(day, 0, {}, code, rank);
  assert.deepStrictEqual(frames[frames.length - 1], { n: Math.round(rank), code });
  assert.ok(frames.every((f, i) => !i || f.n >= frames[i - 1].n));
  assert.strictEqual(rules.replay(day, 0, {}, [0, 1], 1).length, 1);
});

test('the browser view holds no weights, counts or ranking before a lock', () => {
  const text = JSON.stringify(rules.view(day, { rounds: [] }));
  assert.ok(!/"(\w*seeds|picks|players|weights?)":/.test(text));
  assert.deepStrictEqual(rules.view(day, { rounds: [] }).results, []);
});

test('admin checks reject words that are not 5 letters', () => {
  const bad = { ...seed[0], words: ['PUTT'].concat(seed[0].words.slice(1)) };
  assert.match(rules.checkSet(bad).error, /not exactly 5 letters/);
  assert.match(rules.checkSet({ ...seed[0], number_seeds: [1] }).error, /number weights/);
  assert.match(rules.checkSet({ ...seed[0], emoji_seeds: [0, 0, 0, 0, 0, 0] }).error, /emoji weights/);
});

test('the automatic pick uses approved days only and follows an admin pick', () => {
  const all = seed.map((s, i) => ({ ...s, seq: i + 1, status: i < 2 ? 'approved' : 'draft' }));
  const ids = [0, 1, 2, 3].map((n) => rules.setForDate(all, rules.shiftDate('2026-12-25', n), null).id);
  assert.deepStrictEqual(ids, [ids[0], ids[1], ids[0], ids[1]]);
  assert.notStrictEqual(ids[0], ids[1]);
  assert.strictEqual(rules.setForDate(all, '2026-12-25', seed[1].id).id, seed[1].id);
  assert.strictEqual(rules.setForDate(all, '2026-12-25', seed[5].id).id, ids[0]);
});

test('Breach is switched on for staging only', () => {
  assert.ok(rules.breachEnabled({ GCLOUD_PROJECT: 'swift-implement-516522-s8' }));
  assert.ok(!rules.breachEnabled({ GCLOUD_PROJECT: 'kagedaily' }));
  assert.ok(!rules.breachEnabled({}));
});

// A small in-memory stand-in for the parts of Firestore the store uses.
function fakeDb() {
  const data = new Map();
  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const doc = (path) => ({
    path,
    get: async () => ({ id: path.split('/')[1], exists: data.has(path), data: () => clone(data.get(path)) }),
    set: async (v, o) => { data.set(path, o && o.merge ? { ...data.get(path), ...clone(v) } : clone(v)); },
    delete: async () => { data.delete(path); },
  });
  return {
    doc,
    collection: (name) => ({
      doc: (id) => doc(`${name}/${id}`),
      get: async () => ({ docs: await Promise.all([...data.keys()].filter((k) => k.startsWith(name + '/')).map((k) => doc(k).get())) }),
    }),
    batch: () => { const ops = []; return { set: (r, v) => ops.push(() => r.set(v)), commit: async () => { for (const op of ops) await op(); } }; },
    runTransaction: (fn) => fn({ get: (r) => r.get(), set: (r, v) => { r.set(v); } }),
  };
}

test('a day is saved once, each round locks once and the score never changes', async () => {
  const db = fakeDb();
  const store = createBreachStore(db);
  const today = await store.day('2026-12-25');
  assert.strictEqual((await store.sets()).length, 14);
  await store.saveSet({ ...(await store.sets()).find((s) => s.id === today.set_id), theme: 'Changed later' });
  assert.strictEqual((await store.day('2026-12-25')).theme, today.theme);
  assert.strictEqual(await store.setDay('2026-12-25', 'golf-ceo'), false);

  const first = await store.lock(today, 'a', 0, [0, 1]);
  assert.strictEqual(first.status, 200);
  assert.strictEqual((await store.lock(today, 'a', 0, [5, 4])).status, 409);
  assert.strictEqual((await store.lock(today, 'a', 2, [0, 0, 0, 0])).status, 409);
  assert.strictEqual((await store.lock(today, 'a', 1, [99, 0, 0])).status, 400);
  for (const uid of ['b', 'c', 'd']) await store.lock(today, uid, 0, [5, 4]);
  assert.deepStrictEqual((await store.run('2026-12-25', 'a')).rounds[0].points, first.result.points);

  const report = await store.report('2026-12-25');
  assert.strictEqual(report.rounds[0].players, 4);
  assert.strictEqual(report.rounds[0].top.length, 5);
  assert.strictEqual(report.rounds[1].players, 0);
  assert.strictEqual(await store.report('2026-12-24'), null);
});
