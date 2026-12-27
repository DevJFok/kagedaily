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

  // Average length rounded to 2 decimals, for display.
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
  // "Uncommon" and "rare" come from the same wordfreq lists Staircase uses; 1 and 2 letter words are common.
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
    if (w.length >= 3 && lists && lists.common && !lists.common.has(w)) {
      rarity = lists.familiar && lists.familiar.has(w) ? UNCOMMON_BONUS : RARE_BONUS;
    }
    var letter = index > 0 && dailyLetter && w.charAt(0) === String(dailyLetter).toLowerCase()
      ? LETTER_BONUS : 0;
    return { length: length, rarity: rarity, letter: letter, total: length + rarity + letter };
  }

  // Whether a word belongs to the theme. has(word) says if the word list files it under the category;
  // a simple plural counts too.
  function isThemed(word, has) {
    var w = norm(word);
    if (!w || typeof has !== 'function') return false;
    return !!(has(w) || (w.length > 3 && w.slice(-1) === 's' && has(w.slice(0, -1)))
      || (w.length > 4 && w.slice(-2) === 'es' && has(w.slice(0, -2))));
  }

  // themed(word) is optional. A themed word's share of the score (its letters x longest, plus its bonuses)
  // counts a second time.
  function scoreFromChain(chain, dailyLetter, lists, themed) {
    var wordCount = chain && chain.length ? chain.length : 0;
    var avg = averageWordLength(chain);
    var longest = longestWordLength(chain);
    // Words x average length is the number of letters, so this is always a whole number.
    var letters = 0;
    for (var n = 0; n < wordCount; n++) letters += String(chain[n]).length;
    var base = letters * longest;
    var bonus = 0;
    for (var i = 0; i < wordCount; i++) bonus += wordBonus(chain[i], i, dailyLetter, lists).total;
    var themeBonus = 0, themeCount = 0;
    for (var t = 0; t < wordCount && themed; t++) {
      if (!themed(chain[t])) continue;
      themeCount++;
      themeBonus += String(chain[t]).length * longest + wordBonus(chain[t], t, dailyLetter, lists).total;
    }
    var score = base + bonus + themeBonus;
    return {
      base: base,
      bonus: bonus,
      themeBonus: themeBonus,
      themeCount: themeCount,
      wordCount: wordCount,
      averageWordLength: avg,
      longestWordLength: longest,
      score: score,
    };
  }

  // Words by length for the results and share text: up to 5 letters, 6-7, and 8 or more.
  function lengthCounts(chain) {
    var out = { short: 0, mid: 0, long: 0 };
    (chain || []).forEach(function (w) {
      var n = String(w).length;
      out[n >= 8 ? 'long' : (n >= 6 ? 'mid' : 'short')] += 1;
    });
    return out;
  }

  function shareText(o) {
    var c = lengthCounts(o.chain);
    var words = o.chain.length;
    return ['Word Chain · ' + o.dateLabel, '⬜ ' + c.short + ' · 🟨 ' + c.mid + ' · 🟩 ' + c.long,
      o.score + ' pts · ' + words + (words === 1 ? ' word' : ' words') + ' · longest ' + o.longest, o.url].join('\n');
  }

  var api = {
    lengthCounts: lengthCounts,
    shareText: shareText,
    norm: norm,
    isAlphaWord: isAlphaWord,
    isKnownWord: isKnownWord,
    buildPlayDictionary: buildPlayDictionary,
    validateCandidate: validateCandidate,
    nextRequiredLetter: nextRequiredLetter,
    averageWordLength: averageWordLength,
    longestWordLength: longestWordLength,
    scoreFromChain: scoreFromChain,
    isThemed: isThemed,
    wordBonus: wordBonus,
  };
  root.WordChainScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
