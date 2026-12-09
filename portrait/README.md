# Portrait — staging play-test

Daily guess-from-images game at `/portrait/`. Day boundary: **America/New_York**. Homepage tile only (not site nav). Unfinished games bubble up on Home like Entendre / Staircase.

## Content pack workflow (swap / re-run)

Same idea as iterating Staircase content: edit data + assets, rebuild staging, play again. No admin UI yet.

1. **Images** — put exactly six files under `portrait/images/` (any clear names). Prefer royalty-free / Commons with licenses noted in `portrait/images/SOURCES.md`.
2. **Puzzle row** — edit `portrait/puzzles.json`:
   - `id`, `name`, `aliases[]` (include Chinese and English spellings you want to accept)
   - optional `bonus.prompt` + `bonus.answers[]`
   - `reveal` blurb for the results card
   - `images`: six relative paths, **reveal order** (cell 1 → cell 6). Earlier cells should be harder; wrong guesses reveal the next cell.
3. **Pin a day (optional)** — in `schedule`, set `"YYYY-MM-DD": "subject-id"` (NY calendar). Unscheduled days hash-pick from `subjects`.
4. **Offline fallback** — keep the embedded `FALLBACK` object in `portrait/puzzles.js` aligned if you care about offline/broken-fetch play.
5. **Rebuild / ship** — from repo root: `node scripts/build-staging-site.js`, then deploy via the staging branch PR. Clear the browser’s Portrait localStorage keys (`portrait_*`) if an old in-progress round sticks around.

### Re-run the Monkey King pack

Current dummy subject is **Monkey King / 孫悟空** (`id: monkey-king`).

- To **re-order** reveals: rename/reorder the six paths in `puzzles.json` `images` (and optionally rename files).
- To **swap pictures**: replace `portrait/images/monkey-king-*.jpg`, update `SOURCES.md`, leave the JSON paths the same.
- To **force today**: set `schedule["YYYY-MM-DD"]` to `"monkey-king"` for the NY date you are testing.
- To **try a new subject pack**: add another object under `subjects` (or replace this one), drop its six images in `images/`, pin or hash-pick as above.

## Scoring (unchanged)

Correct on 1…6 images revealed → 600…100 points. Bonus question +50. Share grid marks how many cells were open at solve.
