# Firestore schema (kagedaily-staging)

Database: `(default)`, location nam5. Written only by the backend (Admin SDK). Browsers read only what they need.

## Collections

### `kagedaily_words`
One document per approved word. Document ID: the word, lowercased.
| Field | Type | Notes |
|---|---|---|
| `word` | string | Lowercase, letters only |
| `type` | string | dictionary, brand, name, etc. |
| `categories` | array<string> | Shared across games. Lowercase. Includes tags like `starts with a`, `word length`, `6 letters` |
| `plural` | string or null | |
| `singular` | string or null | |
| `approved_at` | timestamp | |
| `source_request_id` | string or null | Links back to the review submission |

### `kagedaily_categories`
One document per category name. Document ID: the category name.
| Field | Type | Notes |
|---|---|---|
| `name` | string | |
| `level` | number | 1 = parent, 2 = child, 3 = grandchild |
| `parent` | string or null | Parent category name |
| `word_count` | number | Maintained by the approval function |
| `status` | string | e.g. `done` |

### `scores/{game_id}/{uid}/{date}`
Namespaced by game so other games can share the platform. Document ID for a signed-in daily score: the date (`YYYY-MM-DD`). One document per account per date.

For guest and room rounds, use `scores/{game_id}/rounds/{request_id}` instead, since they have no account and can repeat.

| Field | Type | Notes |
|---|---|---|
| `game_id` | string | `entendre` for the first game |
| `uid` | string | Google account ID; absent for guest rounds |
| `date` | string | `YYYY-MM-DD` |
| `category_a` | string | |
| `category_b` | string | |
| `score` | number | 0 to 100000 |
| `mode` | string | `daily`, `archive`, `endless`, or `room` |
| `room` | string | 5 digits; `00001` for daily |
| `request_id` | string | Unique per finished round; a repeat is never written twice |
| `created_at` | timestamp | |

### `stats/{game_id}/daily/{date}_{category_a}_{category_b}`
Counters for the results curve, so reads don't scan every score. Maintained by the backend on each write.
| Field | Type | Notes |
|---|---|---|
| `n` | number | Count of scores |
| `sum` | number | For the mean |
| `sum_sq` | number | For the standard deviation |
| `scores_bucket` | map<string, number> | Histogram by 100-point bucket, for "share below me" |

### `leaderboards/{date}/players/{uid}`
Homepage cross-game daily board. Written when a verified Firebase uid (Google or anonymous) saves a `daily` score. On each write the backend also reads the player's other-game score for that date (if any) so the row stays in sync.
| Field | Type | Notes |
|---|---|---|
| `uid` | string | Firebase Auth uid |
| `name` | string | Chosen or random handle (3–16 chars) |
| `entendre` | number or null | That day's Entendre daily score |
| `staircase` | number or null | That day's Staircase daily score |
| `total` | number | Raw sum (display helper; Overall ranking uses equal-weight normalization) |
| `updated_at` | timestamp | |

### `profiles/{uid}`
Leaderboard display handle for a Firebase Auth uid (Google or anonymous).
| Field | Type | Notes |
|---|---|---|
| `handle` | string | Public handle |
| `updated_at` | timestamp | |

### `admins/{uid}`
Admin allow-list, mirrored into the custom claim `admin: true`. Admin page checks the claim, and the backend enforces it.

### `gallery_images/{variance}`
Shared Gallery picture library (seeded offline like the word list). Document ID is the cue slug (`golf`, `white-house`, …). Binaries live in GCS bucket `swift-implement-516522-s8-gallery` at `gallery/images/{variance}.jpg` (Firebase Storage API is not enabled on staging yet; seed creates this bucket).
| Field | Type | Notes |
|---|---|---|
| `variance` | string | Same as document ID |
| `theme` | string | e.g. `President` |
| `id` | map | Subject keys → `{}` or `{ nicheLevel: 1–6 }` |
| `tags` | array<string> | Search / pack hints |
| `kind` | string | `location` or `item` |
| `label` | string | Player-facing label |
| `license` | string | Short license |
| `sourceUrl` | string | Commons file page |
| `credit` | string | Photographer / uploader |
| `set` | string | Pack id, e.g. `presidents-v1` |
| `localPath` | string | Repo hosting fallback path |
| `storagePath` | string | Object path in the gallery bucket |
| `storageBucket` | string | e.g. `swift-implement-516522-s8-gallery` |
| `storageUrl` | string | Public HTTPS object URL |
| `date` | string | ISO calendar date `YYYY-MM-DD` used for chronological ordering (Which First and future games). When only a year/month is known, store the first day of that precision (`YYYY-01-01` or `YYYY-MM-01`) and set `datePrecision`. |
| `datePrecision` | string | `day` \| `month` \| `year` \| `circa` — how precise `date` is for display; ordering always uses `date`. |
| `notes` | string | Optional |
| `updated_at` | timestamp | Seed time |

Play reads via `GET /api/gallery-images` (not direct client Firestore). Multi-subject cards must use person-neutral visuals. Every library image must have `date` + `datePrecision`.

## Rules
- Clients: read only `kagedaily_words`, `kagedaily_categories`, and their own `scores/...` documents. No client writes.
- The backend is the only writer, using the Admin SDK with a service account stored in Secret Manager.
- Deny everything else by default.
- Storage: public read on `gallery/images/**`; no client writes.

## Mapping from Sheets (Phase 4)
- `word_list` rows -> `kagedaily_words` (one document per word, categories merged).
- `categories_list` rows -> `kagedaily_categories`.
- `Historical_Scores` rows -> `scores/entendre/...`. Rows with the same `request_id` are written once.
- `Archive` rows -> a `daily` document in `kagedaily_archive/{date}` with `category_a` and `category_b`.
