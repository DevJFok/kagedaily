const test = require('node:test');
const assert = require('node:assert');
const { createOrderUpStore } = require('../lib/orderupStore');

const fakeDb = (docs) => ({ doc: (path) => ({ get: async () => ({ exists: path in docs, data: () => docs[path] }) }) });

test('planned topics for a date: fixed day, then the pick, then the usual choice', async () => {
  const store = createOrderUpStore(fakeDb({
    'kagedaily_orderup_schedule/2026-01-01': { topics: [{ topic_id: 'a' }] },
    'kagedaily_orderup_picks/2026-01-02': { topic_ids: ['b', 'c'] },
  }));
  assert.deepStrictEqual(await store.planned('2026-01-01'), ['a']);
  assert.deepStrictEqual(await store.planned('2026-01-02'), ['b']); // one topic a day
  await store.planned('2026-01-03'); // must not throw
});
