# KageDaily / Entendre: handoff notes

Written 2026-12-04 (Pacific time). This covers what has been built so far and what is left to do. It is written so another AI assistant (or you) can pick up the work without the earlier conversation.

---

## 0. How to work on this project (read first)

These are the owner's standing rules. Follow them every time.

1. **Give exact paths from the repo root**, for example `backend/functions/index.js`, never just "index.js". Several files share a name:
   - `index.html` (homepage, repo root), `entendre/index.html` (game page), `staging-admin/index.html` (admin page), `backend/functions/index.js` (server code).
   - `entendre/app.js` is the game. Edit the files in `entendre/`. **Never** edit `staging-site/` or `prod-site/`: the deploy builds those from `entendre/`.
2. **Always name the branch.** Day-to-day work happens on `staging-platform`.
   - **Production push must exclude Entendre.** Staging moved Entendre off the current homepage onto `/archive` (play stays at `/archive/entendre/`, and `/entendre/` remains a working alias). Production still serves Entendre as a current game at https://kagedaily.com/entendre/. A later `staging-platform` → `production` merge must not ship the staging homepage Entendre removal, the `/archive` listing, or the staging share-link rewrite. Leave production Entendre where it is unless the owner explicitly asks to archive it on production.
3. **Give the whole file to replace.** Never "add this under line X". The owner edits on github.com: open the file, click the pencil icon, Ctrl+A, Delete, paste, Commit changes.
4. **Give exact click paths**, such as "Actions → Deploy staging → newest run → Re-run jobs → Re-run failed jobs".
5. **Ask before anything irreversible**: merging into `main`, deleting projects, re-running the production data copy, banning words in bulk.
6. **Never paste or commit secrets** (passwords, service account keys, tokens). The deploys use keyless Workload Identity Federation; no keys are needed.
7. After pasting a file, check the breadcrumb at the top of GitHub's editor shows the right folder. On 2026-12-04, backend code was pasted into `staging-admin/index.html` by mistake.

---

## 1. What the game is

Entendre is a daily word game at https://kagedaily.com/entendre/. Each day has two categories (A and B). Players have 2 minutes to type words.

| Word fits | Effect |
|---|---|
| Category A only | +10 points |
| Category B only | +1 to the multiplier |
| Both (an "entendre") | +10 points, +1 to the multiplier, and the total doubles |

The final score is points × multiplier × 2 for each entendre. **The multiplier starts at x0** (`entendre/scoring.js`), so a round with only A words scores 0. The written spec said x1. On 2026-12-04 the owner decided to keep x0. Do not change `entendre/scoring.js` or its tests for this.

Other modes:
- **Endless:** no timer; always the same "best overlap" pair of categories. It has its own results curve, covering every endless round ever played on that pair.
- **Archive:** replays past daily puzzles.
- **Private room:** the player and up to 4 friends share a timed round. Uses Realtime Database and anonymous sign-in.

Players can sign in with Google. Daily scores are saved per account and shown on the homepage.

---

## 2. Environments

| | Staging | Production |
|---|---|---|
| Website | https://staging.kagedaily.com | https://kagedaily.com (www redirects) |
| Firebase project | `swift-implement-516522-s8` | `kagedaily` (project number 836133460686) |
| Git branch that deploys it | `staging-platform` | `production` |
| GitHub Actions workflow | Deploy staging | Deploy production |
| Firebase config used by build | `firebase.json` (serves `staging-site/`) | `firebase.prod.json` (serves `prod-site/`) |
| Build script | `scripts/build-staging-site.js` | `scripts/build-prod-site.js` |
| App Check | Enforced (requests without a token get 401) | Enforced since 2026-12-08. Monitor logs before that were valid. |
| reCAPTCHA Enterprise site key | `6LfRAj8uAAAAAJ_1-ziGFjwrvZtHdf8Li4xU1Jmb` | `6LdHcD8uAAAAAI-Whh0QAm87Dk_IX3C_IgPprSef` |
| Admin page | https://staging.kagedaily.com/admin/ | https://kagedaily.com/admin/ (red PRODUCTION banner) |
| Admin account | owner's account (granted with the "Grant staging admin" workflow) | `kagedaily.admin@gmail.com` |

- **Staging and production are fully separate.** They have different databases and nothing syncs between them.
- The plan is a one-way copy from production to staging, run on demand, and it is not built yet.
- Staging must **never** write to production. Both build scripts fail if they find the other environment's identifiers.

