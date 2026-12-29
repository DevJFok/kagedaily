/* "Where you stand" curve on the results card, shared by the current games.
 * Always draws once the scores load, even for the first player of the day. */
(function (root) {
  'use strict';
  var W = 140, BASE = 72, TOP = 12, STEPS = 70;

  // Points [value, weight] for the other players. Older stats only have mean and spread.
  function samples(stats) {
    if (!stats || !stats.n) return [];
    if (Array.isArray(stats.buckets) && stats.buckets.length) return stats.buckets.slice();
    return [[stats.mean, stats.n]];
  }

  function model(stats, score) {
    var pts = samples(stats);
    var all = pts.concat([[score, 1]]);
    var max = Math.max.apply(null, all.map(function (p) { return p[0]; }).concat([1]));
    var hi = Math.max(1, max * 1.15);
    var width = Math.max(hi / 14, stats && stats.sd ? stats.sd / 2 : 0);
    var ys = [];
    for (var i = 0; i <= STEPS; i++) {
      var x = hi * i / STEPS, y = 0;
      for (var j = 0; j < all.length; j++) {
        var z = (x - all[j][0]) / width;
        y += all[j][1] * Math.exp(-0.5 * z * z);
      }
      ys.push(y);
    }
    return { hi: hi, ys: ys };
  }

  function message(stats) {
    if (!stats) return 'Couldn’t load the other scores.';
    if (!stats.n) return 'You’re the first player today.';
    // Computer players are counted too, so with them the line speaks of scores, not players.
    var what = stats.bots ? 'score' : 'player';
    var others = stats.n === 1 ? '1 other ' + what : stats.n + ' other ' + what + 's';
    return 'You beat ' + Math.round((stats.beat || 0) * 100) + '% of ' + others + ' today.';
  }

  function svgFor(stats, score) {
    var m = model(stats, score);
    var peak = Math.max.apply(null, m.ys) || 1;
    var pts = m.ys.map(function (y, i) { return [W * i / STEPS, BASE - y * (BASE - TOP) / peak]; });
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
    var ux = Math.max(0, Math.min(W, W * score / m.hi));
    var uy = pts[Math.round(ux / W * STEPS)][1];
    var lx = Math.min(W - 10, Math.max(10, ux)).toFixed(1);
    return '<path class="sc-area" d="' + line + ' L' + W + ',' + BASE + ' L0,' + BASE + ' Z"></path>'
      + '<path class="sc-line" d="' + line + '"></path>'
      + '<line class="sc-you" x1="' + ux.toFixed(1) + '" y1="' + (TOP - 2) + '" x2="' + ux.toFixed(1) + '" y2="' + BASE + '"></line>'
      + '<circle class="sc-dot" cx="' + ux.toFixed(1) + '" cy="' + uy.toFixed(1) + '" r="2.6"></circle>'
      + '<text class="sc-label" x="' + lx + '" y="' + (TOP - 4) + '" text-anchor="middle">you</text>'
      + '<text class="sc-text" x="0" y="' + (BASE + 10) + '">0</text>'
      + '<text class="sc-text" x="' + W + '" y="' + (BASE + 10) + '" text-anchor="end">' + Math.round(m.hi) + '</text>';
  }

  function box() { return document.getElementById('scoreCurve'); }

  function hide() { if (box()) box().hidden = true; }

  function draw(stats, score, game, date) {
    var el = box();
    if (root.KDBots) stats = root.KDBots.addTo(stats, score, game, date);
    if (!el) return;
    el.hidden = false;
    el.innerHTML = (stats ? '<svg viewBox="0 0 140 84" role="img" aria-label="Today’s scores with yours marked">'
      + svgFor(stats, score) + '</svg>' : '') + '<p class="sc-note">' + message(stats) + '</p>';
  }

  function read(key) { try { return JSON.parse(root.localStorage.getItem(key)); } catch (e) { return null; } }
  function write(key, v) { try { root.localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }

  // Reads the earlier scores, draws, then saves this score. The same date and score is saved once,
  // so reopening results or reloading a finished day does not count it twice.
  function show(o) {
    var key = 'curve_' + o.game;
    var el = box();
    if (el) { el.hidden = false; el.innerHTML = '<p class="sc-note">checking today’s scores…</p>'; }
    var last = read(key);
    // onSaved(true/false) hears whether the server took the score.
    function post(stats) {
      var sent;
      try { sent = root.postScore ? root.postScore(o.date, o.a, o.b, o.score, 'daily', '00001', o.game, o.proof) : null; } catch (e) { sent = null; /* keeps the card up */ }
      Promise.resolve(sent).then(function (res) {
        var ok = !!(res && res.ok);
        if (ok && stats) write(key, { date: o.date, score: o.score, stats: stats, saved: true });
        if (o.onSaved) o.onSaved(ok);
        if (ok && root.KDPodium) root.KDPodium.check(o.game, o.date);
      }, function () { if (o.onSaved) o.onSaved(false); });
    }
    if (last && last.date === o.date && last.score === o.score) {
      draw(last.stats, o.score, o.game, o.date);
      if (o.onSaved) { if (last.saved) o.onSaved(true); else post(last.stats); }
      return Promise.resolve();
    }
    var get = root.scoreStats ? root.scoreStats(o.date, o.a, o.b, o.score, 'daily', o.game) : Promise.resolve(null);
    return get.catch(function () { return null; }).then(function (stats) {
      draw(stats, o.score, o.game, o.date);
      if (stats) write(key, { date: o.date, score: o.score, stats: stats });
      if (o.post === false) return;
      post(stats);
    });
  }

  var api = { show: show, hide: hide, draw: draw, message: message, model: model };
  root.ScoreCurve = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
