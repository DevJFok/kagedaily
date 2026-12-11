# Gallery — staging play-test

Daily guess-from-images game at `/gallery/` (old `/portrait/` bookmarks redirect). Day boundary: **America/New_York**. Homepage tile only (not site nav). Unfinished games bubble up on Home like Entendre / Staircase.

## Concept (KH-22)

- Overarching **theme** (first pack: **President**)
- **3 rounds × 6** associated items/locations = 3 subjects
- Within a round: **niche → popular** association (judgment A)
- Across rounds: **most popular subject → most niche subject**
- **One set of six on screen at a time** — solve the person or give up, then the next set
- After **all 6 cards** in a set are open: **at most 3 more person guesses**, then the round is force-closed and the next set begins (or end if last)
- Guess the **current round’s person** anytime in that round; guess the **theme** anytime (theme wrongs do **not** burn the post-reveal person budget)
- **No medium / type guessing**
- End popup: pack **fun fact** about the theme + three subjects (score secondary)
- Scoring: **fewer total guesses** (including wrongs; theme counts when tried) → higher score; give-up spends a guess penalty and misses that person

## Play loop

1. Gallery shows **only the current round’s six** cards (3×2). Round starts with one clear clue; wrong person guesses reveal the next clue in the set.
2. Correct person → remaining cards in the set clear, then the next set of six begins.
3. Once all six are open, wrong person guesses count against a **3-guess post-reveal** budget. Exhausting it force-closes the round (treated as moved-on / given-up for scoring ceiling, **without** the early-bailout +6 guess penalty — those three guesses already counted). **Give up this person** still closes earlier with the +6 penalty.
4. Theme can be guessed on any turn. Finish when all three rounds are closed (solved or given up) **and** the theme is solved.
5. Perfect guess count is **4** (3 people + theme) → 1800 points; each extra guess −100 (floor 100). Each given-up / force-closed person also applies −500 solve ceiling; early give-up adds a 6-guess penalty.

## Current daily: President (`presidents-v1`)

Subject order (popular → niche): **Donald Trump → Barack Obama → Theodore Roosevelt**.

| Subject | Within-round order (niche → popular) |
|---|---|
| Trump | golf → Trump Tower → White House → Mar-a-Lago → border wall → MAGA hat |
| Obama | UChicago Law → Harvard Law → basketball → Chicago → Nobel Peace Prize → campaign merch |
| Theodore Roosevelt | Panama Canal → NPS → Rough Riders → Bull Moose → pince-nez → teddy bear |

Third subject pick: **Theodore Roosevelt** — more niche than Trump/Obama for contemporary players, but with a clean exclusive association ladder (canal → conservation logo → Rough Riders → Bull Moose pin → glasses → teddy bear). Lincoln would collapse the “easiest first” ladder; a thinner modern niche (e.g. Carter) has weaker item shorthand.

Shared cards (`golf`, `white-house`) use **person-neutral** visuals. Golf is a generic fairway (not Trump National).

## Shared image library

Offline seed (like the word list): `seed/gallery-image-catalog.json` → GCS `swift-implement-516522-s8-gallery/gallery/images/{variance}.jpg` + Firestore `gallery_images/{variance}`. Trigger: `seed/run-gallery-images.txt`. Play loads `GET /api/gallery-images` and remaps card `src` by `variance`; local hosting paths remain fallback.

## Content pack workflow

1. Images under `gallery/images/<pack>/` with `SOURCES.md`.
2. Order cards niche → popular (judgment A); order subjects popular → niche.
3. Edit `gallery/puzzles.json` `packs[]`: theme + exactly 3 subjects × 6 `{ src, label, variance }` images. Add pack `funFact` (and optional per-subject `funFact`) for the end popup.
4. Keep `seed/gallery-image-catalog.json` in sync (metadata + `storagePath`); re-seed when binaries change.
5. Pin days in `schedule` to the pack id (NY calendar).
6. Keep `FALLBACK` in `puzzles.js` aligned.
7. `node scripts/build-staging-site.js`, PR into `staging-platform`. Clear `portrait_*` localStorage if an old round sticks (keys kept under the legacy `portrait_*` names so progress is not wiped by the rename).

**Staging only — do not merge to production unless asked.**