**Old setup (rollback only, retire after ~2026-12-24):**
- branch `main`, served by GitHub Pages;
- Firebase project `entendre-cbf01`;
- an Apps Script web app plus Google Sheets.

**Do not merge into `main` before the 20-day rollback window ends.**

### DNS (Cloudflare, all records "DNS only", grey cloud)
- `kagedaily.com`: A `199.36.158.100`, plus TXT `hosting-site=kagedaily`.
- `www`: CNAME `kagedaily.web.app`.
- `staging`: CNAME `swift-implement-516522-s8.web.app`.
- **Rollback to GitHub Pages:** set A records `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`, and set `www` CNAME to `devjfok.github.io`.

### Firebase Authentication → Settings → Authorized domains
- Production must list `kagedaily.com` and `www.kagedaily.com`. This was added 2026-12-04; without it, Google sign-in fails with `auth/unauthorized-domain`.
- Staging must list `staging.kagedaily.com`.

---

## 3. How a change gets to the live site (release flow)

1. **Commit on `staging-platform`.** Each commit triggers **Deploy staging**.
   - Only the **newest** run matters; runs for half-finished commits can fail and that's fine.
   - Never re-run an old run: it deploys old code.
2. **Test on https://staging.kagedaily.com.** Use Ctrl+Shift+R to skip the browser cache.
3. **Open a pull request into `production`:** GitHub → Pull requests → New pull request, base `production`, compare `staging-platform`, then Create, Merge, Confirm. **Do not merge the Entendre archive move.** Staging homepage, `/archive`, and `/archive/entendre/` are staging-only until the owner says otherwise. A future production push must exclude Entendre (leave production Entendre on the homepage and at `/entendre/`).
4. **Merging triggers Deploy production.** Then test https://kagedaily.com.

**If a deploy fails with "Quota exceeded for total allowable CPU per project per region"**, nothing is wrong with the code:
- Use **Re-run jobs → Re-run failed jobs**.
- On 2026-12-04 the per-function `maxInstances` limits were lowered to fix this, so it should be rare now.

### Workflows (`.github/workflows/`)
| File | Name in Actions | Trigger | Notes |
|---|---|---|---|
| `deploy-staging.yml` | Deploy staging | push to `staging-platform` | Tests, builds, deploys functions, hosting, Firestore rules and RTDB rules with `--force` |
| `deploy-prod.yml` | Deploy production | push to `production` | Same, using `firebase.prod.json` |
| `seed-staging-data.yml` | Seed staging data | push to `staging-platform` that changes `seed/run-seed.txt` | Copies the staging Google Sheets into staging Firestore. Mostly obsolete now that data lives in Firebase. |
| `copy-prod-data.yml` | Copy production data | push to `production` that changes `seed/run-copy-prod.txt` | One-time cutover copy (last run "copy 4"). **Do not run again**: it would overwrite production words with the old sheet. |
| `copy-to-staging.yml` | Copy production to staging | push to `staging-platform` that changes `seed/run-copy-to-staging.txt` to something other than `idle`, or Actions → Run workflow | Reads production Firestore and writes staging. See task 11. |
| `grant-staging-admin.yml` | Grant staging admin | manual | Gives an account the `admin` claim on staging |
| `expand-dict-str-low.yml` | Expand DICT_STR low-confidence | push changing `seed/run-dict-str-low.txt` away from `idle`, or Actions → Run workflow | KH-17 curated 97-word ambiguous batch (`seed/dict-str-low-batch.json`). Staging by default; prod ad hoc on `production`. |
| `migrate-objective-categories.yml` | Migrate objective categories | push changing `seed/run-migrate-objective-categories.txt` away from `idle`, or Actions → Run workflow | KH-33 backfill length / starts-with tags on all approved words. Staging by default; prod ad hoc. |

Repository variables: `GCP_WIF_PROVIDER`, `GCP_DEPLOY_SA`, `GCP_PROD_WIF_PROVIDER`, `GCP_PROD_DEPLOY_SA`. These are keyless and hold no secrets.

---

## 4. Code map

