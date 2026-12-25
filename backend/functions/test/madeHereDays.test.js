const test = require('node:test');
const assert = require('node:assert/strict');
const { PLAN, createMadeHereStore, legacyPick, shiftDate, DAYS } = require('../lib/madeHereDays');
const { seedProducts, liveProducts } = require('../lib/madeHereCatalog');
const browser = require('../../../madehere/daily.js');

const products = liveProducts(seedProducts());
const ids = (list) => list.map((p) => p.id);

function memoryDb() {
  const docs = new Map();
  let reads = 0;
  const snap = (path) => ({ exists: docs.has(path), data: () => docs.get(path) });
  const doc = (path) => ({
    path,
    get: async () => { reads++; return snap(path); },
    set: async (v) => { docs.set(path, v); },
  });
  return {
    docs,
    reads: () => reads,
    doc,
    collection: (name) => ({
      orderBy: () => ({ limit: () => ({ get: async () => {
        reads++;
        const all = [...docs].filter(([k]) => k.startsWith(name + '/')).map(([, v]) => v).sort((a, b) => (a.date < b.date ? -1 : 1));
        return { empty: !all.length, docs: all.slice(0, 1).map((v) => ({ data: () => v })) };
      } }) }),
    }),
    runTransaction: async (fn) => fn({ get: async (ref) => snap(ref.path), set: (ref, v) => docs.set(ref.path, v) }),
  };
}
const storeFor = (db, list = () => products, plan = {}) => createMadeHereStore(db, { build: async () => list(), seedKey: 'a', plan });

test('the server copy of the old pick matches the browser', () => {
  for (const date of ['2026-12-24', '2026-12-25', '2027-02-11']) {
    assert.deepEqual(ids(legacyPick(products, date)), ids(browser.pickDaily(products, date)));
  }
});

test('the first stored day is the one players already saw, and it never changes', async () => {
  const db = memoryDb();
  const day = await storeFor(db).day('2026-12-25', '2026-12-25');
  assert.deepEqual(ids(day.products), ids(browser.pickDaily(products, '2026-12-25')));
  const extra = { ...products[0], id: 'aaa-new-thing' };
  const again = await storeFor(db, () => [extra, ...products]).day('2026-12-25', '2026-12-26');
  assert.deepEqual(ids(again.products), ids(day.products));
});

test('no product repeats within 7 days, including across the switch', async () => {
  const db = memoryDb();
  const store = storeFor(db);
  const days = [];
  for (let i = -6; i < 0; i++) days.push(ids(browser.pickDaily(products, shiftDate('2026-12-25', i))));
  for (let i = 0; i < 60; i++) {
    const date = shiftDate('2026-12-25', i);
    days.push(ids((await store.day(date, date)).products));
  }
  // From the second stored day on, each day shares nothing with the six before it.
  for (let n = 7; n < days.length; n++) {
    const before = new Set(days.slice(n - 6, n).flat());
    assert.deepEqual(days[n].filter((id) => before.has(id)), [], 'day ' + n);
  }
});

test('the admin schedule wins, and other dates are never chosen early', async () => {
  const db = memoryDb();
  const want = ids(products.filter((p) => !p.practiceOnly).slice(10, 15));
  db.docs.set('kagedaily_madehere_archive/2027-01-05', { date: '2027-01-05', product_ids: want });
  const store = storeFor(db);
  assert.equal(await store.day('2027-01-05', '2027-01-04'), null);
  assert.equal(db.docs.has(DAYS + '/2027-01-05'), false);
  const before = ids((await store.day('2027-01-04', '2027-01-04')).products);
  assert.ok(before.length === 5);
  assert.deepEqual(ids((await store.day('2027-01-05', '2027-01-05')).products), want);
});

test('a page load reads the catalog once, not every product', async () => {
  const db = memoryDb();
  let built = 0;
  const make = () => createMadeHereStore(db, { build: async () => { built++; return products; }, seedKey: 'a' });
  await make().catalog();
  const cold = make();
  const before = db.reads();
  await cold.catalog();
  await cold.catalog();
  assert.equal(db.reads() - before, 1);
  assert.equal(built, 1);
  await createMadeHereStore(db, { build: async () => { built++; return products; }, seedKey: 'b' }).catalog();
  assert.equal(built, 2);
});

test('an admin can replace a day that has started, and it shows at once', async () => {
  const db = memoryDb();
  const store = storeFor(db);
  const first = ids((await store.day('2027-01-05', '2027-01-05')).products);
  const want = ids(products.filter((p) => !p.practiceOnly && !first.includes(p.id)).slice(0, 5));
  assert.equal(await store.replace('2027-01-05', want.slice(0, 4)), false);
  assert.equal(await store.replace('2027-01-05', want), true);
  assert.deepEqual(ids((await store.day('2027-01-05', '2027-01-05')).products), want);
});

test('days picked in code are used unless an admin entry replaces them', async () => {
  for (const [date, want] of Object.entries(PLAN)) {
    const db = memoryDb();
    assert.deepEqual(ids((await storeFor(db, () => products, PLAN).day(date, date)).products), want, date);
  }
  const db = memoryDb();
  const own = ids(products.filter((p) => !p.practiceOnly).slice(0, 5));
  db.docs.set('kagedaily_madehere_archive/2026-12-26', { date: '2026-12-26', product_ids: own });
  assert.deepEqual(ids((await storeFor(db, () => products, PLAN).day('2026-12-26', '2026-12-26')).products), own);
});
