// Replaces production's word and ban collections with the staging copy, in two steps,
// because each cloud login only accepts its own branch.
//   Export (staging-platform): node scripts/replace-words.js --export words.json
//   Preview or apply (production): node scripts/replace-words.js --source words.json --backup backup.json [--apply]
// The backup of production is written before any change. Without --apply nothing is written.
const fs = require('fs');
const { Firestore, Timestamp } = require('@google-cloud/firestore');
const { planReplace } = require('../lib/replacePlan');
const { encode, decode } = require('../lib/firestoreJson');

const SOURCE_PROJECT = 'swift-implement-516522-s8';
const TARGET_PROJECT = 'kagedaily';
const COLLECTIONS = ['kagedaily_words', 'kagedaily_banned'];
const MIN_WORDS = 60000;
const BATCH = 400;

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? null : process.argv[i + 1];
}

async function readAll(db, name) {
  const snap = await db.collection(name).get();
  return snap.docs.map((d) => ({ id: d.id, data: encode(d.data()) }));
}

async function exportSource(outPath) {
  const source = new Firestore({ projectId: SOURCE_PROJECT });
  const collections = {};
  for (const name of COLLECTIONS) {
    collections[name] = await readAll(source, name);
    const fields = [...new Set(collections[name].flatMap((d) => Object.keys(d.data)))];
    console.log(JSON.stringify({ collection: name, docs: collections[name].length, fields }));
  }
  fs.writeFileSync(outPath, JSON.stringify({ project: SOURCE_PROJECT, taken_at: new Date().toISOString(), collections }));
}

const cats = (d) => [].concat(d.categories || []).join(',').split(',').map((c) => c.trim().toLowerCase()).filter(Boolean);

async function main() {
  if (arg('--export')) return exportSource(arg('--export'));
  const sourcePath = arg('--source');
  const backupPath = arg('--backup');
  const apply = process.argv.includes('--apply');
  if (!sourcePath || !backupPath) throw new Error('need --export, or --source and --backup');
  const file = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
  if (file.project !== SOURCE_PROJECT) throw new Error('source file is not a staging export');
  if (file.collections.kagedaily_words.length < MIN_WORDS) throw new Error('source has too few words');

  const target = new Firestore({ projectId: TARGET_PROJECT });
  const backup = {};
  const ops = [];
  for (const name of COLLECTIONS) {
    const sourceDocs = file.collections[name];
    const targetDocs = await readAll(target, name);
    backup[name] = targetDocs;
    const plan = planReplace(sourceDocs, targetDocs);
    const before = new Map(targetDocs.map((d) => [d.id, d.data]));
    const losing = plan.toWrite.filter((d) => before.has(d.id) && cats(before.get(d.id)).some((c) => !cats(d.data).includes(c)));
    console.log(JSON.stringify({ collection: name, source: sourceDocs.length, target_before: targetDocs.length,
      added: plan.toWrite.filter((d) => !before.has(d.id)).length, changed: plan.toWrite.filter((d) => before.has(d.id)).length,
      deleted: plan.toDelete.length, unchanged: plan.unchanged, words_losing_a_category: losing.length }));
    console.log(JSON.stringify({ collection: name, deleted_sample: plan.toDelete.slice(0, 60),
      losing_sample: losing.slice(0, 25).map((d) => ({ id: d.id, was: cats(before.get(d.id)), now: cats(d.data) })) }));
    plan.toWrite.forEach((d) => ops.push({ collection: name, id: d.id, data: d.data }));
    plan.toDelete.forEach((id) => ops.push({ collection: name, id, delete: true }));
  }

  fs.writeFileSync(backupPath, JSON.stringify({ taken_at: new Date().toISOString(), project: TARGET_PROJECT, collections: backup }));
  console.log(JSON.stringify({ backup: backupPath, backed_up_docs: Object.values(backup).reduce((n, a) => n + a.length, 0) }));
  if (!apply) {
    console.log('preview: nothing written.');
    return;
  }
  for (let i = 0; i < ops.length; i += BATCH) {
    const batch = target.batch();
    ops.slice(i, i + BATCH).forEach((op) => {
      const ref = target.collection(op.collection).doc(op.id);
      if (op.delete) batch.delete(ref);
      else batch.set(ref, decode(op.data, Timestamp));
    });
    await batch.commit();
  }
  console.log(JSON.stringify({ applied_ops: ops.length }));
}

main().catch((err) => {
  console.error('replace failed:', err && err.message);
  process.exit(1);
});
