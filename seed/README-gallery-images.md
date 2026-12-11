# Gallery image library seed

Seeds the 18 President-pack pictures into staging Firebase Storage + Firestore metadata, offline-style like the word list. Play time never fetches Commons.

## Layout

| Piece | Location |
|---|---|
| Catalog | `seed/gallery-image-catalog.json` (also mirrored in Project docs) |
| Local binaries | paths in each entry’s `localPath` under `gallery/images/` |
| Storage objects | GCS bucket `swift-implement-516522-s8-gallery` / `{storagePath}` = `gallery/images/{variance}.jpg` |
| Firestore | `gallery_images/{variance}` |
| Trigger | `seed/run-gallery-images.txt` (`idle` = no-op; anything else runs) |
| Workflow | Actions → **Seed gallery images** |
| Play API | `GET /api/gallery-images` |

## Shared-subject rule

If `id` lists more than one subject, the visual must be person-neutral (`golf` = generic fairway; `white-house` = generic exterior).

## Run

Push a non-`idle` value in `seed/run-gallery-images.txt` on `staging-platform`, or run the workflow manually. Staging project only (`swift-implement-516522-s8`).
