/* Word Chain scoring + chain validation against the shared dictionary Set. */
(function (root) {
  'use strict';

  function norm(word) {
    return String(word || '').trim().toLowerCase();
  }

  function isAlphaWord(word) {
    return /^[a-z]+$/.test(word);
  }

  // Dictionary for play = shared /api/words approved Set, minus bans, intersected with
  // Words.isDictionaryWord (WordNet lemmas + simple inflections). That keeps Word Chain
  // on the shared DB while rejecting brands / names / IP tokens that are not English words.
  function isKnownWord(word, approved) {
    var w = norm(word);
    if (!isAlphaWord(w)) return false;
    if (approved && typeof approved.has === 'function' && approved.has(w)) return true;
    return false;
  }

  // Build the play allowlist once after /api/words loads.
  // isDictionaryWord(w) may return a boolean or a Promise<boolean> (Words.isDictionaryWord).
  function buildPlayDictionary(approved, blocked, isDictionaryWord) {
    var words = [];
    if (approved && typeof approved.forEach === 'function') {
      approved.forEach(function (w) { words.push(norm(w)); });
    } else if (Array.isArray(approved)) {
      for (var i = 0; i < approved.length; i++) words.push(norm(approved[i]));
    }

    function keep(w) {
      if (!isAlphaWord(w)) return false;
      if (blocked && typeof blocked.has === 'function' && blocked.has(w)) return false;
      return true;
    }

    if (typeof isDictionaryWord !== 'function') {
      var syncSet = new Set();
      for (var s = 0; s < words.length; s++) {
        if (keep(words[s])) syncSet.add(words[s]);
      }
      return Promise.resolve(syncSet);
    }

    return Promise.all(words.map(function (w) {
      if (!keep(w)) return null;
      return Promise.resolve(isDictionaryWord(w)).then(function (ok) {
        return ok ? w : null;
      });
    })).then(function (list) {
      var out = new Set();
      for (var j = 0; j < list.length; j++) {
        if (list[j]) out.add(list[j]);
      }
      return out;
    });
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

  // Per-word bonuses on top of the base product.
  // Length: +2 for every letter past five. Rarity: +3 for a less common word, +6 for a rare one.
  // Letter: +5 when a later word also starts with today's letter.
  var LENGTH_FREE = 5;
  var LENGTH_STEP = 2;
  var UNCOMMON_BONUS = 3;
  var RARE_BONUS = 6;
  var LETTER_BONUS = 5;

  function wordBonus(word, index, dailyLetter, lists) {
    var w = norm(word);
    var length = Math.max(0, w.length - LENGTH_FREE) * LENGTH_STEP;
    var rarity = 0;
    if (lists && lists.common && !lists.common.has(w)) {
      rarity = lists.familiar && lists.familiar.has(w) ? UNCOMMON_BONUS : RARE_BONUS;
    }
    var letter = index > 0 && dailyLetter && w.charAt(0) === String(dailyLetter).toLowerCase()
      ? LETTER_BONUS : 0;
    return { length: length, rarity: rarity, letter: letter, total: length + rarity + letter };
  }

  function scoreFromChain(chain, dailyLetter, lists) {
    var wordCount = chain && chain.length ? chain.length : 0;
    var avg = averageWordLength(chain);
    var longest = longestWordLength(chain);
    var score = wordCount * avg * longest;
    // Keep a tidy display number (product of 2-decimal avg can still be fractional).
    var bonus = 0;
    for (var i = 0; i < wordCount; i++) bonus += wordBonus(chain[i], i, dailyLetter, lists).total;
    var base = Math.round(score * 100) / 100;
    score = Math.round((score + bonus) * 100) / 100;
    return {
      base: base,
      bonus: bonus,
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
    buildPlayDictionary: buildPlayDictionary,
    validateCandidate: validateCandidate,
    nextRequiredLetter: nextRequiredLetter,
    averageWordLength: averageWordLength,
    longestWordLength: longestWordLength,
    scoreFromChain: scoreFromChain,
    wordBonus: wordBonus,
  };
  root.WordChainScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
