// Apply KH-7 naming cleanups on staging only.
// - plant → plants on words; delete orphan category doc `plant`
// - first name → name on words; remap Entendre archive days; delete orphan `first name`
// Does NOT touch street names / nyc street names hierarchy.
//
// Usage:
//   SEED_TOKEN=... node scripts/cleanup-categories.js           # dry-run
//   SEED_TOKEN=... node scripts/cleanup-categories.js --apply
const {
  STAGING_PROJECT,
  ORPHAN_CATEGORY_DOCS,
  planWordRetags,
  planArchiveRemaps,
  writesForWordRetags,
  writesForArchiveRemaps,
  deletesForOrphanCategories,
  assertStagingOnly,
} = require('../lib/categoryCleanup');

function hasFlag(name) {
  return process.argv.includes(name);
}

function fieldString(fields, key) {
  const f = fields && fields[key];
  if (!f) return '';
  if (f.stringValue != null) return f.stringValue;
  return '';
}

async function call(token, url, opts) {
  const res = await fetch(url, {
    ...opts,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts && opts.headers) },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${(opts && opts.method) || 'GET'} ${url.split('?')[0]} failed: ${res.status} ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : {};
}

async function listCollection(token, project, collection) {
  assertStagingOnly(project);
  const docs = [];
  let pageToken = '';
  const base = `projects/${project}/databases/(default)/documents/${collection}`;
  for (let page = 0; page < 200; page++) {
    const url = `https://firestore.googleapis.com/v1/${base}?pageSize=300`
      + (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const body = await call(token, url);
    for (const d of body.documents || []) {
      const id = d.name.split('/').pop();
      docs.push({ id, name: d.name, fields: d.fields || {} });
    }
    pageToken = body.nextPageToken || '';
    if (!pageToken) return docs;
  }
  throw new Error('refusing partial read of ' + collection);
}

async function commit(token, writes) {
  assertStagingOnly(STAGING_PROJECT);
  const db = `projects/${STAGING_PROJECT}/databases/(default)/documents`;
  for (let i = 0; i < writes.length; i += 500) {
    const chunk = writes.slice(i, i + 500);
    for (const w of chunk) {
      const name = w.update ? w.update.name : w.delete;
      if (!String(name).startsWith(`projects/${STAGING_PROJECT}/`)) {
        throw new Error('refusing write outside staging');
      }
    }
    const body = await call(token, `https://firestore.googleapis.com/v1/${db}:batchWrite`, {
      method: 'POST',
      body: JSON.stringify({ writes: chunk }),
    });
    const failed = (body.status || []).filter((s) => s && s.code && s.code !== 0);
    if (failed.length) throw new Error(`write rejected: ${JSON.stringify(failed[0])}`);
  }
  return writes.length;
}

async function main() {
  const token = process.env.SEED_TOKEN;
  if (!token) throw new Error('SEED_TOKEN is not set');
  assertStagingOnly(STAGING_PROJECT);
  const apply = hasFlag('--apply');

  const [wordDocs, archiveDocs, catDocs] = await Promise.all([
    listCollection(token, STAGING_PROJECT, 'kagedaily_words'),
    listCollection(token, STAGING_PROJECT, 'kagedaily_archive'),
    listCollection(token, STAGING_PROJECT, 'kagedaily_categories'),
  ]);

  const words = wordDocs.map((d) => ({
    id: d.id,
    categories: fieldString(d.fields, 'categories'),
  }));
  const archive = archiveDocs.map((d) => ({
    date: fieldString(d.fields, 'date') || d.id,
    category_a: fieldString(d.fields, 'category_a'),
    category_b: fieldString(d.fields, 'category_b'),
  }));

  const wordChanges = planWordRetags(words);
  const archiveChanges = planArchiveRemaps(archive);
  const existingOrphans = ORPHAN_CATEGORY_DOCS.filter((name) => catDocs.some((d) => d.id === name));

  const plan = {
    project: STAGING_PROJECT,
    apply: false,
    word_retags: wordChanges.length,
    archive_remaps: archiveChanges.length,
    orphan_category_deletes: existingOrphans,
    sample_word_retags: wordChanges.slice(0, 20),
    sample_archive_remaps: archiveChanges,
  };
  console.log(JSON.stringify(plan, null, 2));

  if (!apply) {
    console.error('Dry-run only. Pass --apply to write staging.');
    return;
  }

  const writes = [
    ...writesForWordRetags(wordChanges),
    ...writesForArchiveRemaps(archiveChanges),
    ...deletesForOrphanCategories(existingOrphans),
  ];
  const n = await commit(token, writes);
  console.error(JSON.stringify({
    applied: true,
    project: STAGING_PROJECT,
    writes: n,
    word_retags: wordChanges.length,
    archive_remaps: archiveChanges.length,
    orphan_category_deletes: existingOrphans,
  }));
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e && e.message ? e.message : e);
    process.exit(1);
  });
}

module.exports = { fieldString, listCollection, commit };
