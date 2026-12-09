# Dictionary expansion (KH-7)

Broad shared-DB fill from bundled `CATS_RAW` into **existing** live categories (Entendre + Staircase).

- Artifact: `dictionary-expand-proposal.json` (capped broad dry-run).
- Script: `backend/functions/scripts/expand-dictionary.js`
- Naming cleanup recommendations live in the project store doc `docs/kh-7-dictionary-expansion.md` — **confirm before any retag or `--apply`.**
- Writes staging only (`swift-implement-516522-s8`). Prefer copy prod → staging first; sync after each add.

```bash
cd backend/functions
# Recommended first batch (~272). Uncapped is ~5k — ask before apply.
node scripts/expand-dictionary.js --mode all --cap 20 --min-quality 3 --out ../../seed/dictionary-expand-proposal.json
```
