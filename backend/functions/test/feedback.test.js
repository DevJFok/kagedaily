const test = require('node:test');
const assert = require('node:assert');
const fb = require('../lib/feedback');

const games = ['staircase', 'orderup'];
const send = (about, message, extra) => fb.check({ about, message, ...extra }, games);

test('a normal message is kept as typed, code included, as plain text', () => {
  const text = "I like it! <script>alert(1)</script> ' OR 1=1; DROP TABLE users;--";
  assert.deepEqual(send('orderup', text).entry, { about: 'orderup', message: text });
});

test('control and direction characters go, line breaks stay', () => {
  assert.equal(send('other', 'a\u0000b\u202Ec\r\n\n\n\nd').entry.message, 'a b c\n\nd');
});

test('wrong shapes are refused', () => {
  for (const [about, message] of [['nope', 'x'], ['__proto__', 'x'], [['orderup'], 'x'], ['other', ''], ['other', '   '], ['other', { a: 1 }], ['other', 'x'.repeat(1001)]]) {
    assert.equal(send(about, message).ok, false, JSON.stringify([about, message]).slice(0, 60));
  }
  assert.equal(fb.check(null, games).ok, false);
  assert.equal(send('other', 'x'.repeat(1000)).ok, true);
});

test('a filled trap box is quietly dropped', () => {
  assert.equal(send('other', 'buy now', { website: 'http://x' }).drop, true);
});

test('a day has limits for one player and for everyone', async () => {
  const docs = new Map();
  let n = 0;
  const db = {
    doc: (path) => ({ path }),
    collection: (c) => ({ doc: () => ({ path: `${c}/${++n}` }) }),
    runTransaction: (fn) => fn({
      get: async (r) => ({ exists: docs.has(r.path), data: () => docs.get(r.path) }),
      set: (r, v) => docs.set(r.path, v),
    }),
  };
  const save = (who) => fb.save(db, { about: 'other', message: 'hi' }, who, '2026-01-01', new Date());
  for (let i = 0; i < fb.PER_PLAYER_A_DAY; i++) assert.equal(await save('one'), true);
  assert.equal(await save('one'), false);
  assert.equal(await save('two'), true);
  docs.set('kagedaily_feedback_days/2026-01-01', { count: fb.ALL_A_DAY });
  assert.equal(await save('three'), false);
});
