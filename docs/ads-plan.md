# Ads: ready for AdSense approval

Status (28 Dec 2026): waiting for approval. No ads on the four live games yet.

## Already in place
- Publisher ID and ads.txt: ca-pub-5667804921944524.
- A loader with one display unit (slot 2647402410): entendre/ads.js. Only the archived Entendre page uses it.

## Wanted (Jarrett, 28 Dec)
- A banner on the end-of-round results popup.
- Banners on the homepage and other pages.
- Never during play.

## Risk to settle before switching on the popup banner
AdSense policy says ad code may not be placed in pop-ups. Our results card is a dialog and may count.
Options: show results in the page instead of a dialog, or confirm with AdSense first.

## Also not planned
- No interstitial, anchor or other overlay ads. Keep Auto ads off.

## On approval
1. Create the display units in AdSense and note their slot IDs.
2. Move the loader to assets/ads.js and add one slot container per place above (popup only once the risk is settled).
3. Check the EEA/UK consent message appears only where detected.
4. Test on staging at 320, 375 and 390 wide: no layout jump, no overlap with buttons.
5. The privacy page already describes AdSense; re-read it before release.
