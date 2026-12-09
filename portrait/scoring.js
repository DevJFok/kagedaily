/* Portrait scoring: fewer images seen before a correct guess → higher score.
 * 1 image → 600 … 6 images → 100. Each correct medium guess is +10. */
(function (root) {
  'use strict';

  var IMAGE_COUNT = 6;
  var BASE_FOR_ONE = 600;
  var STEP = 100;
  var BONUS_PER_MEDIUM = 10;

  // imagesShown: 1..6 when the correct guess was made.
  function guessScore(imagesShown) {
    var n = Number(imagesShown);
    if (!Number.isFinite(n)) return 0;
    n = Math.max(1, Math.min(IMAGE_COUNT, Math.floor(n)));
    return BASE_FOR_ONE - (n - 1) * STEP;
  }

  function mediumBonus(correctCount) {
    var n = Number(correctCount);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.floor(n) * BONUS_PER_MEDIUM;
  }

  function totalScore(imagesShown, mediumCorrectCount) {
    return guessScore(imagesShown) + mediumBonus(mediumCorrectCount);
  }

  // Share grid: filled squares for images revealed before/at solve; empty for unused.
  function shareMarks(imagesShown) {
    var n = Math.max(1, Math.min(IMAGE_COUNT, Math.floor(Number(imagesShown) || 1)));
    var marks = [];
    for (var i = 1; i <= IMAGE_COUNT; i++) marks.push(i <= n ? '▣' : '□');
    return marks.join('');
  }

  function buildShareText(opts) {
    opts = opts || {};
    var mode = opts.mode === 'unlimited' ? 'Unlimited' : 'Daily';
    var date = opts.date || '';
    var score = typeof opts.score === 'number' ? opts.score : 0;
    var shown = opts.imagesShown || 1;
    var mediumCorrect = typeof opts.mediumCorrect === 'number' ? opts.mediumCorrect : 0;
    var mediumAsked = typeof opts.mediumAsked === 'number' ? opts.mediumAsked : shown;
    var mediumBit = mediumAsked > 0
      ? (' · media ' + mediumCorrect + '/' + mediumAsked)
      : '';
    var url = opts.url || 'https://kagedaily.com/portrait/';
    var lines = [
      'Portrait ' + mode + (date ? ' ' + date : ''),
      shareMarks(shown) + ' · ' + score + mediumBit,
      'Play: ' + url
    ];
    return lines.join('\n');
  }

  var api = {
    IMAGE_COUNT: IMAGE_COUNT,
    BASE_FOR_ONE: BASE_FOR_ONE,
    STEP: STEP,
    BONUS_PER_MEDIUM: BONUS_PER_MEDIUM,
    guessScore: guessScore,
    mediumBonus: mediumBonus,
    totalScore: totalScore,
    shareMarks: shareMarks,
    buildShareText: buildShareText,
  };
  root.PortraitScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
