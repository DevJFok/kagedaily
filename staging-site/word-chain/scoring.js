/* Word Chain scoring + chain validation against the shared dictionary Set. */
(function (root) {
  'use strict';

  function norm(word) {
    return String(word || '').trim().toLowerCase();
  }

  function isAlphaWord(word) {
    return /^[a-z]+$/.test(word);
  }

  // Dictionary = approved Set from /api/words (EntendreRemote.approved), optionally
  // with Words.isDictionaryWord already wrapped by remote.js.
  function isKnownWord(word, approved) {
    var w = norm(word);
    if (!isAlphaWord(w)) return false;
    if (approved && typeof approved.has === 'function' && approved.has(w)) return true;
    return false;
  }

  // requiredStart: daily letter for the first word, else last letter of previous accepted word.
  // used: Set of words already accepted in this run.
  function validateCandidate(raw, requiredStart, used, approved) {
    var word = norm(raw);
    if (!word) return { ok: false, reason: 'empty', message: 'Type a word.' };
    if (!isAlphaWord(word)) {
      return { ok: false, reason: 'letters', message: 'Letters only (a–z).' };
    }
    if (used && used.has(word)) {
      return { ok: false, reason: 'duplicate', message: 'Already used this run.' };
    }
    var need = String(requiredStart || '').toLowerCase();
    if (need && word.charAt(0) !== need) {
      return {
        ok: false,
        reason: 'chain',
        message: 'Must start with “' + need.toUpperCase() + '”.',
      };
    }
    if (!isKnownWord(word, approved)) {
      return { ok: false, reason: 'unknown', message: 'Not in the word list.' };
    }
    return { ok: true, word: word };
  }

  function nextRequiredLetter(chain, dailyLetter) {
    if (!chain || !chain.length) return String(dailyLetter || '').toLowerCase();
    var last = String(chain[chain.length - 1] || '');
    return last.charAt(last.length - 1).toLowerCase();
  }

  // Average length rounded to 2 decimals; that rounded value is used in the product.
  function averageWordLength(chain) {
    if (!chain || !chain.length) return 0;
    var sum = 0;
    for (var i = 0; i < chain.length; i++) sum += String(chain[i]).length;
    return Math.round((sum / chain.length) * 100) / 100;
  }

  function longestWordLength(chain) {
    if (!chain || !chain.length) return 0;
    var max = 0;
    for (var i = 0; i < chain.length; i++) {
      var n = String(chain[i]).length;
      if (n > max) max = n;
    }
    return max;
  }

  function scoreFromChain(chain) {
    var wordCount = chain && chain.length ? chain.length : 0;
    var avg = averageWordLength(chain);
    var longest = longestWordLength(chain);
    var score = wordCount * avg * longest;
    // Keep a tidy display number (product of 2-decimal avg can still be fractional).
    score = Math.round(score * 100) / 100;
    return {
      wordCount: wordCount,
      averageWordLength: avg,
      longestWordLength: longest,
      score: score,
    };
  }

  var api = {
    norm: norm,
    isAlphaWord: isAlphaWord,
    isKnownWord: isKnownWord,
    validateCandidate: validateCandidate,
    nextRequiredLetter: nextRequiredLetter,
    averageWordLength: averageWordLength,
    longestWordLength: longestWordLength,
    scoreFromChain: scoreFromChain,
  };
  root.WordChainScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
