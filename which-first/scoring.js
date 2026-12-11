/* Which First scoring: +POINTS per correct “which came first” pick. Fewer wrong → higher score. */
(function (root) {
  'use strict';

  var ROUNDS = 5;
  var POINTS_PER_CORRECT = 100;
  var MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  // Normalize to which side came first: 'a' or 'b'.
  // Legacy before/after = B relative to A (before → B first, after → A first).
  function normalizeAnswer(raw) {
    var s = String(raw || '').trim().toLowerCase();
    if (s === 'a' || s === 'a_first' || s === 'after' || s === 'later') return 'a';
    if (s === 'b' || s === 'b_first' || s === 'before' || s === 'earlier') return 'b';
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

  function formatDisplayDate(img) {
    var key = dateSortKey(img);
    if (!key) return '';
    var y = Number(key.slice(0, 4));
    var m = Number(key.slice(5, 7));
    var d = Number(key.slice(8, 10));
    var precision = String((img && img.datePrecision) || 'year').toLowerCase();
    var prefix = precision === 'circa' ? 'c. ' : '';
    if (precision === 'year' || precision === 'circa' || !m) {
      return prefix + String(y);
    }
    var monthName = MONTHS[m - 1] || String(m);
    if (precision === 'month' || !d) {
      return prefix + monthName + ' ' + y;
    }
    return prefix + monthName + ' ' + d + ', ' + y;
  }

  // Which side came first from library dates: A first → 'a', B first → 'b'.
  function answerFromDates(a, b) {
    var da = dateSortKey(a);
    var db = dateSortKey(b);
    if (!da || !db) return '';
    if (db < da) return 'b';
    if (db > da) return 'a';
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
    var aLabel = formatDisplayDate(pair.a) || String(yearFromImage(pair.a) || '');
    var bLabel = formatDisplayDate(pair.b) || String(yearFromImage(pair.b) || '');
    if (!aLabel || !bLabel) return '';
    var first = expectedAnswer(pair);
    if (first === 'b') return 'B (' + bLabel + ') → A (' + aLabel + ')';
    if (first === 'a') return 'A (' + aLabel + ') → B (' + bLabel + ')';
    return '';
  }

  var api = {
    ROUNDS: ROUNDS,
    POINTS_PER_CORRECT: POINTS_PER_CORRECT,
    normalizeAnswer: normalizeAnswer,
    dateSortKey: dateSortKey,
    yearFromImage: yearFromImage,
    formatDisplayDate: formatDisplayDate,
    answerFromDates: answerFromDates,
    expectedAnswer: expectedAnswer,
    isCorrect: isCorrect,
    scoreFromResults: scoreFromResults,
    revealLine: revealLine,
  };
  root.WhichFirstScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
