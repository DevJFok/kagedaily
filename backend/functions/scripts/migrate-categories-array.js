// Rewrite kagedaily_words.categories from legacy comma strings to string arrays.
// Membership is preserved (safe split → sorted unique). Already-array docs are skipped.
//
// Usage:
//   SEED_TOKEN=... node scripts/migrate-categories-array.js
//   SEED_TOKEN=... node scripts/migrate-categories-array.js --apply
//   SEED_TOKEN=... node scripts/migrate-categories-array.js --project kagedaily --i-understand-production --apply
const {
  STAGING_PROJECT,
  PROD_PROJECT,
  assertProjectAllowed,
  encodeValue,
} = require('../lib/categoryCleanup');
const { normalizeCategories } = require('../lib/categories');

function hasFlag(name) {
  return process.argv.includes(name);
}

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return fallback;
  return process.argv[i + 1];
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

async function listCollection(token, project, collection, allowProd) {
  assertProjectAllowed(project, { allowProd });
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

async function commit(token, projectId, writes, allowProd) {
  assertProjectAllowed(projectId, { allowProd });
  const db = `projects/${projectId}/databases/(default)/documents`;
  for (let i = 0; i < writes.length; i += 500) {
    const chunk = writes.slice(i, i + 500);
    for (const w of chunk) {
      const name = w.update ? w.update.name : w.delete;
      if (!String(name).startsWith(`projects/${projectId}/`)) {
        throw new Error(`refusing write outside ${projectId}`);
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

function planMigrations(wordDocs) {
  const changes = [];
  let alreadyArray = 0;
  let empty = 0;
  for (const d of wordDocs) {
    const f = d.fields && d.fields.categories;
    if (!f) {
      empty++;
      continue;
    }
    if (f.arrayValue) {
      alreadyArray++;
      continue;
    }
    if (f.stringValue == null) continue;
    const previous = String(f.stringValue);
    const categories = normalizeCategories(previous);
    changes.push({
      word: d.id,
      previous,
      categories,
    });
  }
  return { changes, alreadyArray, empty };
}

function writesForMigrations(changes, projectId, { allowProd = false } = {}) {
  assertProjectAllowed(projectId, { allowProd });
  const db = `projects/${projectId}/databases/(default)/documents`;
  return changes.map((c) => ({
    update: {
      name: `${db}/kagedaily_words/${c.word}`,
      fields: {
        categories: encodeValue(c.categories),
      },
    },
    updateMask: { fieldPaths: ['categories'] },
  }));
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
  const opts = { allowProd: projectId === PROD_PROJECT && allowProd };

  const wordDocs = await listCollection(token, projectId, 'kagedaily_words', opts.allowProd);
  const { changes, alreadyArray, empty } = planMigrations(wordDocs);

  const plan = {
    project: projectId,
    apply: false,
    scanned: wordDocs.length,
    to_migrate: changes.length,
    already_array: alreadyArray,
    missing_categories: empty,
    sample: changes.slice(0, 12).map((c) => ({
      word: c.word,
      previous: c.previous,
      categories: c.categories,
    })),
  };
  console.log(JSON.stringify(plan, null, 2));

  if (!apply) {
    console.error(`Dry-run only. Pass --apply to write ${projectId}.`);
    return;
  }

  const writes = writesForMigrations(changes, projectId, opts);
  const n = await commit(token, projectId, writes, opts.allowProd);
  console.error(JSON.stringify({
    applied: true,
    project: projectId,
    writes: n,
    migrated: changes.length,
    already_array: alreadyArray,
  }));
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e && e.message ? e.message : e);
    process.exit(1);
  });
}

module.exports = { planMigrations, writesForMigrations };
