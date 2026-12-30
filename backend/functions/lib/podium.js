// Where a player stands on today's board for one game. It counts the same rows the leaderboard shows, so the
// popup and the board agree. Ties share a place.
const { rankAll, boardRows } = require('./leaderboardService');

const PODIUM = 3;

// docs: the day's board rows. Returns { place, pin_place, pin_km }, each null when outside the top three.
function podiumFor(docs, game, uid, date) {
  const out = { place: null, pin_place: null, pin_km: null };
  const counted = boardRows(docs, uid);
  const rows = rankAll(counted, game, date);
  const mine = rows.find((r) => r.uid === uid);
  if (mine) {
    const place = 1 + rows.filter((r) => r.score > mine.score).length;
    if (place <= PODIUM) out.place = place;
  }
  if (game === 'madehere') {
    const pins = counted.filter((d) => typeof d.madehere_km === 'number');
    const me = pins.find((d) => d.uid === uid);
    if (me) {
      const place = 1 + pins.filter((d) => d.madehere_km < me.madehere_km).length;
      // Only the single closest pin of the day gets a mention.
      if (place === 1) Object.assign(out, { pin_place: place, pin_km: me.madehere_km });
    }
  }
  return out;
}

module.exports = { podiumFor };
