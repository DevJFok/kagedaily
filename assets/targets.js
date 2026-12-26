// Fixed daily targets. They are labelled as targets, never shown as players, and are not saved or counted anywhere.
// Each is given in the leaderboard's 0-100 points for one game, then turned back into that game's own score.
(function (root) {
  var LEVELS = [['Easy', 30], ['Medium', 55], ['Hard', 75]];
  // games: number of games on the board, used for the All view.
  function list(gameId, games) {
    var g = gameId && (root.KD_GAMES || []).filter(function (x) { return x.id === gameId; })[0];
    if (gameId && !(g && g.par)) return [];
    return LEVELS.map(function (l) { return { name: l[0], score: gameId ? Math.ceil(l[1] * g.par / 100) : l[1] * (games || 0) }; });
  }
  function line(targets, score) {
    return targets.map(function (t) {
      return t.name + ' ' + t.score.toLocaleString('en-US') + (typeof score === 'number' && score >= t.score ? ' ✓' : '');
    }).join(' · ');
  }
  var api = { list: list, line: line };
  root.KDTargets = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
