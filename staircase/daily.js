/* Staircase daily category. Separate from Entendre's archive pair: pick one playable category
 * from the shared word list by hashing the game date (America/New_York). Prefer categories that
 * are not Entendre's A or B for that day when the archive is available. */
(function (root) {
  'use strict';

  var GAME_TZ = 'America/New_York';
  var MIN_RUNGS = 3;
  var MAX_LEN = 12;
  var MIN_LEN = 3;
  // Stored as category_b on score docs so Staircase stats paths stay distinct from Entendre.
  var SCORE_B = 'staircase';

  function gameDate(d) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: GAME_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d || new Date());
  }

  function hashDate(dateStr) {
    var h = 0;
    for (var i = 0; i < dateStr.length; i++) h = ((h << 5) - h + dateStr.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  // Only lengths that have at least one playable word (a–z, in range). Never invent
  // empty rungs for gaps — e.g. words of length 3,4,6 → [3,4,6], not [3,4,5,6].
  function lengthsFor(words) {
    var have = {};
    var list = words && typeof words.forEach === 'function' ? words : [];
    list.forEach(function (raw) {
      var w = String(raw || '').trim().toLowerCase();
      if (!/^[a-z]+$/.test(w)) return;
      var n = w.length;
      if (n >= MIN_LEN && n <= MAX_LEN) have[n] = true;
    });
    return Object.keys(have).map(Number).sort(function (a, b) { return a - b; });
  }

  function playableCategories(curated) {
    var out = [];
    Object.keys(curated || {}).forEach(function (cat) {
      var set = curated[cat];
      if (!set || !set.size) return;
      var lengths = lengthsFor(set);
      if (lengths.length >= MIN_RUNGS) out.push({ name: cat, lengths: lengths, words: set });
    });
    out.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    return out;
  }

  // exclude: optional { a, b } from Entendre's archive for the same date.
  function pickDaily(curated, dateStr, exclude) {
    var all = playableCategories(curated);
    if (!all.length) return null;
    var preferred = all.filter(function (c) {
      return !exclude || (c.name !== exclude.a && c.name !== exclude.b);
    });
    var pool = preferred.length ? preferred : all;
    var pick = pool[hashDate(dateStr) % pool.length];
    return {
      date: dateStr,
      category: pick.name,
      lengths: pick.lengths,
      words: pick.words,
      scoreB: SCORE_B,
    };
  }

  function label(cat) {
    return String(cat || '').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  var api = {
    SCORE_B: SCORE_B, gameDate: gameDate, hashDate: hashDate, lengthsFor: lengthsFor,
    playableCategories: playableCategories, pickDaily: pickDaily, label: label,
  };
  root.StaircaseDaily = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
