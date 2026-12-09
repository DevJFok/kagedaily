/* Portrait scoring: fewer images seen before a correct guess → higher score.
 * 1 image → 600 … 6 images → 100. Bonus question is +50 or 0. */
(function (root) {
  'use strict';

  var IMAGE_COUNT = 6;
  var BASE_FOR_ONE = 600;
  var STEP = 100;
  var BONUS_POINTS = 50;

  // imagesShown: 1..6 when the correct guess was made.
  function guessScore(imagesShown) {
    var n = Number(imagesShown);
    if (!Number.isFinite(n)) return 0;
    n = Math.max(1, Math.min(IMAGE_COUNT, Math.floor(n)));
    return BASE_FOR_ONE - (n - 1) * STEP;
  }

  function bonusScore(correct) {
    return correct ? BONUS_POINTS : 0;
  }

  function totalScore(imagesShown, bonusCorrect) {
    return guessScore(imagesShown) + bonusScore(!!bonusCorrect);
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
    var bonus = opts.bonusCorrect ? ' +bonus' : '';
    var url = opts.url || 'https://kagedaily.com/portrait/';
    var lines = [
      'Portrait ' + mode + (date ? ' ' + date : ''),
      shareMarks(shown) + ' · ' + score + bonus,
      'Play: ' + url
    ];
    return lines.join('\n');
  }

  var api = {
    IMAGE_COUNT: IMAGE_COUNT,
    BASE_FOR_ONE: BASE_FOR_ONE,
    STEP: STEP,
    BONUS_POINTS: BONUS_POINTS,
    guessScore: guessScore,
    bonusScore: bonusScore,
    totalScore: totalScore,
    shareMarks: shareMarks,
    buildShareText: buildShareText,
  };
  root.PortraitScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
