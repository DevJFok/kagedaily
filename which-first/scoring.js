/* Which First scoring: +POINTS per correct Before/After guess. Fewer wrong → higher score. */
(function (root) {
  'use strict';

  var ROUNDS = 3;
  var POINTS_PER_CORRECT = 100;

  function normalizeAnswer(raw) {
    var s = String(raw || '').trim().toLowerCase();
    if (s === 'before' || s === 'b_first' || s === 'earlier') return 'before';
    if (s === 'after' || s === 'a_first' || s === 'later') return 'after';
    return '';
  }

  function isCorrect(guess, expected) {
    var g = normalizeAnswer(guess);
    var e = normalizeAnswer(expected);
    return !!(g && e && g === e);
  }

  function scoreFromResults(results) {
    var correct = 0;
    (results || []).forEach(function (r) {
      if (r && r.correct) correct += 1;
    });
    return {
      correct: correct,
      wrong: Math.max(0, (results || []).length - correct),
      total: (results || []).length,
      score: correct * POINTS_PER_CORRECT,
      maxScore: ROUNDS * POINTS_PER_CORRECT,
    };
  }

  function revealLine(pair) {
    if (!pair || !pair.a || !pair.b) return '';
    var aY = pair.a.year;
    var bY = pair.b.year;
    var order = Number(bY) < Number(aY)
      ? ('B (' + bY + ') → A (' + aY + ')')
      : ('A (' + aY + ') → B (' + bY + ')');
    return order;
  }

  var api = {
    ROUNDS: ROUNDS,
    POINTS_PER_CORRECT: POINTS_PER_CORRECT,
    normalizeAnswer: normalizeAnswer,
    isCorrect: isCorrect,
    scoreFromResults: scoreFromResults,
    revealLine: revealLine,
  };
  root.WhichFirstScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
