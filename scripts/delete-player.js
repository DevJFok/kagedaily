#!/usr/bin/env node
// Removes one player for a "Delete my data" request. Shows what it would remove; add --delete to remove it.
//
//   node scripts/delete-player.js --site staging|live --email someone@example.com
//   node scripts/delete-player.js --site live --name AmberOtter --date 2026-12-29
//   node scripts/delete-player.js --site live --uid <player id>
//
// Needs `npm ci` in backend/functions and a signed-in Google Cloud account (gcloud auth application-default login).
const path = require('path');
const functionsDir = path.join(__dirname, '..', 'backend', 'functions');
const admin = require(path.join(functionsDir, 'node_modules', 'firebase-admin'));
const { findPlayer, deletePlayer, findByName } = require(path.join(functionsDir, 'lib', 'deletePlayer'));

const SITES = { staging: 'swift-implement-516522-s8', live: 'kagedaily' };
const databaseUrl = (project) => `https://${project}-default-rtdb.firebaseio.com`;
const args = {};
process.argv.slice(2).forEach((a, i, all) => { if (a.startsWith('--')) args[a.slice(2)] = all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true; });

async function main() {
  const projectId = SITES[args.site];
  if (!projectId || !(args.uid || args.email || (args.name && args.date))) {
    console.log('Use: --site staging|live with --email, --uid, or --name and --date. Add --delete to remove.');
    process.exit(1);
  }
  admin.initializeApp({ projectId, databaseURL: databaseUrl(projectId) });
  const db = admin.firestore();
  const deps = { db, rtdb: admin.database(), auth: admin.auth(),
    remove: admin.firestore.FieldValue.delete(), field: (...names) => new admin.firestore.FieldPath(...names) };

  let ids = args.uid ? [args.uid] : [];
  if (args.email) ids = [(await deps.auth.getUserByEmail(args.email)).uid];
  if (args.name) ids = await findByName(db, args.name, args.date);
  if (ids.length !== 1) {
    console.log(ids.length ? `More than one player matches: ${ids.join(', ')}. Run again with --uid.` : 'No player found.');
    process.exit(1);
  }
  const found = await findPlayer(deps, ids[0]);
  console.log(`Player ${found.uid} on ${args.site}:`);
  found.docs.forEach((p) => console.log('  ' + p));
  found.summaries.forEach((p) => console.log(`  their row in ${p}`));
  found.realtime.forEach((p) => console.log('  ' + p));
  if (found.account) console.log('  sign-in account');
  if (!args.delete) { console.log('Nothing removed. Run again with --delete to remove all of the above.'); return; }
  await deletePlayer(deps, found);
  console.log('Removed.');
}

main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
