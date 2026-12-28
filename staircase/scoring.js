/* Staircase scoring: each filled step scores 8, plus 2 for an uncommon word, up to 100 in all.
 * Popularity is not used for points. */
(function (root) {
  'use strict';

  var BASE_POINTS = 8;
  var RARE_BONUS = 2;
  var MAX_SCORE = 100;

  function pointsForWord(word, rare) {
    var w = String(word || '').trim().toLowerCase();
    if (!w) return 0;
    return BASE_POINTS + (rare ? RARE_BONUS : 0);
  }

  // One everyday answer of this length: what players enter most, then the commonest word.
  // common: Map word -> rank (0 is most common). counts: { word: players today } or null.
  function exampleWord(words, length, common, counts) {
    var pool = (words || []).filter(function (w) { return w.length === length && /^[a-z]+$/.test(w); });
    var known = common ? pool.filter(function (w) { return common.has(w); }) : [];
    if (known.length) pool = known;
    else if (counts) {
      var played = pool.filter(function (w) { return counts[w]; });
      if (played.length) pool = played;
    }
    var rank = function (w) { return common && common.has(w) ? common.get(w) : Infinity; };
    var used = function (w) { return (counts && counts[w]) || 0; };
    pool.sort(function (a, b) { return used(b) - used(a) || rank(a) - rank(b) || (a < b ? -1 : 1); });
    return pool[0] || '';
  }

  // isRare: optional test for the bonus.
  function scoreForFills(fills, isRare) {
    var total = 0;
    Object.keys(fills || {}).forEach(function (k) {
      var word = fills[k];
      if (!word) return;
      total += pointsForWord(word, typeof isRare === 'function' && isRare(word));
    });
    return Math.min(MAX_SCORE, total);
  }

  function isValidWord(word, categoryWords, length) {
    var w = String(word || '').trim().toLowerCase();
    if (!/^[a-z]+$/.test(w) || w.length !== length) return false;
    return !!(categoryWords && categoryWords.has(w));
  }

  var api = {
    BASE_POINTS: BASE_POINTS,
    // Alias kept for older call sites / docs that still say POINTS_PER_WORD.
    POINTS_PER_WORD: BASE_POINTS,
    scoreForFills: scoreForFills,
    pointsForWord: pointsForWord,
    RARE_BONUS: RARE_BONUS,
    MAX_SCORE: MAX_SCORE,
    exampleWord: exampleWord,
    isValidWord: isValidWord,
  };
  root.StaircaseScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
