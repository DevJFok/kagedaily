const test = require('node:test');
const assert = require('node:assert/strict');
const { allowRequest, withinLimit, clientKey } = require('../lib/rateLimit');

function memStore() {
  const counts = {};
  return {
    counts,
    async hit(docId, limit) {
      const c = counts[docId] || 0;
      if (c >= limit) return false;
      counts[docId] = c + 1;
      return true;
    },
  };
}

const t0 = new Date('2026-12-03T12:00:00Z');

test('allows up to the limit in one window, then refuses', async () => {
  const store = memStore();
  const results = [];
  for (let i = 0; i < 4; i++) results.push(await allowRequest(store, { bucket: 'score', key: 'a', limit: 3, now: t0 }));
  assert.deepEqual(results, [true, true, true, false]);
});

test('keys and buckets are counted separately', async () => {
  const store = memStore();
  for (let i = 0; i < 3; i++) await allowRequest(store, { bucket: 'score', key: 'a', limit: 3, now: t0 });
  assert.equal(await allowRequest(store, { bucket: 'score', key: 'b', limit: 3, now: t0 }), true);
  assert.equal(await allowRequest(store, { bucket: 'submit', key: 'a', limit: 3, now: t0 }), true);
});

test('a new window resets the count', async () => {
  const store = memStore();
  for (let i = 0; i < 3; i++) await allowRequest(store, { bucket: 'score', key: 'a', limit: 3, now: t0 });
  const nextMinute = new Date(t0.getTime() + 60 * 1000);
  assert.equal(await allowRequest(store, { bucket: 'score', key: 'a', limit: 3, now: nextMinute }), true);
});

test('a storage error fails open', async () => {
  const broken = { async hit() { throw new Error('down'); } };
  assert.equal(await withinLimit(broken, { get: () => '', socket: {} }, { bucket: 'score', limit: 1, now: t0 }), true);
});

test('client key uses the first forwarded address and hides it', () => {
  const req = { get: (h) => (h === 'x-forwarded-for' ? '203.0.113.5, 10.0.0.1' : ''), socket: {} };
  const key = clientKey(req);
  assert.equal(key.length, 32);
  assert.equal(key, clientKey({ get: () => '203.0.113.5', socket: {} }));
  assert.ok(!key.includes('203'));
});

test('the browser copy of the name filter matches the server one', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  assert.equal(fs.readFileSync(path.join(__dirname, '../../../assets/name-filter.js'), 'utf8'),
    fs.readFileSync(path.join(__dirname, '../lib/nameFilter.js'), 'utf8'));
});
