// Propose / apply dictionary expansions (KH-7).
// Default project: staging. Production requires --project kagedaily --i-understand-production.
const fs = require('fs');
const path = require('path');
const { buildWordPayload } = require('../lib/wordPayload');
const {
  STAGING_PROJECT,
  PROD_PROJECT,
  parseCatsRaw,
  proposeExpansion,
  assertProjectAllowed,
  resolveProject,
  writesForWords,
  writesForCategoryDocs,
  phase2CategoryDocs,
  sourceMapFor,
  DEFAULT_TARGET_PER_LEN,
} = require('../lib/dictionaryExpand');

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return fallback;
  return process.argv[i + 1];
}

function hasFlag(name) {
  return process.argv.includes(name);
}

const { fieldCategories } = require('../lib/categories');

function fieldString(fields, key) {
  const f = fields && fields[key];
  if (!f) return '';
  if (f.stringValue != null) return f.stringValue;
  return '';
}

async function loadPayload(wordsUrl) {
  const res = await fetch(wordsUrl);
  if (!res.ok) throw new Error(`words fetch failed: ${res.status}`);
  return res.json();
}

async function listCollection(token, project, collection, allowProd) {
  assertProjectAllowed(project, { allowProd });
  const docs = [];
  let pageToken = '';
  const base = `projects/${project}/databases/(default)/documents/${collection}`;
  for (let page = 0; page < 200; page++) {
    const url = `https://firestore.googleapis.com/v1/${base}?pageSize=300`
      + (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`list ${collection} failed: ${res.status} ${await res.text()}`);
    const body = await res.json();
    for (const d of body.documents || []) {
      docs.push({ id: d.name.split('/').pop(), fields: d.fields || {} });
    }
    pageToken = body.nextPageToken || '';
    if (!pageToken) return docs;
  }
  throw new Error('refusing partial read of ' + collection);
}

async function loadPayloadFromFirestore(token, projectId, allowProd) {
  const [wordDocs, banDocs] = await Promise.all([
    listCollection(token, projectId, 'kagedaily_words', allowProd),
    listCollection(token, projectId, 'kagedaily_banned', allowProd),
  ]);
  const words = wordDocs.map((d) => ({
    word: fieldString(d.fields, 'word') || d.id,
    categories: fieldCategories(d.fields),
    plural: fieldString(d.fields, 'plural') || null,
    singular: fieldString(d.fields, 'singular') || null,
  }));
  const banned = banDocs.map((d) => ({ word: fieldString(d.fields, 'word') || d.id }));
  return buildWordPayload(words, banned);
}

async function commitWrites(token, projectId, writes, allowProd) {
  assertProjectAllowed(projectId, { allowProd });
  const db = `projects/${projectId}/databases/(default)/documents`;
  for (let i = 0; i < writes.length; i += 500) {
    const chunk = writes.slice(i, i + 500);
    for (const w of chunk) {
      if (!w.update || !w.update.name.startsWith(`projects/${projectId}/`)) {
        throw new Error(`refusing write outside ${projectId}`);
      }
    }
    const res = await fetch(`https://firestore.googleapis.com/v1/${db}:batchWrite`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes: chunk }),
    });
    if (!res.ok) throw new Error(`firestore write failed: ${res.status} ${await res.text()}`);
    const body = await res.json();
    const failed = (body.status || []).filter((s) => s && s.code && s.code !== 0);
    if (failed.length) throw new Error(`firestore write rejected: ${JSON.stringify(failed[0])}`);
  }
  return writes.length;
}

