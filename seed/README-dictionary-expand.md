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

## IP names trigger `run-ip-names.txt`

| Value | Behavior |
|---|---|
| `idle` | No-op |
| `run 1` (or any non-idle) | Create six entertainment child categories + curated IP name words from `seed/ip-names-batch.json` (`apply-ip-names.js`). On `staging-platform` → staging Firestore; on `production` → prod Firestore (WIF, ad hoc only). |

Skips tokens already approved/banned. Does not bulk low-confidence DICT_STR leftovers.
