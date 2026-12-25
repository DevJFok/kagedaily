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

## MadeHere (current)
| Collection | Holds |
|---|---|
| `kagedaily_madehere_products/{id}` | name, fact, emoji, locations[], image, image_credit, image_page, practiceOnly |
| `kagedaily_madehere_archive/{date}` | admin schedule: `product_ids[5]` |
| `kagedaily_madehere_days/{date}` | the five products as served, chosen once: `products[]`, `scheduled`, `created_at` |
| `kagedaily_madehere_snapshot/catalog` | whole catalog as served, rebuilt on admin edits or a seed change |
| `kagedaily_madehere_photos/{id}`, `kagedaily_madehere_photo_index/all` | our own photo copies and credits |

## OrderUp and Stock (current)
| Collection | Holds |
|---|---|
| `kagedaily_orderup_topics/{id}` | title, value_label, as_of, source_url, status, seq, items[21] |
| `kagedaily_orderup_picks/{date}` | admin's topics for a date |
| `kagedaily_orderup_schedule/{date}` | the day's topics and block order, fixed on first play |
| `kagedaily_orderup_runs/{date_uid}` | one player's progress |
| `kagedaily_stock_schedule/{date}`, `kagedaily_stock_runs/{date_uid}` | archived stock game |

## Breach (current, staging only)

A game bot "cracks" codes by guessing the most predictable first. No AI model is involved. The functions `breach` and
`adminBreach` exist only in the staging project; production gets no page, tile, leaderboard tab or route.

| Path | Holds |
|---|---|
| `kagedaily_breach_v2_sets/{id}` | theme, 12 words, hack theme, 12 hack words, seed weights (words, numbers, 10 symbols), status, seq |
| `kagedaily_breach_v2_picks/{date}` | admin's day for a date (`set_id`) |
| `kagedaily_breach_v2_schedule/{date}` | the day's content, saved on first play and never recomputed |
| `kagedaily_breach_v2_counts/{date_round}` | `players`, `order[n]`, `picks[type][chip]`, `codes[a_b_c]` for players who locked that round |
| `kagedaily_breach_v2_runs/{date_uid}` | locked rounds (`code`, `rank`, `total`, `points`); one run per player per day |

- A code is the chips in the order tapped, as tokens: word 0+, number 100+, symbol 200+. Any order is allowed.
- Rounds: word+symbol (240 codes), word+number+symbol (7,200), word+number+2 symbols (144,000), hack word+symbol (240).
- Chip share = (seed weight + player picks) / total for that chip type. Order share works the same way; its seeds are
  fixed in code (word first and symbol last count as more predictable).
- Code weight = 200 x order share x product of chip shares + players who locked that exact code.
- Codes rank by weight, most predictable first; tied codes share the middle rank of their group.
- Defence points = 100 x (rank - 1) / (codes - 1), rounded. Hack points = 100 minus that. 400 a day.
- A score uses the counts from before that player's lock and never changes.
- The browser gets no weights or counts; guesses and ranks are sent only for a round the player has locked.
  The next day's report shows yesterday's top 5 codes per round.
- Admin picks without one fall back to the approved days in turn.
- Known limits: a new anonymous identity gets a new run (as in OrderUp); every lock writes one counts document per
  round, which suits staging traffic but would need sharding for heavy use.

## Overall leaderboard score (current on staging)

Each game is worth 0-100: the score over the larger of the game's `par` (in `games.js`) and the day's best, capped at
100. Overall is the sum. Par: Staircase 100, Word Chain 900, MadeHere 175, OrderUp 100, Breach 300. The homepage's
"All" chart uses par only, because it works from the player's own scores.

## Other daily schedules (current)
`kagedaily_staircase_archive`, `kagedaily_word_chain_archive`, `kagedaily_gallery_archive`, `kagedaily_which_first_archive`, each `/{date}`.


## Shared game list, media records and items (built on staging)

