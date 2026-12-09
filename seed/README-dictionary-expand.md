# Dictionary expansion (KH-7)

## Trigger file `run-expand-dictionary.txt`

| Value | Behavior |
|---|---|
| `idle` | No-op |
| `run 1` | Copy prod→staging (wipes staging-only words), naming cleanup, phase1 expand |
| `run 2 nocopy` | **No prod copy.** Naming/jaimie ensure + phase2 new-category import on current staging |

Push a non-idle value to `staging-platform` to run Actions → Expand staging dictionary.

## Phase 2 categories

- Food children (dual-tag `food`): bread, candy, dessert, cheese  
- Animal children (dual-tag `animal`): dog, reptile, mammal  
- `season` → existing `time of year` (no new `season` category)  
- Remaining review-list bags as new top-level categories  

Never writes production.
