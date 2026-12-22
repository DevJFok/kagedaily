// Dump staging Firestore words + bans to a static JSON snapshot for Hosting.
// Also writes words.meta.json and words.<hash>.json.gz next to --out.
// Staging by default. Production requires --project kagedaily --i-understand-production.
//   SEED_TOKEN=... node scripts/export-words-snapshot.js --out ../../staging-site/dict/words.json
const {
  DEFAULT_MIN_WORDS,
  STAGING_PROJECT,
  PROD_PROJECT,
  assertSnapshot,
  loadPayloadFromFirestore,
  writePublishedSnapshot,
} = require('../lib/wordSnapshot');

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return fallback;
  return process.argv[i + 1];
}

function hasFlag(name) {
  return process.argv.includes(name);
}

async function main() {
  const projectId = argValue('--project', STAGING_PROJECT);
  const allowProd = hasFlag('--i-understand-production');
  if (projectId === PROD_PROJECT && !allowProd) {
    throw new Error('production export requires --i-understand-production');
  }
  if (projectId !== STAGING_PROJECT && projectId !== PROD_PROJECT) {
    throw new Error('refusing unknown project ' + projectId);
  }
  const publicWords = hasFlag('--public-words');
  const token = process.env.SEED_TOKEN || '';
  const outPath = argValue('--out', '');
  if (!outPath) throw new Error('--out is required');
  const minWords = Number(argValue('--min-words', String(DEFAULT_MIN_WORDS)));
  if (!Number.isFinite(minWords) || minWords < 1) throw new Error('--min-words must be a positive number');

  const payload = await loadPayloadFromFirestore({
    token,
    projectId,
    allowProd: projectId === PROD_PROJECT && allowProd,
    publicWords,
  });
  const counts = assertSnapshot(payload, { minWords });
  const written = writePublishedSnapshot(outPath, payload);
  console.log(JSON.stringify({
    ok: true,
    project: projectId,
    words: counts.words,
    bans: counts.bans,
    path: written.path,
    bytes: written.bytes,
    gzipBytes: written.gzipBytes || 0,
    hash: written.hash || '',
    gzipPath: written.gzipPath || '',
    pointerPath: written.pointerPath || '',
    publicWords: Boolean(publicWords && !token),
  }));
}

main().catch((err) => {
  console.error(err.stack || err);
  process.exit(1);
});
