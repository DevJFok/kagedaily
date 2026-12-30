// The admin page's "Delete player": find one player, show what is kept, then remove it.
const { findPlayer, deletePlayer, findByName } = require('./deletePlayer');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NAME = /^[A-Za-z0-9_-]{3,32}$/;
const fail = (status, error) => ({ status, body: { ok: false, error } });

// body: { action: 'preview' | 'delete', email } or { ..., name } (date optional) or { ..., uid }. Deleting takes the uid only.
async function playerRequest({ body, adminUid, deps }) {
  const { action } = body || {};
  if (action !== 'preview' && action !== 'delete') return fail(400, 'bad request');
  let uid = String(body.uid || '').trim();
  if (action === 'preview' && !uid) {
    const email = String(body.email || '').trim();
    const name = String(body.name || '').trim();
    if (email) {
      try { uid = (await deps.auth.getUserByEmail(email)).uid; }
      catch (e) { if (e.code === 'auth/user-not-found' || e.code === 'auth/invalid-email') return fail(404, 'no account with that email'); throw e; }
    } else if (NAME.test(name)) {
      const date = DATE.test(String(body.date || '')) ? body.date : '';
      const ids = await findByName(deps.db, name, date);
      if (ids.length > 1) return fail(409, 'more than one player has that name: ' + ids.join(', '));
      if (!ids.length) return fail(404, 'no player with that name');
      uid = ids[0];
    } else return fail(400, 'give an email, or a leaderboard name');
  }
  if (!/^[A-Za-z0-9:_-]{6,128}$/.test(uid)) return fail(400, 'that is not a player id');
  let account = null;
  try { account = await deps.auth.getUser(uid); } catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
  if (uid === adminUid || (account && account.customClaims && account.customClaims.admin)) return fail(403, 'admin accounts can’t be deleted here');
  const found = await findPlayer(deps, uid);
  const summary = {
    uid,
    email: (account && account.email) || '',
    account: found.account,
    records: found.docs.length + found.realtime.length + found.summaries.length,
    paths: [...found.docs, ...found.summaries.map((p) => p + ' (row)'), ...found.realtime],
  };
  if (action === 'delete') {
    await deletePlayer(deps, found);
    // Who removed which player, without their email.
    console.log('player deleted', JSON.stringify({ uid, by: adminUid, records: summary.records }));
  }
  return { status: 200, body: { ok: true, deleted: action === 'delete', player: summary } };
}

module.exports = { playerRequest };
