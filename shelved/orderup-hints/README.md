# OrderUp range hints (shelved 31 Dec 2026)

Each new block showed a range, for example "Somewhere in 20,000-35,000 km²", and the free starting block showed its value
from the start to compare against. Removed at the owner's request, to be brought back later if wanted.
This folder is not part of either website build and no code imports it.

## Settings

| Blocks | Range covers the true rank plus this many neighbouring ranks | Points per block |
|---|---|---|
| 1-5 | 2 | 2 |
| 6-10 | 5 | 4 |
| 11-15 | 9 | 6 |
| 16-20 | no hint | 8 |

- The block sits at a random place inside its range.
- Each limit is a round number strictly between two items, so it is never an item's exact value.
- Ranges were written into the day when it was built. Practice games added them for older days.
- Only the next block's range was ever sent to the browser.

History: added on staging in commit f3f154f, live 30 Dec 2026 in 7a10650.

## To bring it back

1. Move `orderupHints.js` to `backend/functions/lib/` and `orderupHints.test.js.txt` to
   `backend/functions/test/orderupHints.test.js`.
2. Run `git apply -R --3way shelved/orderup-hints/removal.patch` from the repo root. That restores the server code, the
   block's range line and its style, the How to play text and the old tests. If later changes clash, apply the patch's
   parts by hand.
3. Run the tests, then release to staging first. A day saved without hints stays without them.
