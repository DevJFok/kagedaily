/* Portrait scoring: fewer total guesses (person + theme, including wrongs) → higher score.
 * Perfect run = 4 guesses (3 subjects + theme). Give-up adds a guess penalty and misses a person.
 * No medium / type bonus. */
(function (root) {
  'use strict';

  var CARDS_PER_SET = 6;
  var SETS_PER_PACK = 3;
  var TOTAL_CARDS = CARDS_PER_SET * SETS_PER_PACK;
  var PERFECT_GUESSES = 4; // 3 person solves + 1 theme
  var BASE_SCORE = 1800;
  var STEP = 100;
  var MIN_SCORE = 100;
  // Each given-up person costs this many guess-equivalents (applied in app on give-up)
  // and also reduces the solve ceiling below.
  var GIVE_UP_GUESS_PENALTY = CARDS_PER_SET;
  var MISSING_PERSON_PENALTY = 500;
  // After all 6 cards in a set are open, at most this many further person guesses
  // before the round is force-closed and the next set begins.
  var POST_REVEAL_MAX_GUESSES = 3;

  // Backward-compatible alias used by older single-subject UI bits.
  var IMAGE_COUNT = CARDS_PER_SET;

  function totalScore(totalGuesses, personsSolved) {
    var n = Number(totalGuesses);
    if (!Number.isFinite(n) || n < 0) n = 0;
    n = Math.floor(n);
    var solved = Number(personsSolved);
    if (!Number.isFinite(solved)) solved = SETS_PER_PACK;
    solved = Math.max(0, Math.min(SETS_PER_PACK, Math.floor(solved)));
    var delta = Math.max(0, n - PERFECT_GUESSES);
    var missing = SETS_PER_PACK - solved;
    return Math.max(MIN_SCORE, BASE_SCORE - delta * STEP - missing * MISSING_PERSON_PENALTY);
  }

  // Live “if next is right” preview: prices the upcoming guess on an optimistic
  // full-solve path. Missing-person penalties apply only in totalScore at finish.
  function potentialScore(totalGuessesSoFar) {
    return totalScore((Number(totalGuessesSoFar) || 0) + 1, SETS_PER_PACK);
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

  function personMarks(personSolved, personGivenUp) {
    var solved = Array.isArray(personSolved) ? personSolved : [];
    var given = Array.isArray(personGivenUp) ? personGivenUp : [];
    var marks = [];
    for (var i = 0; i < SETS_PER_PACK; i++) {
      if (solved[i]) marks.push('✓');
      else if (given[i]) marks.push('✗');
      else marks.push('—');
    }
    return marks.join('');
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
    var peopleBit = 'people ' + personMarks(opts.personSolved, opts.personGivenUp);
    var lines = [
      'Portrait ' + mode + (date ? ' ' + date : ''),
      shareMarks(opts.revealedPerSet) + ' · ' + peopleBit + ' · ' + guesses + ' guesses · ' + themeBit + ' · ' + score,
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
    GIVE_UP_GUESS_PENALTY: GIVE_UP_GUESS_PENALTY,
    MISSING_PERSON_PENALTY: MISSING_PERSON_PENALTY,
    POST_REVEAL_MAX_GUESSES: POST_REVEAL_MAX_GUESSES,
    IMAGE_COUNT: IMAGE_COUNT,
    totalScore: totalScore,
    potentialScore: potentialScore,
    shareMarks: shareMarks,
    personMarks: personMarks,
    buildShareText: buildShareText,
  };
  root.PortraitScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
