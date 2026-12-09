// Propose dictionary expansions into existing categories (KH-7 / HANDOFF task 17).
// Dry-run by default: prints a summary and optionally writes a JSON proposal file.
// Apply writes only to staging project swift-implement-516522-s8, and only with --apply
// plus SEED_TOKEN. Production is never written.
//
// Preferred (broad shared-DB fill, quality-filtered + capped — ask before uncapped):
//   node scripts/expand-dictionary.js --mode all --cap 20 --min-quality 3 --out ../../seed/dictionary-expand-proposal.json
// Uncapped quality-filtered (thousands — do not --apply without owner OK):
//   node scripts/expand-dictionary.js --mode all --out /tmp/all.json
// Thin length top-up only:
//   node scripts/expand-dictionary.js --mode thin --target 8
const fs = require('fs');
const path = require('path');
const {
  STAGING_PROJECT,
  parseCatsRaw,
  proposeExpansion,
  assertStagingOnly,
  writesForStaging,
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

async function loadPayload(wordsUrl) {
  const res = await fetch(wordsUrl);
  if (!res.ok) throw new Error(`words fetch failed: ${res.status}`);
  return res.json();
}

async function commitWrites(token, projectId, writes) {
  assertStagingOnly(projectId);
  const db = `projects/${projectId}/databases/(default)/documents`;
  for (let i = 0; i < writes.length; i += 500) {
    const chunk = writes.slice(i, i + 500);
    for (const w of chunk) {
      if (!w.update || !w.update.name.startsWith(`projects/${STAGING_PROJECT}/`)) {
        throw new Error('refusing write outside staging');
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
  const wordsUrl = argValue('--words-url', 'https://staging.kagedaily.com/api/words');
  const catsPath = path.resolve(argValue('--cats-from', path.join(__dirname, '../../../entendre/words.js')));
  const outPath = argValue('--out', '');
  const apply = hasFlag('--apply');
  const includeLowQuality = hasFlag('--include-low-quality');

  const catsRaw = parseCatsRaw(fs.readFileSync(catsPath, 'utf8'));
  const payload = await loadPayload(wordsUrl);
  const proposal = proposeExpansion({
    catsRaw,
    payload,
    mode,
    targetPerLen,
    includeLowQuality,
    minQuality,
    capPerCategory,
  });

  if (mode === 'all' && !capPerCategory && proposal.counts.total > 300) {
    console.error(
      `WARNING: uncapped broad proposal is ${proposal.counts.total} items (>300). `
      + 'Ask the owner before --apply. Prefer --cap 20 --min-quality 3 for a first batch.'
    );
  }

  const report = {
    generated_at: new Date().toISOString(),
    words_url: wordsUrl,
    cats_from: catsPath,
    project_if_applied: STAGING_PROJECT,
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
    targetPerLen: report.targetPerLen,
    minQuality: report.minQuality,
    capPerCategory: report.capPerCategory,
    counts: report.counts,
    per_category: report.summary.map((s) => ({
      target: s.target,
      source: s.source,
      already: s.already,
      candidates: s.candidates,
      proposed: s.proposed,
    })),
    sample: report.sample,
    note: apply
      ? 'APPLY requested'
      : 'Dry-run only. Pass --apply with SEED_TOKEN after owner confirmation to write staging.',
  }, null, 2));

  if (outPath) {
    fs.writeFileSync(path.resolve(outPath), JSON.stringify(report, null, 2));
    console.error(`Wrote proposal to ${path.resolve(outPath)}`);
  }

  if (!apply) return;

  if (mode === 'all' && !capPerCategory && proposal.counts.total > 300) {
    throw new Error('refusing uncapped --apply over 300 items; pass --cap or get owner confirmation and use --force-large');
  }
  if (proposal.counts.total > 300 && !hasFlag('--force-large')) {
    throw new Error(`refusing --apply of ${proposal.counts.total} items without --force-large`);
  }

  const token = process.env.SEED_TOKEN;
  if (!token) throw new Error('SEED_TOKEN is not set');
  assertStagingOnly(STAGING_PROJECT);
  if (!proposal.items.length) {
    console.error('Nothing to write.');
    return;
  }
  const writes = writesForStaging(proposal.items, STAGING_PROJECT, new Date());
  const n = await commitWrites(token, STAGING_PROJECT, writes);
  console.error(JSON.stringify({ applied: true, project: STAGING_PROJECT, writes: n }));
}

module.exports = { loadPayload, commitWrites };

if (require.main === module) {
  main().catch((e) => {
    console.error(e && e.message ? e.message : e);
    process.exit(1);
  });
}
