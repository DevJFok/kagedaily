# MadeHere

Daily globe game at `/madehere/`. Staging ships this route; keep it off the main nav and on a homepage tile.

## Add a product

Edit `madehere/products.json`. Each product needs:

- `id`, `name`, `emoji` (or later an `image` path)
- `fact`: one sentence shown after lock-in
- `locations`: 1 to 4 `{ lat, lon, city, country, continent }`
- optional `practiceOnly: true` to keep it out of the daily five

Daily picks 5 non-practice products from a hash of the America/New_York date. Practice draws from the full list.

Earth texture: Solar System Scope, CC BY 4.0.
