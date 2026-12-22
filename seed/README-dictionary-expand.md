# Dictionary expansion (KH-7)

## Staging trigger `run-expand-dictionary.txt`

| Value | Behavior |
|---|---|
| `idle` | No-op |
| `run 1` | Copy prod→staging (wipes staging-only words), naming cleanup, phase1 expand |
| `run 2 nocopy` | **No prod copy.** Naming/jaimie ensure + phase2 new-category import |
| `run 3 nocopy` | **No prod copy.** Phase1 then phase2 (quality-filter follow-ups on both maps) |

## Production trigger `run-expand-production.txt`

Lives on the **`production`** branch (prod WIF only trusts `refs/heads/production`).

| Value | Behavior |
|---|---|
| `idle` | No-op |
| `run 1` (or any non-idle) | Replay cleanup + phase1 + phase2 on **production** Firestore (`kagedaily`) using prod WIF. Does **not** touch staging. |

Requires `--i-understand-production` in scripts / workflow. Default game flow remains staging → prod; this prod expand is the ad-hoc catch-up path.

## DICT_STR high-confidence trigger `run-dict-str-high.txt`

| Value | Behavior |
|---|---|
| `idle` | No-op |
| `run 1` (or any non-idle) | Apply high-confidence DICT_STR placements into **existing** categories via corpora/ISO lists (`apply-dict-str-high.js`). On `staging-platform` → staging Firestore; on `production` → prod Firestore (WIF). |

Low-confidence leftovers stay in the proposal doc for review after KH-8.

## DICT_STR low-confidence trigger `run-dict-str-low.txt`

| Value | Behavior |
|---|---|
| `idle` | No-op |
| `run 1` (or any non-idle) | Apply the curated low-confidence ambiguous batch (`seed/dict-str-low-batch.json`, 97 words) via `apply-dict-str-low.js`. Idempotent create/retag with proposal cats + objective autoTags. On `staging-platform` → staging Firestore; on `production` → prod Firestore (WIF, ad hoc). |

Does **not** bulk-import the ~56k unmapped DICT_STR-only leftovers.

## Objective categories trigger `run-migrate-objective-categories.txt`

| Value | Behavior |
|---|---|
| `idle` | No-op |
| `run 1` (or any non-idle) | Backfill deterministic objective tags (`N letters` / `11 or more letters`, `starts with x`, `starts with letter`, `word length`) on every approved word via `apply-objective-categories.js`. Prefer filling gaps; no subjective renames. Staging by default; prod only on `production` with WIF. |

## IP names trigger `run-ip-names.txt`

| Value | Behavior |
|---|---|
| `idle` | No-op |
| `run 1` (or any non-idle) | Create six entertainment child categories + curated IP name words from `seed/ip-names-batch.json` (`apply-ip-names.js`). On `staging-platform` → staging Firestore; on `production` → prod Firestore (WIF, ad hoc only). |

Skips tokens already approved/banned. Does not bulk low-confidence DICT_STR leftovers.

## Word content trigger `run-word-content.txt` (KH-41 / KH-56)

| Value | Behavior |
|---|---|
| `idle` | No-op |
| `run 1` / `run kh-56-N` (any non-idle) | Apply the active `seed/dict-expand-batch-*.json` via `apply-word-content.js` (KH-56 WordNet/corpora → existing category expand). Idempotent create/retag with playable cats + objective autoTags. On `staging-platform` → staging Firestore; on `production` → prod Firestore (WIF, ad hoc only). Historical KH-41 batch remains at `seed/word-content-batch.json`. |

Does **not** invent parts-of-speech categories or new category docs.

## Staging words snapshot (KH-57)

Staging games load a hashed gzip snapshot named by `/dict/words.meta.json`, not the Cloud Function. `/api/words` still serves the uncompressed Hosting JSON as a fallback. After a staging expand, copy, or admin word change, refresh the snapshot:

| Value | Behavior |
|---|---|
| `idle` | No-op (`seed/run-publish-words-snapshot.txt`) |
| `run 1` (or any non-idle) | Dump staging Firestore words + bans and redeploy Hosting |
| Actions → Publish staging words snapshot | Same, by hand |

Staging expand/copy/seed workflows republish automatically. Production `/api/words` is unchanged until a later cutover.

### Regenerating a dictionary expand batch

```bash
npm install wordnet-db@3.1.14 --no-save
# Strict / clear-judgment
node backend/functions/scripts/generate-dict-expand-batch.js \
  --mode strict \
  --wordnet-dir node_modules/wordnet-db/dict \
  --common /path/to/google-10000-english-no-swears.txt \
  --out seed/dict-expand-batch-1.json \
  --limit 5000

# Low-confidence broaden (~50k)
node backend/functions/scripts/generate-dict-expand-batch.js \
  --mode broad \
  --wordnet-dir node_modules/wordnet-db/dict \
  --out seed/dict-expand-batch-broad.json \
  --limit 50000
```

Source lemmas: in-repo `DICT_STR` (Princeton WordNet). Categories: existing live ids only. Broad mode uses looser WordNet lex defaults (fine-tune later).
