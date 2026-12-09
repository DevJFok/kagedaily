# Dictionary expansion (KH-7)

Broad shared-DB fill from bundled `CATS_RAW` into **existing** live categories.

## Apply on staging (approved path)

GitHub Actions → **Expand staging dictionary** → Run workflow  
(or `gh workflow run "Expand staging dictionary" --ref <branch-with-workflow>`)

That job: copy prod→staging → naming cleanup → full quality-filtered `--mode all --force-large --apply`.

## Local dry-run

```bash
cd backend/functions
node scripts/expand-dictionary.js --mode all --out ../../seed/dictionary-expand-proposal.json
node scripts/cleanup-categories.js   # needs SEED_TOKEN; dry-run without --apply
```

Production is never written by these scripts. Ask before any prod promotion.
