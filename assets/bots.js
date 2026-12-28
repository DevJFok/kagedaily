// Computer players: three a day, always shown with a robot emoji. Their names and scores are worked out from the
// date, so everyone sees the same ones from the start of the day. Nothing is saved or sent to the server.
(function (root) {
  var MARK = ' 🤖'; // after the name
  // An easy, a middle and a strong one, in the leaderboard's 0-100 points for a game.
  var RANGES = [[8, 22], [23, 38], [39, 55]];
  var FIRST = ['Amber', 'Brisk', 'Copper', 'Dusty', 'Ember', 'Fable', 'Gentle', 'Hazel', 'Indigo', 'Jolly', 'Lunar', 'Maple',
    'Nimble', 'Ocean', 'Pepper', 'Quiet', 'Rusty', 'Silver', 'Tidal', 'Velvet', 'Wander', 'Zesty'];
  var LAST = ['Otter', 'Falcon', 'Badger', 'Heron', 'Lynx', 'Marten', 'Puffin', 'Fox', 'Ibis', 'Koala', 'Newt', 'Owl',
    'Panda', 'Raven', 'Seal', 'Toad', 'Wren', 'Yak', 'Gecko', 'Moth'];

  function hash(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function games() {
    return (root.KD_GAMES || []).filter(function (g) { return g.on_leaderboard && g.par; });
  }
  // The day's three, each with a points and a score entry for every game on the board.
  function day(date) {
    var taken = {};
    return RANGES.map(function (range, i) {
      var name, tries = 0;
      do {
        var h = hash(date + '|name|' + i + '|' + tries++);
        name = FIRST[h % FIRST.length] + LAST[Math.floor(h / FIRST.length) % LAST.length];
      } while (taken[name]);
      taken[name] = true;
      var bot = { name: name + MARK, overall: 0, points: {}, scores: {} };
      games().forEach(function (g) {
        var pts = range[0] + hash(date + '|' + g.id + '|' + i) % (range[1] - range[0] + 1);
        bot.points[g.id] = pts;
        bot.scores[g.id] = Math.round(pts * g.par / 100);
        bot.overall += pts;
      });
      return bot;
    });
  }

  // Puts the bots into a leaderboard answer and renumbers it. A player ranks above a bot with the same score.
  // view: 'overall' or a game id. limit: how many rows were asked for.
  function merge(payload, view, date, limit) {
    var all = view === 'overall';
    var key = all ? 'overall' : 'score';
    var value = function (row) { return typeof row[key] === 'number' ? row[key] : all ? 0 : row[view]; };
    var entries = (payload && payload.entries) || [];
    var me = (payload && payload.me) || null;
    var bots = day(date).map(function (b) {
      return all ? { name: b.name, overall: b.overall, points: b.points, bot: true }
        : { name: b.name, score: b.scores[view], bot: true };
    }).filter(function (b) { return typeof value(b) === 'number'; })
      .sort(function (a, b) { return value(b) - value(a); });
    var ahead = function (score) { return bots.filter(function (b) { return value(b) > score; }).length; };
    var renumber = function (row) {
      var copy = {};
      for (var k in row) copy[k] = row[k];
      copy.rank = row.rank + ahead(value(row));
      return copy;
    };
    var people = entries.map(renumber);
    var full = entries.length >= (limit || Infinity); // more players may be hidden below the last row
    var rows = people.slice();
    bots.forEach(function (b, i) {
      var above = entries.filter(function (e) { return value(e) >= value(b); }).length;
      if (full && above === entries.length) return;
      b.rank = above + i + 1;
      rows.push(b);
    });
    rows.sort(function (a, b) { return a.rank - b.rank; });
    return { entries: rows, me: me ? renumber(me) : null };
  }

  // Adds the bots to the results comparison for one game.
  function addTo(stats, score, game, date) {
    var g = games().filter(function (x) { return x.id === game; })[0];
    if (!stats || !g || !date) return stats;
    var scores = day(date).map(function (b) { return b.scores[game]; });
    var n = stats.n || 0;
    var beaten = (stats.beat || 0) * n;
    scores.forEach(function (s) { beaten += s < score ? 1 : s === score ? 0.5 : 0; });
    var buckets = Array.isArray(stats.buckets) && stats.buckets.length ? stats.buckets.slice() : n ? [[stats.mean, n]] : [];
    scores.forEach(function (s) { buckets.push([s, 1]); });
    var out = {};
    for (var k in stats) out[k] = stats[k];
    out.n = n + scores.length;
    out.beat = beaten / out.n;
    out.buckets = buckets;
    out.bots = scores.length;
    return out;
  }

  var api = { day: day, merge: merge, addTo: addTo, MARK: MARK };
  root.KDBots = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
