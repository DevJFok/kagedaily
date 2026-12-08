/* Staircase scoring v1: flat points per filled valid rung. Popularity weighting is a later stretch. */
(function (root) {
  'use strict';

  var POINTS_PER_WORD = 10;

  function scoreForFills(fills) {
    var n = 0;
    Object.keys(fills || {}).forEach(function (k) { if (fills[k]) n++; });
    return n * POINTS_PER_WORD;
  }

  function isValidWord(word, categoryWords, length) {
    var w = String(word || '').trim().toLowerCase();
    if (!/^[a-z]+$/.test(w) || w.length !== length) return false;
    return !!(categoryWords && categoryWords.has(w));
  }

  var api = { POINTS_PER_WORD: POINTS_PER_WORD, scoreForFills: scoreForFills, isValidWord: isValidWord };
  root.StaircaseScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
