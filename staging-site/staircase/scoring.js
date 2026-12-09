/* Staircase scoring: base points per filled valid rung, scaled by same-length
 * popularity at finish (more common → more points). Flat base when no counts yet. */
(function (root) {
  'use strict';

  var POINTS_PER_WORD = 10;
  var MIN_POINTS = 1;

  function scoreForFills(fills, counts) {
    var total = 0;
    Object.keys(fills || {}).forEach(function (k) {
      var word = fills[k];
      if (!word) return;
      total += pointsForWord(word, counts);
    });
    return total;
  }

  // Relative frequency within the same letter length. Most common word at that
  // length earns POINTS_PER_WORD; rarer words scale down (min MIN_POINTS).
  function pointsForWord(word, counts) {
    var w = String(word || '').trim().toLowerCase();
    if (!w) return 0;
    if (!counts || typeof counts !== 'object') return POINTS_PER_WORD;
    var len = w.length;
    var mine = Number(counts[w]) || 0;
    var max = 0;
    Object.keys(counts).forEach(function (other) {
      if (String(other).length !== len) return;
      var n = Number(counts[other]) || 0;
      if (n > max) max = n;
    });
    if (max <= 0) return POINTS_PER_WORD;
    if (mine <= 0) mine = 1; // just accepted, or counts lagged
    return Math.max(MIN_POINTS, Math.round(POINTS_PER_WORD * mine / max));
  }

  function isValidWord(word, categoryWords, length) {
    var w = String(word || '').trim().toLowerCase();
    if (!/^[a-z]+$/.test(w) || w.length !== length) return false;
    return !!(categoryWords && categoryWords.has(w));
  }

  var api = {
    POINTS_PER_WORD: POINTS_PER_WORD,
    MIN_POINTS: MIN_POINTS,
    scoreForFills: scoreForFills,
    pointsForWord: pointsForWord,
    isValidWord: isValidWord,
  };
  root.StaircaseScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