### Front end (static, served by Firebase Hosting)
- `index.html` (homepage / Home): source still lists Entendre so a production build keeps the current production homepage. The staging build (`scripts/build-staging-site.js`) removes Entendre from the current homepage tiles and adds Archive links. Shared hamburger site chrome lives in `assets/site-chrome.css` / `assets/site-chrome.js`.
- `archive/index.html` (staging `/archive`): lists archived games and opens Entendre at `/archive/entendre/`. The staging build copies the finished Entendre files to `staging-site/archive/entendre/` and points that page's CSS and JS at `/archive/entendre/...`. Hosting rewrites cannot map `/archive/entendre/**` onto `/entendre/**`, and a `/archive/entendre` → `/archive/entendre/` redirect loops because Hosting treats those two paths as the same rule. `/api/archive` is unchanged and still serves daily schedules. `/entendre/` still plays the game.
- `leaderboard.html`: cross-game daily board (Overall / Entendre / Staircase + sticky you-row). Not embedded on the homepage body.
- `staircase/index.html`: Staircase daily. One category (separate from Entendre's daily pair), rungs only for lengths that exist in that category's Entendre word list (gaps omitted). One-minute timer; Wordle-like flip on accept; Finish uses popularity-weighted score (most common words at a length score more). Staging allows Play again (no one-play lock). Long rungs stay one line; layout follows `visualViewport` when the keyboard is open. Posts `game_id: staircase` with `category_b: staircase`.
- `entendre/index.html`: the game page.
  - **Start popup buttons:** Play today, Play endless, Play archive, Private room, How to play.
  - **Results popup buttons:** Share, Play endless, Private room, Play archive.
- `entendre/app.js`: game flow, timer, results card and bell curve (`drawCurve`).
  - `scheduledFor(date)` picks the day's categories from the archive. It falls back to `entendre/puzzles.js` `dailyPuzzle` (only pairs from `playablePairs`).
  - `startEndless` handles endless; `showEndlessCurve` draws its curve.
- `entendre/scoring.js`: the scoring rules.
- `entendre/remote.js`: loads words (`/api/words`) and the schedule (`/api/archive`).
- `entendre/review-queue.js`:
  - sends rejected words for review (`/api/submit-words`);
  - posts scores (`postScore` → `/api/score`);
  - reads curve stats (`scoreStats` → `/api/stats`, with `mode=endless` for endless).
  - The build script rewrites its `CONFIG` line for staging and production.
- `entendre/account.js`: Google sign-in and account scores. With `scoresInDatabase: false`, it reads them through `/api/my-scores`.
- `entendre/rooms.js` and `entendre/rooms-logic.js`: private rooms (Realtime Database).
- `entendre/firebase-config.js`: replaced at build time with each environment's config (from `infra/firebase-web-*.json`).
- `staging-extras/appcheck.js`: App Check. It wraps `fetch` and must load **before** `review-queue.js`. The build scripts insert it.
- `staging-admin/index.html`: the admin page for **both** sites. The production build relabels it (title and banner). Its sections are:
  - **Pending word reviews:** Approve or Reject.
  - **Daily puzzles:** the next 45 days, with category dropdowns showing word counts, a "Both" count that turns red under 3, Save and Clear buttons, and past days.

### Back end (`backend/functions/`, Cloud Functions v2, Node 22, us-central1)
Hosting rewrites `/api/*` to these functions; the rewrites are in `firebase.json` and `firebase.prod.json`.

| Path | Function | What it does |
|---|---|---|
| `/api/words` | staging: static `/dict/words.json`; production: `words` | Approved words and bans. Staging games read `/dict/words.meta.json` then the hashed gzip file; `/api/words` remains the full JSON fallback. Production still uses the Cloud Function (1 hour cache). |
| `/api/gallery-images` | `galleryImages` | Gallery shared image library metadata + Storage URLs, cached 5 minutes |
| `/api/archive` | `archive` | Daily schedule, cached for 5 minutes. Not the same URL as the staging `/archive` page. |
| `/api/score` | `score` | Saves a score. One daily score per account per day. Updates the daily curve stats or the endless curve stats. |
| `/api/my-scores` | `myScores` | A signed-in player's last 60 daily scores |
| `/api/leaderboard` | `leaderboard` | Homepage board: `?view=overall\|entendre\|staircase` for the NY game day (Overall = equal-weight normalized) |
| `/api/profile` | `profile` | GET/POST leaderboard handle for the current Firebase user (Google or anonymous) |
| `/api/submit-words` | `submitWord` | Rejected words go into the review queue. Cap: 200 per device per game day. |
| `/api/stats` | `stats` | Curve numbers; `mode=endless` returns the endless curve |
| `/api/staircase-word` | `staircaseWord` | Increment Staircase word popularity for date+category (once per device) |
| `/api/staircase-popularity` | `staircasePopularity` | Read Staircase word counts for finish scoring |
| `/api/admin/reviews` | `adminReviews` | Pending reviews (admin only) |
| `/api/admin/decide` | `adminDecide` | Approve or reject a review (admin only) |
| `/api/admin/archive` | `adminArchive` | Read the schedule (admin only) |
| `/api/admin/archive-set` | `adminArchiveSet` | Set or clear one day (admin only). The server checks that both categories have words. |
| (Firestore trigger) | `onReviewDecided` | Applies an approve or reject decision |

**Rules built into `backend/functions/index.js`:**
- **Game day** is New York time (`gameDate`). The puzzle and the word cap reset at midnight Eastern.
- **Rate limits** are per hashed IP per minute: score 60, submitWord 30, myScores 60.
- **App Check:** `APP_CHECK_ENFORCE = true` in `backend/functions/index.js`. A request without a valid token gets 401 on score, myScores, and submitWord.
- **`maxInstances` limits:** score, myScores and submitWord 10; stats 5; words, archive and onReviewDecided 3; admin functions 2. Keep these low because of the CPU quota.

Helper modules live in `backend/functions/lib/`, and their tests in `backend/functions/test/`. Run them with `npm test` in `backend/functions`; there were 55 tests, all passing, on 2026-12-04. Game tests are `entendre/*.test.js`; run each with `node --test`.

### Data (Firestore, separate in each project)
- `kagedaily_words`: about 8,100 approved words. The `categories` field is a comma-separated list.
- `kagedaily_categories` and `kagedaily_banned`.
- `kagedaily_archive/{YYYY-MM-DD}`: the daily schedule, with `category_a` and `category_b`. **This is now the source of truth, edited on the admin page.** The hourly sync from the Archive sheet was removed on 2026-12-04.
- `kagedaily_reviews`: pending, approved and rejected word reviews.
- `scores/entendre/{uid}/{date}`: account daily scores. `scores/entendre/rounds/*` holds the other rounds, and `scores/entendre/requests/*` is the de-duplication ledger.
- `stats/entendre/daily/{date}_{a}_{b}`: daily curve totals.
- `stats/entendre/endless/{a}_{b}`: endless curve totals. These started 2026-12-04, so earlier endless rounds aren't counted.
- `rate_limits` (with a TTL) and `intake_caps`.

Realtime Database holds private rooms only.

The Google Sheets (word list and archive) are now **historical copies only**. Production data lives in Firebase.

### Review rules
- **Rejecting a word that isn't in the word list bans it.** Rejecting a word that is already in the list does not ban it.
- Check the category name before approving. Example: the sheet uses `plants`, not `plant`.
- Hidden tags (`starts with x`, `N letters`) are never used as daily categories.

---

## 5. Done on 2026-12-04
- **Cutover:** production moved to Firebase project `kagedaily`; DNS switched; certificates issued. Data copied: 8,097 words, 76 categories, 20 bans, 2 accounts, and score history.
- **Live checks on kagedaily.com passed:** secure connection, www redirect, Google sign-in with past scores, and a daily round saving and showing on phone and desktop.
- **Daily schedule moved to Firebase**, with the Daily puzzles section on both admin pages.
- **Play endless** added to the start popup.
- **Endless bell curve** added.
- **Function limits lowered** to stop deploy quota failures.
- **Production admin page** works: sign in at https://kagedaily.com/admin/ with `kagedaily.admin@gmail.com`.
- **GitHub flagged 3 "Google API Key" secret alerts.** These are Firebase web config keys, which are public by design. Restricting the production key to websites seemed to break sign-in, but the real cause was the missing authorized domain. The key is unrestricted now, which is fine.

---

## 6. Remaining tasks

### A. Confirm the last release (do first)
1. **Deploy production:** Actions → Deploy production. The newest run (PR #31, "Convert index.html to staging review page…") should be green. If it failed on CPU quota, use Re-run failed jobs.
2. **Game page: done.** Play endless is on the start popup; the endless results path was confirmed.
3. **Admin page:** https://kagedaily.com/admin/ should show the PRODUCTION banner, the reviews, and Daily puzzles, with today = animal + color.

### B. Finish the live checks on kagedaily.com
4. **Word submission:** in endless, type `zorbling`. It should appear under Pending word reviews on the production admin page. Reject it.
5. **Private room:** create a room and join it from a phone.
6. **Ads: done and live.** `entendre/ads.js` uses `ca-pub-5667804921944524` and unit `2647402410` for both start and results. https://kagedaily.com/ads.txt lists that publisher only. Blank ads for a day or two on a new domain is normal.

### C. Production admin housekeeping
7. **Pending reviews:** work through the ~22. Fix categories such as `plant` → `plants`, and only reject junk.
8. **Daily puzzles:** fill the next few weeks. Avoid pairs with a red "Both" count (under 3).
9. **Scoring decision: done.** Keep x0. Do not change `entendre/scoring.js`, `entendre/scoring.test.js`, `entendre/game.test.js`, `entendre/share.test.js`, or `entendre/curve.test.js` for this. Changing to x1 would change everyone's scores from then on.

### D. To build
10. **One-way copy from production to staging: built.** `backend/functions/scripts/copy-to-staging.js` and `.github/workflows/copy-to-staging.yml`. It copies `kagedaily_words`, `kagedaily_categories`, `kagedaily_banned`, `kagedaily_archive`, and the documents under `stats/entendre/` from project `kagedaily` into `swift-implement-516522-s8`. It does not copy accounts, account scores, or reviews. Production is never written to. The copy has not been run yet.
11. **How to run the copy.**
    - One time, before the first run: Google Cloud Shell, signed in as the owner, paste:
      `gcloud projects add-iam-policy-binding kagedaily --member="serviceAccount:github-deployer@swift-implement-516522-s8.iam.gserviceaccount.com" --role="roles/datastore.viewer" --condition=None`
      That role can read production Firestore and cannot write to it. The same command is in `scripts/setup-staging-gcp.sh`.
    - Then either edit `seed/run-copy-to-staging.txt` on branch `staging-platform` (pencil, replace `idle` with `run 1`, Commit changes) or use Actions → Copy production to staging → Run workflow.
    - The newest run should be green. The next run uses `run 2`, and so on. Leaving the file as `idle` does not copy.
    - Staging copies of those collections are replaced, including removal of staging documents production does not have. Accounts and scores on staging are left as they are.

### E. Later, on a calendar
12. **App Check enforcement: done on 2026-12-08.** Logs Explorer for project `kagedaily`, query `appcheck`, showed valid tokens on score, myScores, and submitWord. `APP_CHECK_ENFORCE` is `true`. Players whose ad blocker stops reCAPTCHA can no longer submit scores.
13. **Privacy page: done and live.** `privacy.html` discloses Firebase Authentication, Firestore, Realtime Database, and App Check with reCAPTCHA Enterprise / Fraud Defense. Analytics is not loaded, so it is not listed. The About page (`about.html`) was not part of this task; it still describes Entendre and contact only.
14. **Upgrade `firebase-functions`: done and live.** Bumped from 5.1.1 to `^7.4.0` (lockfile 7.4.0) in `backend/functions/package.json`. Deploy production is green; the outdated-package warning is gone.
15. **About 2026-12-24, after the rollback window:**
    - merge `production` into `main`;
    - turn off GitHub Pages (repo Settings → Pages);
    - retire the Apps Script web app and the old Firebase project `entendre-cbf01`.
    - Ask before deleting anything.
16. **Optional:**
    - Close the 3 GitHub secret-scanning alerts as "Won't fix", with the comment "Firebase web config key, public by design".
    - Unshare the archive sheets from the cloud service accounts.
17. **Staircase dictionary expansion (later).** Validation today uses only the Entendre approved word list for the day's category. Later: allow a broader dictionary (or player submissions) so more lengths fill out.
18. **Staircase scoring stretch: live on staging (PR #37).** Accepted words increment Firestore `staircase_popularity/{date}__{category}/words/{word}` (once per device). Finish score scales by relative frequency within each length (most common → 10 pts). APIs: `/api/staircase-word`, `/api/staircase-popularity`.
19. **Homepage cross-game leaderboard: built on staging (PR pending).** Three views (Overall equal-weight, Entendre, Staircase). Google + anonymous daily scores; chosen handle for Google, random handle for anonymous. No backfill. “Your week” left Entendre-only until clarified.
20. **Staircase on staging: mockup in PR #37.** Daily-only at `/staircase/`, homepage tile, score + stats `game_id=staircase`. Separate daily category via date hash (avoids Entendre's A/B when possible). Do **not** merge to `production` until the owner says release.

### Known small issues
- Staging games load a versioned gzip word list (`staging-site/dict/words.<hash>.json.gz`) named by `/dict/words.meta.json`. The uncompressed `/dict/words.json` fallback is still published. Snapshots refresh on Deploy staging, after staging word expands/copies, or via Actions → Publish staging words snapshot. Production `/api/words` is still cached for 1 hour.
- Ad blockers can block reCAPTCHA. Once enforcement is on, those players can't submit scores.
- Deploys print a Node 20 warning on GitHub Actions; it is only informational.
