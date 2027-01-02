const test = require('node:test');
const assert = require('node:assert');
const F = require('../lib/friendsService');

function store() {
  const docs = new Map();
  return {
    docs,
    get: async (u) => docs.get(u) || null,
    both: async (a, b, change) => {
      const out = change(docs.get(a) || null, docs.get(b) || null);
      if (out.a) docs.set(a, out.a);
      if (out.b) docs.set(b, out.b);
      return out.result;
    },
  };
}
const room = async (code) => (code === '12345' ? { players: { ann: { name: 'Ann' }, bo: { name: 'Bo' } } } : null);
const NOW = Date.parse('2027-01-02T12:00:00Z');

test('a request needs both players in the room', async () => {
  const s = store();
  assert.equal((await F.request(s, room, { me: 'ann', to: 'zed', code: '12345', now: NOW })).ok, false);
  assert.equal((await F.request(s, room, { me: 'ann', to: 'bo', code: '99999', now: NOW })).ok, false);
  assert.equal((await F.request(s, room, { me: 'ann', to: 'ann', code: '12345', now: NOW })).ok, false);
  assert.equal(s.docs.size, 0);
});

test('ask, accept, remove', async () => {
  const s = store();
  assert.equal((await F.request(s, room, { me: 'ann', to: 'bo', code: '12345', now: NOW })).status, 'asked');
  assert.equal((await F.request(s, room, { me: 'ann', to: 'bo', code: '12345', now: NOW })).status, 'asked');
  assert.equal(Object.keys(s.docs.get('bo').requests).length, 1);
  assert.equal((await F.answer(s, { me: 'bo', from: 'ann', accept: true, now: NOW })).ok, true);
  assert.ok(s.docs.get('bo').friends.ann && s.docs.get('ann').friends.bo);
  await F.remove(s, { me: 'ann', id: 'bo', now: NOW });
  assert.deepEqual([s.docs.get('ann').friends, s.docs.get('bo').friends], [{}, {}]);
});

test('declining leaves no friendship, old requests expire, and asking back is a yes', async () => {
  const s = store();
  await F.request(s, room, { me: 'ann', to: 'bo', code: '12345', now: NOW });
  await F.answer(s, { me: 'bo', from: 'ann', accept: false, now: NOW });
  assert.deepEqual(s.docs.get('bo').friends, {});
  await F.request(s, room, { me: 'ann', to: 'bo', code: '12345', now: NOW });
  assert.equal((await F.answer(s, { me: 'bo', from: 'ann', accept: true, now: NOW + F.REQUEST_MS })).ok, false);
  await F.request(s, room, { me: 'ann', to: 'bo', code: '12345', now: NOW });
  assert.equal((await F.request(s, room, { me: 'bo', to: 'ann', code: '12345', now: NOW })).status, 'friends');
});

test('the list has today’s scores and a streak for each game', async () => {
  const s = store();
  s.docs.set('ann', { friends: { bo: { name: 'Bo', at: NOW } }, requests: {} });
  const rows = {
    '2027-01-02': [{ uid: 'ann', name: 'Ann', madehere: 80, madehere_at: 1 }],
    '2027-01-01': [{ uid: 'ann', name: 'Ann', madehere: 70, madehere_at: 1 }, { uid: 'bo', name: 'Bo', staircase: 50, staircase_at: 1 }],
    '2026-12-31': [{ uid: 'bo', name: 'Bo', staircase: 40, staircase_at: 1 }],
  };
  const out = await F.list(s, async (d) => rows[d] || [], async () => '', { me: 'ann', date: '2027-01-02', now: NOW });
  const [ann, bo] = out.people;
  assert.equal(ann.overall, 80);
  assert.equal(ann.streaks.all, 2);
  assert.equal(ann.streaks.madehere, 2);
  assert.equal(bo.overall, null);
  assert.equal(bo.streaks.staircase, 2);
  assert.equal(bo.streaks.madehere || 0, 0);
});
