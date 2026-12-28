/* Which First scoring, on the same scale as MadeHere: 35 for each picture pair in the right order, plus one 25-point years-apart bonus, 200 in all.
 * A wrong pick ends the game. The bonus is asked once: on that last wrong pair, or on round five after a clean run. */
(function (root) {
  'use strict';

  var ROUNDS = 5;
  var POINTS_PER_CORRECT = 35;
  // Every round is worth the same.
  var ROUND_MULTIPLIER_STEP = 0;
  // Extra points for also guessing how many years apart the last two moments are.
  var GAP_BONUS = 25;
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

  // Kept so callers can ask per round; every round is 1×.
  function roundMultiplier(roundIndex) {
    var i = Number(roundIndex);
    if (!isFinite(i) || i < 0) i = 0;
    return 1 + i * ROUND_MULTIPLIER_STEP;
  }

  function pointsForRound(roundIndex) {
    return Math.round(POINTS_PER_CORRECT * roundMultiplier(roundIndex));
  }

  function maxScoreForRounds(rounds) {
    var n = rounds == null ? ROUNDS : Number(rounds);
    if (!isFinite(n) || n < 0) n = 0;
    var total = 0;
    for (var i = 0; i < n; i += 1) total += pointsForRound(i);
    return n ? total + GAP_BONUS : 0;
  }

  function scoreFromResults(results) {
    var list = results || [];
    var correct = 0;
    var score = 0;
    list.forEach(function (r, i) {
      if (r && r.correct) {
        correct += 1;
        score += pointsForRound(i);
      }
      if (r && r.gapCorrect) score += GAP_BONUS;
    });
    return {
      correct: correct,
      wrong: Math.max(0, list.length - correct),
      total: list.length,
      score: score,
      maxScore: maxScoreForRounds(ROUNDS),
    };
  }

  // The game ends on the first wrong pick, or after the last round.
  function endsGame(result, round) {
    return !!result && (!result.correct || round >= ROUNDS - 1);
  }

  function yearsApart(pair) {
    if (!pair) return null;
    var a = yearFromImage(pair.a);
    var b = yearFromImage(pair.b);
    return a === null || b === null ? null : Math.abs(a - b);
  }

  function gapLabel(n) {
    if (n === 0) return 'Same year';
    return n === 1 ? '1 year' : n + ' years';
  }

  // Three answers for "how far apart?", smallest first. The seed decides where the true one sits.
  function gapChoices(gap, seed) {
    var spot = Math.abs(Number(seed) || 0) % 3;
    if (gap < 4) spot = 0;
    var bigger = Math.round(gap * 1.8) + 3;
    var biggest = Math.round(gap * 3) + 9;
    var smaller = Math.round(gap * 0.55);
    var smallest = Math.round(gap * 0.25);
    if (spot === 0) return [gap, bigger, biggest];
    if (spot === 1) return [smaller, gap, bigger];
    return [smallest, smaller, gap];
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
    ROUND_MULTIPLIER_STEP: ROUND_MULTIPLIER_STEP,
    normalizeAnswer: normalizeAnswer,
    dateSortKey: dateSortKey,
    yearFromImage: yearFromImage,
    formatDisplayDate: formatDisplayDate,
    answerFromDates: answerFromDates,
    expectedAnswer: expectedAnswer,
    isCorrect: isCorrect,
    roundMultiplier: roundMultiplier,
    pointsForRound: pointsForRound,
    maxScoreForRounds: maxScoreForRounds,
    scoreFromResults: scoreFromResults,
    revealLine: revealLine,
    GAP_BONUS: GAP_BONUS,
    yearsApart: yearsApart,
    endsGame: endsGame,
    gapLabel: gapLabel,
    gapChoices: gapChoices,
  };
  root.WhichFirstScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
