// Replaces production's word and ban collections with the staging copy.
//   Source: staging project (read only), credentials from --source-creds.
//   Target: production project kagedaily, credentials from --target-creds.
// Always writes a backup of the target first. Without --apply it only prints the plan.
// Usage:
//   node scripts/replace-words.js --source-creds a.json --target-creds b.json --backup backup.json [--apply]
const fs = require('fs');
const { Firestore } = require('@google-cloud/firestore');
const { planReplace } = require('../lib/replacePlan');

const SOURCE_PROJECT = 'swift-implement-516522-s8';
const TARGET_PROJECT = 'kagedaily';
const COLLECTIONS = ['kagedaily_words', 'kagedaily_banned'];
const BATCH = 400;

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? null : process.argv[i + 1];
}

async function readAll(db, name) {
  const snap = await db.collection(name).get();
  return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
}

async function commitInBatches(db, ops) {
  for (let i = 0; i < ops.length; i += BATCH) {
    const batch = db.batch();
    ops.slice(i, i + BATCH).forEach((op) => {
      const ref = db.collection(op.collection).doc(op.id);
      if (op.delete) batch.delete(ref);
      else batch.set(ref, op.data);
    });
    await batch.commit();
  }
}

async function main() {
  const sourceCreds = arg('--source-creds');
  const targetCreds = arg('--target-creds');
  const backupPath = arg('--backup');
  const apply = process.argv.includes('--apply');
  if (!sourceCreds || !targetCreds || !backupPath) throw new Error('need --source-creds, --target-creds and --backup');

  const source = new Firestore({ projectId: SOURCE_PROJECT, keyFilename: sourceCreds });
  const target = new Firestore({ projectId: TARGET_PROJECT, keyFilename: targetCreds });
  if (source.projectId !== SOURCE_PROJECT || target.projectId !== TARGET_PROJECT) {
    throw new Error('project check failed');
  }

  const backup = {};
  const ops = [];
  for (const name of COLLECTIONS) {
    const sourceDocs = await readAll(source, name);
    const targetDocs = await readAll(target, name);
    backup[name] = targetDocs;
    const plan = planReplace(sourceDocs, targetDocs);
    console.log(JSON.stringify({ collection: name, source: sourceDocs.length, target_before: targetDocs.length,
      write: plan.toWrite.length, delete: plan.toDelete.length, unchanged: plan.unchanged }));
    plan.toWrite.forEach((d) => ops.push({ collection: name, id: d.id, data: d.data }));
    plan.toDelete.forEach((id) => ops.push({ collection: name, id, delete: true }));
  }

  // The backup is written before any change, so the old production data can be restored.
  fs.writeFileSync(backupPath, JSON.stringify({ taken_at: new Date().toISOString(), project: TARGET_PROJECT, collections: backup }));
  console.log(JSON.stringify({ backup: backupPath, backed_up_docs: Object.values(backup).reduce((n, a) => n + a.length, 0) }));

  if (!apply) {
    console.log('dry run: nothing written. Re-run with --apply to replace.');
    return;
  }
  await commitInBatches(target, ops);
  console.log(JSON.stringify({ applied_ops: ops.length }));
}

main().catch((err) => {
  console.error('replace failed:', err && err.message);
  process.exit(1);
});
