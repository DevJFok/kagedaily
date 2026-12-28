# Ads: ready for AdSense approval

Status (28 Dec 2026): waiting for approval. No ads on the four live games yet.

## Already in place
- Publisher ID and ads.txt: ca-pub-5667804921944524.
- A loader with one display unit (slot 2647402410): entendre/ads.js. Only the archived Entendre page uses it.

## Planned types (to confirm with Jarrett)
| Place | Type | When |
| --- | --- | --- |
| Homepage, below the games | responsive display | first |
| Game page, below the board, after a round ends | responsive display | first |
| Leaderboard, below the table | responsive display | later |

## Not planned
- Nothing inside pop-ups or dialogs (start or results). AdSense policy bars ads in pop-ups.
- Nothing during play, no interstitials, anchor or other overlay ads. Keep Auto ads off.
- No ads in private rooms while players are reacting to each other.

## On approval
1. Create the display units in AdSense and note their slot IDs.
2. Move the loader to assets/ads.js and add one slot container per place above.
3. Check the EEA/UK consent message appears only where detected.
4. Test on staging at 320, 375 and 390 wide: no layout jump, no overlap with buttons.
5. The privacy page already describes AdSense; re-read it before release.
