/* Staircase scoring: each filled valid rung scores BASE + word length
 * (3-letter → 13, 12-letter → 22). Popularity is not used for points. */
(function (root) {
  'use strict';

  var BASE_POINTS = 10;

  function pointsForWord(word) {
    var w = String(word || '').trim().toLowerCase();
    if (!w) return 0;
    return BASE_POINTS + w.length;
  }

  function scoreForFills(fills) {
    var total = 0;
    Object.keys(fills || {}).forEach(function (k) {
      var word = fills[k];
      if (!word) return;
      total += pointsForWord(word);
    });
    return total;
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
    isValidWord: isValidWord,
  };
  root.StaircaseScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
