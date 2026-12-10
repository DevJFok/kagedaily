# Portrait — staging play-test

Daily guess-from-images game at `/portrait/`. Day boundary: **America/New_York**. Homepage tile only (not site nav). Unfinished games bubble up on Home like Entendre / Staircase.

## Concept (KH-22)

- Overarching **theme** (first pack: **President**)
- **3 rounds × 6** associated items/locations = 3 subjects
- Within a round: **niche → popular** association (judgment A)
- Across rounds: **most popular subject → most niche subject**
- One continuous run of **18** clues
- Guess the **current round’s person** anytime in that round; guess the **theme** anytime
- **No medium / type guessing**
- Scoring: **fewer total guesses** (including wrongs; theme counts when tried) → higher score

## Play loop

1. Eighteen-cell gallery (3 rows × 6). Round 1 starts with one clear clue; wrong person guesses reveal the next clue in the current round.
2. Correct person → that round’s remaining cards clear, then the next round begins.
3. Theme can be guessed on any turn. Finish when all three people **and** the theme are solved.
4. Perfect guess count is **4** (3 people + theme) → 1800 points; each extra guess −100 (floor 100).

## Current daily: President (`presidents-v1`)

Subject order (popular → niche): **Donald Trump → Barack Obama → Theodore Roosevelt**.

| Subject | Within-round order (niche → popular) |
|---|---|
| Trump | golf → Trump Tower → White House → Mar-a-Lago → border wall → MAGA hat |
| Obama | UChicago Law → Harvard Law → basketball → Chicago → Nobel Peace Prize → campaign merch |
| Theodore Roosevelt | Panama Canal → NPS → Rough Riders → Bull Moose → pince-nez → teddy bear |

Third subject pick: **Theodore Roosevelt** — more niche than Trump/Obama for contemporary players, but with a clean exclusive association ladder (canal → conservation logo → Rough Riders → Bull Moose pin → glasses → teddy bear). Lincoln would collapse the “easiest first” ladder; a thinner modern niche (e.g. Carter) has weaker item shorthand.

## Content pack workflow

1. Images under `portrait/images/<pack>/` with `SOURCES.md`.
2. Order cards niche → popular (judgment A); order subjects popular → niche.
3. Edit `portrait/puzzles.json` `packs[]`: theme + exactly 3 subjects × 6 `{ src, label }` images.
4. Pin days in `schedule` to the pack id (NY calendar).
5. Keep `FALLBACK` in `puzzles.js` aligned.
6. `node scripts/build-staging-site.js`, PR into `staging-platform`. Clear `portrait_*` localStorage if an old round sticks.

**Staging only — do not merge to production unless asked.**