async function main() {
  const mode = argValue('--mode', 'all');
  if (mode !== 'thin' && mode !== 'all') throw new Error('--mode must be thin or all');
  const targetPerLen = Number(argValue('--target', String(DEFAULT_TARGET_PER_LEN)));
  if (!Number.isFinite(targetPerLen) || targetPerLen < 1) throw new Error('--target must be a positive number');
  const capPerCategory = Number(argValue('--cap', '0'));
  if (!Number.isFinite(capPerCategory) || capPerCategory < 0) throw new Error('--cap must be >= 0');
  const minQuality = Number(argValue('--min-quality', '0'));
  if (!Number.isFinite(minQuality)) throw new Error('--min-quality must be a number');
  const projectId = resolveProject(argValue('--project', STAGING_PROJECT), {
    allowProd: hasFlag('--i-understand-production'),
  });
  if (projectId === PROD_PROJECT && !hasFlag('--i-understand-production')) {
    throw new Error('production writes require --i-understand-production');
  }
  const allowProd = projectId === PROD_PROJECT && hasFlag('--i-understand-production');
  const defaultWordsUrl = projectId === PROD_PROJECT
    ? 'https://kagedaily.com/api/words'
    : 'https://staging.kagedaily.com/api/words';
  const wordsUrl = argValue('--words-url', defaultWordsUrl);
  const catsPath = path.resolve(argValue('--cats-from', path.join(__dirname, '../../../entendre/words.js')));
  const outPath = argValue('--out', '');
  const apply = hasFlag('--apply');
  const includeLowQuality = hasFlag('--include-low-quality');
  const fromFirestore = hasFlag('--from-firestore') || apply;
  const mapName = argValue('--map', 'phase1');
  const sourceMap = sourceMapFor(mapName);
  const writeCategoryDocs = mapName === 'phase2';

  const token = process.env.SEED_TOKEN || '';
  if (fromFirestore && !token) throw new Error('SEED_TOKEN is required for --from-firestore / --apply');

  const catsRaw = parseCatsRaw(fs.readFileSync(catsPath, 'utf8'));
  const payload = fromFirestore
    ? await loadPayloadFromFirestore(token, projectId, allowProd)
    : await loadPayload(wordsUrl);
  const proposal = proposeExpansion({
    catsRaw,
    payload,
    mode,
    targetPerLen,
    includeLowQuality,
    minQuality,
    capPerCategory,
    sourceMap,
  });

  if (mode === 'all' && !capPerCategory && proposal.counts.total > 300) {
    console.error(
      `WARNING: uncapped broad proposal is ${proposal.counts.total} items (>300). `
      + 'Apply requires --force-large after owner confirmation.'
    );
  }

  const report = {
    generated_at: new Date().toISOString(),
    words_source: fromFirestore ? `firestore:${projectId}` : wordsUrl,
    cats_from: catsPath,
    project_if_applied: projectId,
    apply: false,
    ...proposal,
    sample: proposal.items.slice(0, 40).map((i) => ({
      word: i.word,
      action: i.action,
      target: i.target,
      categories: i.categories.filter((c) => !/^(starts with|word length|\d+ letters|11 or more)/.test(c)),
    })),
  };

  console.log(JSON.stringify({
    mode: report.mode,
    map: mapName,
    project: projectId,
    targetPerLen: report.targetPerLen,
    minQuality: report.minQuality,
    capPerCategory: report.capPerCategory,
    words_source: report.words_source,
    counts: report.counts,
    category_docs: writeCategoryDocs ? phase2CategoryDocs().length : 0,
    per_category: report.summary.map((s) => ({
      target: s.target,
      source: s.source,
      already: s.already,
      candidates: s.candidates,
      proposed: s.proposed,
    })),
    sample: report.sample,
    note: apply
      ? `APPLY requested for ${projectId}`
      : `Dry-run only. Pass --apply to write ${projectId}.`,
  }, null, 2));

  if (outPath) {
    fs.writeFileSync(path.resolve(outPath), JSON.stringify(report, null, 2));
    console.error(`Wrote proposal to ${path.resolve(outPath)}`);
  }

  if (!apply) return;

  if (proposal.counts.total > 300 && !hasFlag('--force-large')) {
    throw new Error(`refusing --apply of ${proposal.counts.total} items without --force-large`);
  }

  const now = new Date();
  const opts = { allowProd };
  const catWrites = writeCategoryDocs
    ? writesForCategoryDocs(phase2CategoryDocs(), projectId, now, opts)
    : [];
  const wordWrites = writesForWords(proposal.items, projectId, now, opts);
  const writes = [...catWrites, ...wordWrites];
  if (!writes.length) {
    console.error('Nothing to write.');
    return;
  }
  const n = await commitWrites(token, projectId, writes, allowProd);
  console.error(JSON.stringify({
    applied: true,
    project: projectId,
    map: mapName,
    writes: n,
    category_docs: catWrites.length,
    create: proposal.counts.create,
    retag: proposal.counts.retag,
  }));
}

module.exports = { loadPayload, loadPayloadFromFirestore, commitWrites };

if (require.main === module) {
  main().catch((e) => {
    console.error(e && e.message ? e.message : e);
    process.exit(1);
  });
}
