const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { claim, BOT_FIRST, BOT_LAST } = require('../lib/handles');
const { publicHandle, resolveName } = require('../lib/leaderboardService');

function fakeDb(start = {}) {
  const docs = new Map(Object.entries(start));
  const doc = (p) => ({ path: p });
  const snap = (p) => ({ exists: docs.has(p), data: () => docs.get(p) });
  return {
    docs,
    doc,
    collection: (c) => ({ where: (f, _, v) => ({ limit: () => ({ get: async () => ({
      docs: [...docs].filter(([p, d]) => p.startsWith(`${c}/`) && d[f] === v).map(([p]) => ({ id: p.split('/')[1] })),
    }) }) }) }),
    runTransaction: (fn) => fn({
      get: async (r) => snap(r.path),
      set: (r, d, o) => docs.set(r.path, o && o.merge ? { ...docs.get(r.path), ...d } : d),
      delete: (r) => docs.delete(r.path),
    }),
  };
}
const ask = (db, uid, handle, todayRows) => claim(db, {
  uid, handle, todayRows, now: new Date(), profilePath: `profiles/${uid}`, entryPath: `board/${uid}`,
});

test('names need not start with a letter, and are 3 to 16 long', () => {
  assert.equal(publicHandle('99_luft'), '99_luft');
  assert.equal(publicHandle('ab'), '');
  assert.equal(publicHandle('has space'), '');
});

test('a name is one per player, ignoring case, and renaming frees the old one', async () => {
  const db = fakeDb();
  assert.equal((await ask(db, 'a', 'HappyMan')).taken, false);
  assert.equal((await ask(db, 'b', 'happyman')).taken, true);
  assert.equal((await ask(db, 'a', 'HAPPYMAN')).taken, false);
  assert.equal((await ask(db, 'a', 'Other1')).taken, false);
  assert.equal((await ask(db, 'b', 'HappyMan')).taken, false);
});

test('names on old profiles, on today’s board and on computer players are taken', async () => {
  const db = fakeDb({ 'profiles/old': { handle: 'Veteran' } });
  assert.equal((await ask(db, 'b', 'Veteran')).taken, true);
  assert.equal((await ask(db, 'b', 'Newbie', [{ uid: 'c', name: 'newbie' }])).taken, true);
  assert.equal((await ask(db, 'b', 'zestyyak')).taken, true);
});

test('today’s row takes the new name', async () => {
  const db = fakeDb({ 'board/a': { name: 'Old', total: 5 } });
  const out = await ask(db, 'a', 'Fresh');
  assert.equal(out.entry.name, 'Fresh');
  assert.equal(db.docs.get('board/a').total, 5);
});

test('the saved name wins over what the browser sends', () => {
  assert.equal(resolveName({ name: 'Sent', profile: { handle: 'Saved' } }), 'Saved');
  assert.equal(resolveName({ name: 'Sent' }), 'Sent');
});

test('the computer players’ name lists match assets/bots.js', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../../assets/bots.js'), 'utf8');
  const list = (n) => src.match(new RegExp(`var ${n} = \\[([^\\]]*)\\]`))[1].match(/[A-Za-z]+/g);
  assert.deepEqual(list('FIRST'), BOT_FIRST);
  assert.deepEqual(list('LAST'), BOT_LAST);
});
