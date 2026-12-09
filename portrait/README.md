# Portrait — staging play-test

Daily guess-from-images game at `/portrait/`. Day boundary: **America/New_York**. Homepage tile only (not site nav). Unfinished games bubble up on Home like Entendre / Staircase.

## Play loop

1. Six-up gallery: cell 1 clear, 2–6 blurred. Wrong guesses reveal the next cell.
2. Guess the **subject name** with plain text (no autocomplete).
3. After a correct name (end of the name round), guess the **medium of each revealed card** (+10 each). No separate “what novel / theme” bonus.

## Content pack workflow (swap / re-run)

Same idea as iterating Staircase content: edit data + assets, rebuild staging, play again. No admin UI yet.

1. **Images** — put exactly six files under `portrait/images/` (clear names). Prefer royalty-free / Commons with licenses in `portrait/images/SOURCES.md`.
2. **Ladder** — order images **niche → popular** (judgment call OK). Cell 1 should be the hardest/most obscure depiction; cell 6 the most recognizable.
3. **Distinct media** — each of the six should be a clearly different medium so the post-solve medium bonus is fair (e.g. woodblock ≠ mural ≠ sculpture ≠ film poster).
4. **Puzzle row** — edit `portrait/puzzles.json`:
   - `id`, `name`, `aliases[]` (Chinese + English spellings you want to accept)
   - `reveal` blurb for the results card
   - `images`: six objects in reveal order:
     ```json
     { "src": "images/….jpg", "medium": "Sculpture", "mediumAnswers": ["sculpture", "statue"] }
     ```
5. **Pin a day (optional)** — in `schedule`, set `"YYYY-MM-DD": "subject-id"` (NY calendar). Unscheduled days hash-pick from `subjects`.
6. **Offline fallback** — keep the embedded `FALLBACK` in `portrait/puzzles.js` aligned if you care about offline/broken-fetch play.
7. **Rebuild / ship** — from repo root: `node scripts/build-staging-site.js`, then PR into `staging-platform`. Clear Portrait localStorage keys (`portrait_*`) if an old in-progress round sticks around.

### Re-run the Monkey King pack

Current dummy subject is **Monkey King / 孫悟空** (`id: monkey-king`).

- To **re-order** the popularity ladder: reorder the six image objects in `puzzles.json` (and rename files if you like).
- To **swap pictures / media**: replace `portrait/images/monkey-king-*.jpg`, update each object’s `medium` + `mediumAnswers`, refresh `SOURCES.md`.
- To **force today**: set `schedule["YYYY-MM-DD"]` to `"monkey-king"` for the NY date you are testing.
- To **try a new subject pack**: add another object under `subjects` (or replace this one), drop its six images in `images/`, pin or hash-pick as above.

### Bond item/location association experiment (KH-22, staging only)

Concept pivot: subject = character; each card is an **item or location** associated with that subject (not depictions in different media). Same six Commons photos of James Bond associations, ordered **least → most associated** three ways:

| Pack | Subject id | Method | Play |
|---|---|---|---|
| A | `james-bond-a` | Judgment call of association strength | `/portrait/?pack=a` |
| B | `james-bond-b` | Google Trends Bond-tethered interest (US, 5y) | `/portrait/?pack=b` |
| C | `james-bond-c` | Commons file pageviews (365d) | `/portrait/?pack=c` |

Catalog: `portrait/bond-item-ladders.json`. Licenses: `portrait/images/bond-items/SOURCES.md`. Comparison write-up: project store `docs/portrait-bond-item-association.md`. **Do not merge to production unless asked.**

## Scoring

Correct on 1…6 images revealed → 600…100 points. Each correct medium guess → +10 (only for cards that were revealed). Share text includes `media k/n`.
