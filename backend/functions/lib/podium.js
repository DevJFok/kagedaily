// Where a player stands on today's board for one game, counting real players only: the computer players are
// never stored, and rows marked `test` (admins and the test robot) don't push anyone down. Ties share a place.
const { rankAll } = require('./leaderboardService');

const PODIUM = 3;

// docs: the day's board rows. Returns { place, pin_place, pin_km }, each null when outside the top three.
function podiumFor(docs, game, uid, date) {
  const out = { place: null, pin_place: null, pin_km: null };
  const counted = docs.filter((d) => d.uid === uid || !d.test);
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
      if (place <= PODIUM) Object.assign(out, { pin_place: place, pin_km: me.madehere_km });
    }
  }
  return out;
}

module.exports = { podiumFor };