- Game registry: `backend/functions/lib/games.js`. `scripts/build-games.js` writes `assets/games.js` for the pages; a test keeps them in step.
- Media records: `backend/functions/data/media.json` (written by `scripts/fetch-photos.py` through the "Fetch product photos" workflow) and mirrored to `kagedaily_media/{id}`. MadeHere copies are in `madehere/photos/`. A record stands in for the photo address in its `for` field. `media/photo-requests.json` replaces or removes a photo.
- `kagedaily_items/{game}_{id}`: copies of MadeHere products and OrderUp topics (`lib/items.js`). Games still read the old collections.

## Proposed: one schedule, game registry and item format (schedule format not built)

Written 2026-12-25. Waiting for Jarrett's OK. Free tiers only.

### Target

**Game registry** (a code file, `backend/functions/lib/games.js`, copied to `assets/games.json` at build; no database reads):
`id, name, short_name, path, logo, colour, status (live|archived), on_leaderboard, max_score, stats_bucket, next_game, item_type, items_per_day`
It replaces the separate game lists in the homepage, leaderboard page, leaderboardService, statsService and build scripts.

**One schedule** `kagedaily_days/{game}_{date}`:
`game, date, status (planned|locked), source (admin|auto), item_ids[], params{}, snapshot[], created_at, locked_at, updated_by`
- `planned` = admin choice, editable. `locked` = first player opened it; `snapshot` holds the items as served and is never recomputed.
- `params` covers games without items (Word Chain letter, Entendre category pair).
- One read per page load, cached. No-repeat is checked against earlier days' `item_ids`.

**One item format** `kagedaily_items/{game}_{id}`:
`game, id, title, status (draft|approved|retired), data{} (game fields), media_ids[], updated_at, updated_by, approved_at, approved_by`
Only approved items can be scheduled. Words stay in `kagedaily_words` (too many to move, and no gain).

**Media record** `kagedaily_media/{id}`:
`kind, path (our own copy), width, height, bytes, source (wikimedia|official), source_url, author, licence, licence_url, terms_url, attribution, restrictions (trademark|design), ad_use_ok, date_checked, checked_by`
An item with a photo cannot be approved unless the record is complete and `ad_use_ok` is true.

### Photos
- Real photos only: Wikimedia Commons, or an official source whose terms allow use in an ad-supported game. No drawings or imitations.
- Host our own copies, resized to about 80 KB WebP, in Firebase Hosting. Free: 10 GB stored, 360 MB a day transferred. Five photos a play is about 400 KB, so roughly 900 MadeHere plays a day before the limit (less with other page traffic).
- Admin uploads keep today's method (stored in Firestore, served by a function) until moved.
- Known failures today: the iPhone 17 picture is a user drawing; Grand Seiko's uploader needs checking; add a "not affiliated" line.

### Migration (staging first; one game at a time; each step needs tests)
1. Registry in code. No data change.
2. Media records and own photo copies for MadeHere, then Gallery. Replace photos that fail the rule.
3. Copy OrderUp topics and MadeHere products into `kagedaily_items`. Old collections stay; admin writes both.
4. New schedule: write `kagedaily_days`, read new then old. Copy future planned days only; past days stay where they are. Order: OrderUp, MadeHere, Word Chain, Staircase, then archived games.
5. Point the admin page at the new shape.
6. After two clean weeks, stop writing the old collections. Delete them only with your OK.

### Risks
| Risk | Guard |
|---|---|
| Today's puzzle changes during a switch | Locked days are copied as-is; switch only a day that has not been opened, or copy its snapshot first |
| Saved scores or curves stop matching | Scores, stats and leaderboards are not migrated or renamed |
| Admin edits lost between old and new | Write both until step 6 |
| Free quota | Copying is a few hundred writes (limit 20,000 a day); words untouched |
| Photo transfer limit | Watch Hosting usage; long cache times |

### Rollback
Each game has a switch back to the old collections, which are not changed or deleted during the move. Before each step a script saves the affected collections to JSON files. Code rollback is a revert and redeploy.

### Decisions for you
1. OK to build steps 1 and 2 first?
2. Keep Gallery and Which First (archived) on the old shape?
