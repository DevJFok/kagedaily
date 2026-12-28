// Apply KH-41 curated word-content expand (things in space / streets / athletes / mayor).
// Default: staging. Production requires --project kagedaily --i-understand-production.
const fs = require('fs');
const path = require('path');
const {
  STAGING_PROJECT,
  PROD_PROJECT,
  assertProjectAllowed,
  writesForWords,
  writesForCategoryDocs,
} = require('../lib/dictionaryExpand');
const { proposeWordContentExpand } = require('../lib/wordContentExpand');
const { proposeRemovals } = require('../lib/wordContentRemove');
const { buildWordPayload } = require('../lib/wordPayload');
const { fieldCategories } = require('../lib/categories');

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return fallback;
  return process.argv[i + 1];
}

function hasFlag(name) {
  return process.argv.includes(name);
}

function fieldString(fields, key) {
  const f = fields && fields[key];
  if (!f) return '';
  if (f.stringValue != null) return f.stringValue;
  return '';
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

// Reads only the words named in the batch. The whole list is past the paging limit and the free daily reads.
async function getWords(token, project, words, allowProd) {
  assertProjectAllowed(project, { allowProd });
  const db = `projects/${project}/databases/(default)/documents`;
  const found = [];
  for (let i = 0; i < words.length; i += 300) {
    const res = await fetch(`https://firestore.googleapis.com/v1/${db}:batchGet`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ documents: words.slice(i, i + 300).map((w) => `${db}/kagedaily_words/${w}`) }),
    });
    if (!res.ok) throw new Error(`batchGet words failed: ${res.status} ${await res.text()}`);
    for (const row of await res.json()) {
      if (row.found) found.push({ id: row.found.name.split('/').pop(), fields: row.found.fields || {} });
    }
  }
  return found;
}

async function loadPayloadFromFirestore(token, projectId, allowProd, names) {
  const [wordDocs, banDocs] = await Promise.all([
    getWords(token, projectId, names, allowProd),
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
  const token = process.env.SEED_TOKEN;
  if (!token) throw new Error('SEED_TOKEN is not set');
  const projectId = argValue('--project', STAGING_PROJECT);
  const allowProd = hasFlag('--i-understand-production');
  if (projectId === PROD_PROJECT && !allowProd) {
    throw new Error('production writes require --i-understand-production');
  }
  assertProjectAllowed(projectId, { allowProd: projectId === PROD_PROJECT && allowProd });
  const apply = hasFlag('--apply');
  const forceLarge = hasFlag('--force-large');
  const outPath = argValue('--out', '');
  const batchPath = path.resolve(
    argValue('--batch', path.join(__dirname, '../../../seed/word-content-batch.json'))
  );
  const batch = JSON.parse(fs.readFileSync(batchPath, 'utf8'));

  const names = [...new Set(batch.words.concat(batch.remove || []).map((w) => String(w.word || '').trim().toLowerCase()).filter((w) => /^[a-z]+$/.test(w)))];
  const payload = await loadPayloadFromFirestore(token, projectId, projectId === PROD_PROJECT && allowProd, names);
  const proposal = proposeWordContentExpand({ batch, payload });
  proposal.additions.push(...proposeRemovals(batch.remove, payload));
  proposal.counts.removals = proposal.additions.filter((a) => a.removed).length;

  const report = {
    mode: 'word_content',
    project: projectId,
    batch: batchPath,
    counts: proposal.counts,
    sample: proposal.additions.slice(0, 40).map((a) => ({
      word: a.word,
      action: a.action,
      categories: a.playableCats,
      why: a.why,
    })),
    note: apply ? `APPLY requested for ${projectId}` : 'dry-run',
  };
  console.log(JSON.stringify(report, null, 2));
  if (outPath) {
    fs.writeFileSync(
      path.resolve(outPath),
      JSON.stringify({
        ...report,
        additions: proposal.additions,
        categoryDocs: proposal.categoryDocs,
      }, null, 2)
    );
    console.error(`Wrote proposal to ${path.resolve(outPath)}`);
  }

  if (!apply) return;
  if (proposal.additions.length > 300 && !forceLarge) {
    throw new Error(`refusing to apply ${proposal.additions.length} items without --force-large`);
  }

  const now = new Date();
  const opts = { allowProd: projectId === PROD_PROJECT && allowProd };
  const catWrites = writesForCategoryDocs(proposal.categoryDocs, projectId, now, opts);
  const wordWrites = writesForWords(proposal.additions, projectId, now, opts);
  const writes = [...catWrites, ...wordWrites];
  const n = await commitWrites(token, projectId, writes, opts.allowProd);
  console.log(JSON.stringify({
    applied: true,
    project: projectId,
    writes: n,
    category_docs: catWrites.length,
    create: proposal.counts.create,
    retag: proposal.counts.retag,
    by_category: proposal.counts.by_category,
  }));
}

main().catch((err) => {
  console.error(err.stack || err);
  process.exit(1);
});
