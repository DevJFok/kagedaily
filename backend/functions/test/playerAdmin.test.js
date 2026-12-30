const test = require('node:test');
const assert = require('node:assert/strict');
const { playerRequest } = require('../lib/playerAdmin');

const notFound = () => Promise.reject(Object.assign(new Error('x'), { code: 'auth/user-not-found' }));
const deps = (claims) => ({ auth: { getUserByEmail: notFound, getUser: async () => ({ email: 'a@b.c', customClaims: claims }) } });
const ask = (body, d = deps()) => playerRequest({ body, adminUid: 'adminAAAA', deps: d });

test('refuses bad requests, unknown emails and admin accounts', async () => {
  assert.equal((await ask({ action: 'nope' })).status, 400);
  assert.equal((await ask({ action: 'preview' })).status, 400);
  assert.equal((await ask({ action: 'preview', email: 'no@one.com' })).status, 404);
  assert.equal((await ask({ action: 'delete', email: 'a@b.com' })).status, 400);
  assert.equal((await ask({ action: 'delete', uid: 'adminAAAA' })).status, 403);
  assert.equal((await ask({ action: 'delete', uid: 'someoneBBB' }, deps({ admin: true }))).status, 403);
});

test('equal scores share a place on the board, and a missed OrderUp block stays marked', () => {
  const { formatBoard } = require('../lib/leaderboardService');
  const docs = [30, 21, 21, 10].map((n, i) => ({ uid: 'u' + i, name: 'P' + i, staircase: n, staircase_at: i + 1 }));
  assert.deepEqual(formatBoard(docs, 10, 'staircase', 'u2', '2026-12-30').entries.map((e) => e.rank), [1, 2, 2, 4]);
  assert.equal(formatBoard(docs, 10, 'staircase', 'u2', '2026-12-30').me.rank, 2);
  const svc = require('../lib/orderupService');
  const seed = require('../data/orderup-topics.json').topics.map((t, i) => ({ ...t, seq: i + 1 }));
  const day = svc.buildDay(svc.readyTopics(seed).slice(0, 1), '2026-12-30', () => 0.3);
  const top = day.topics[0].items[1].value > day.topics[0].items[0].value;
  const { run, correct } = svc.judge(day, svc.freshRun(1, true), 0, 1, top ? 1 : 0);
  assert.equal(correct, false);
  assert.equal(svc.view(day, run).stack.filter((b) => b.miss).length, 1);
});
