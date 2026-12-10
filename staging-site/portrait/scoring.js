/* Portrait scoring: fewer total guesses (person + theme, including wrongs) → higher score.
 * Perfect run = 4 guesses (3 subjects + theme). No medium / type bonus. */
(function (root) {
  'use strict';

  var CARDS_PER_SET = 6;
  var SETS_PER_PACK = 3;
  var TOTAL_CARDS = CARDS_PER_SET * SETS_PER_PACK;
  var PERFECT_GUESSES = 4; // 3 person solves + 1 theme
  var BASE_SCORE = 1800;
  var STEP = 100;
  var MIN_SCORE = 100;

  // Backward-compatible alias used by older single-subject UI bits.
  var IMAGE_COUNT = CARDS_PER_SET;

  function totalScore(totalGuesses) {
    var n = Number(totalGuesses);
    if (!Number.isFinite(n) || n < 0) n = 0;
    n = Math.floor(n);
    var delta = Math.max(0, n - PERFECT_GUESSES);
    return Math.max(MIN_SCORE, BASE_SCORE - delta * STEP);
  }

  // Live “if you solve next on this attempt” preview (counts the upcoming guess).
  function potentialScore(totalGuessesSoFar) {
    return totalScore((Number(totalGuessesSoFar) || 0) + 1);
  }

  // Share marks: three groups of six ▣/□ for cards revealed in each set.
  function shareMarks(revealedPerSet) {
    var parts = [];
    var list = Array.isArray(revealedPerSet) ? revealedPerSet : [];
    for (var s = 0; s < SETS_PER_PACK; s++) {
      var shown = Math.max(0, Math.min(CARDS_PER_SET, Math.floor(Number(list[s]) || 0)));
      var marks = [];
      for (var i = 1; i <= CARDS_PER_SET; i++) marks.push(i <= shown ? '▣' : '□');
      parts.push(marks.join(''));
    }
    return parts.join(' ');
  }

  function buildShareText(opts) {
    opts = opts || {};
    var mode = opts.mode === 'unlimited' ? 'Unlimited' : 'Daily';
    var date = opts.date || '';
    var score = typeof opts.score === 'number' ? opts.score : 0;
    var guesses = typeof opts.totalGuesses === 'number' ? opts.totalGuesses : 0;
    var themeSolved = !!opts.themeSolved;
    var url = opts.url || 'https://staging.kagedaily.com/portrait/';
    var themeBit = themeSolved ? 'theme ✓' : 'theme —';
    var lines = [
      'Portrait ' + mode + (date ? ' ' + date : ''),
      shareMarks(opts.revealedPerSet) + ' · ' + guesses + ' guesses · ' + themeBit + ' · ' + score,
      'Play: ' + url
    ];
    return lines.join('\n');
  }

  var api = {
    CARDS_PER_SET: CARDS_PER_SET,
    SETS_PER_PACK: SETS_PER_PACK,
    TOTAL_CARDS: TOTAL_CARDS,
    PERFECT_GUESSES: PERFECT_GUESSES,
    BASE_SCORE: BASE_SCORE,
    STEP: STEP,
    MIN_SCORE: MIN_SCORE,
    IMAGE_COUNT: IMAGE_COUNT,
    totalScore: totalScore,
    potentialScore: potentialScore,
    shareMarks: shareMarks,
    buildShareText: buildShareText,
  };
  root.PortraitScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
