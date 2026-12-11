/* Which First scoring: +POINTS per correct Before/After guess. Fewer wrong → higher score. */
(function (root) {
  'use strict';

  var ROUNDS = 5;
  var POINTS_PER_CORRECT = 100;

  function normalizeAnswer(raw) {
    var s = String(raw || '').trim().toLowerCase();
    if (s === 'before' || s === 'b_first' || s === 'earlier') return 'before';
    if (s === 'after' || s === 'a_first' || s === 'later') return 'after';
    return '';
  }

  function dateSortKey(img) {
    if (!img || typeof img !== 'object') return '';
    if (img.date) {
      var iso = String(img.date).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
      if (/^\d{4}$/.test(iso)) return iso + '-01-01';
    }
    if (img.year != null && img.year !== '') {
      var y = Number(img.year);
      if (isFinite(y)) {
        var ys = String(Math.trunc(y));
        while (ys.length < 4) ys = '0' + ys;
        return ys + '-01-01';
      }
    }
    return '';
  }

  function yearFromImage(img) {
    var key = dateSortKey(img);
    if (key) return Number(key.slice(0, 4));
    return null;
  }

  // B before A iff B's library date is earlier than A's.
  function answerFromDates(a, b) {
    var da = dateSortKey(a);
    var db = dateSortKey(b);
    if (!da || !db) return '';
    if (db < da) return 'before';
    if (db > da) return 'after';
    return '';
  }

  function expectedAnswer(pair) {
    if (!pair) return '';
    var fromDates = answerFromDates(pair.a, pair.b);
    if (fromDates) return fromDates;
    return normalizeAnswer(pair.answer);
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
    var aY = yearFromImage(pair.a);
    var bY = yearFromImage(pair.b);
    if (aY == null || bY == null) return '';
    var order = Number(bY) < Number(aY)
      ? ('B (' + bY + ') → A (' + aY + ')')
      : ('A (' + aY + ') → B (' + bY + ')');
    return order;
  }

  var api = {
    ROUNDS: ROUNDS,
    POINTS_PER_CORRECT: POINTS_PER_CORRECT,
    normalizeAnswer: normalizeAnswer,
    dateSortKey: dateSortKey,
    yearFromImage: yearFromImage,
    answerFromDates: answerFromDates,
    expectedAnswer: expectedAnswer,
    isCorrect: isCorrect,
    scoreFromResults: scoreFromResults,
    revealLine: revealLine,
  };
  root.WhichFirstScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
