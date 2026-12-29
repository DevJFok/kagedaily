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
