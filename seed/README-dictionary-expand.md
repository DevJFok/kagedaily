# Dictionary expansion (KH-7)

Dry-run proposal for filling thin Staircase length buckets from bundled `CATS_RAW`.

- Artifact: `dictionary-expand-proposal.json` (regenerate with the script below).
- Script: `backend/functions/scripts/expand-dictionary.js`
- **Do not `--apply` until the owner confirms.** Writes staging only (`swift-implement-516522-s8`).

```bash
cd backend/functions
node scripts/expand-dictionary.js --mode thin --target 8 --out ../../seed/dictionary-expand-proposal.json
```

See `docs/kh-7-dictionary-expansion.md` in the project store for inventory and approval choices.
