# Portrait — staging play-test

Daily guess-from-images game at `/portrait/`. Day boundary: **America/New_York**. Homepage tile only (not site nav). Unfinished games bubble up on Home like Entendre / Staircase.

## Concept (KH-22)

**Subject** = a character / figure. Each of six gallery cards is an **item or location associated with that subject**, ordered **least → most associated** (judgment call preferred for v1). Wrong guesses reveal the next card. After a correct name, guess each revealed card’s **type** (item/place category) for +10 each.

## Play loop

1. Six-up gallery: cell 1 clear, 2–6 blurred. Wrong guesses reveal the next cell.
2. Guess the **character name** with plain text (no autocomplete).
3. After a correct name, guess the **type of each revealed card** (+10 each).

## Content pack workflow (swap / re-run)

1. **Images** — put six files under `portrait/images/` (or a subfolder). Prefer royalty-free / Commons with licenses in `SOURCES.md`.
2. **Ladder** — order **least → most associated** with the subject (judgment A preferred). Cell 1 weakest exclusive link; cell 6 strongest cultural shorthand.
3. **Distinct types** — each card should have a clearly different item/place category so the post-solve type bonus is fair (e.g. casino ≠ handgun ≠ sports car).
4. **Puzzle row** — edit `portrait/puzzles.json`:
   - `id`, `name`, `aliases[]`
   - `reveal` blurb for the results card
   - `images`: six objects in reveal order:
     ```json
     { "src": "images/….jpg", "medium": "Sports car", "mediumAnswers": ["sports car", "car"] }
     ```
     (`medium` = display type label; field name kept for code compatibility.)
5. **Pin a day** — in `schedule`, set `"YYYY-MM-DD": "subject-id"` (NY calendar). Unscheduled days hash-pick from `subjects`.
6. **Offline fallback** — keep embedded `FALLBACK` in `portrait/puzzles.js` aligned if you care about offline play.
7. **Rebuild / ship** — from repo root: `node scripts/build-staging-site.js`, then PR into `staging-platform`. Clear `portrait_*` localStorage if an old round sticks.

### Current daily: James Bond (judgment A)

Subject id `james-bond-a`. Order: monte-carlo → sis → goldeneye → walther-ppk → martini → db5.

Catalog: `portrait/bond-item-ladders.json`. Licenses: `portrait/images/bond-items/SOURCES.md`. Comparison write-up: project store `docs/portrait-bond-item-association.md`.

Optional comparisons (same photos): `/portrait/?pack=b` (Trends), `?pack=c` (Commons views). **Staging only — do not merge to production unless asked.**

### Playtest: Donald Trump (judgment A + B/C)

Subject ids `donald-trump-a|b|c`. Judgment A: atlantic-city → white-house → mar-a-lago → trump-tower → trump-force-one → maga-hat.

Catalog: `portrait/trump-item-ladders.json`. Licenses: `portrait/images/trump-items/SOURCES.md`. Comparison write-up: project store `docs/portrait-trump-item-association.md`.

Play: `/portrait/?pack=trump-a` (also `trump-b`, `trump-c`). Does **not** replace the Bond A daily unless scheduled.

### Legacy: Monkey King depiction pack

Still in `subjects` as `monkey-king` (depiction / medium ladder). Useful for Unlimited variety; not the staged daily.

## Scoring

Correct on 1…6 images revealed → 600…100 points. Each correct type guess → +10 (only for cards that were revealed). Share text includes `types k/n`.
