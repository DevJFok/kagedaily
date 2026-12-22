/* MadeHere daily pack. Day boundary is America/New_York. */
(function (root) {
  'use strict';

  var GAME_TZ = 'America/New_York';
  var ROUNDS = 5;

  function gameDate(d) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: GAME_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d || new Date());
  }

  function hashDate(dateStr) {
    var h = 2166136261;
    var s = String(dateStr);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function dailyPool(products) {
    return (products || []).filter(function (p) { return !p.practiceOnly; });
  }

  function practicePool(products) {
    return (products || []).slice();
  }

  function pickDaily(products, dateStr) {
    var pool = dailyPool(products);
    var n = Math.min(ROUNDS, pool.length);
    var rand = mulberry32(hashDate(dateStr || gameDate()));
    var idx = pool.map(function (_, i) { return i; });
    for (var i = idx.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = idx[i];
      idx[i] = idx[j];
      idx[j] = tmp;
    }
    return idx.slice(0, n).map(function (i) { return pool[i]; });
  }

  function pickPractice(products, count, seed) {
    var pool = practicePool(products);
    var n = Math.min(count || ROUNDS, pool.length);
    var rand = mulberry32((seed >>> 0) || (Date.now() >>> 0));
    var idx = pool.map(function (_, i) { return i; });
    for (var i = idx.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = idx[i];
      idx[i] = idx[j];
      idx[j] = tmp;
    }
    return idx.slice(0, n).map(function (k) { return pool[k]; });
  }

  function shiftDate(dateStr, days) {
    var d = new Date(dateStr + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function nextStreak(prev, today) {
    var last = prev && prev.lastDate;
    var count = (prev && prev.count) || 0;
    if (last === today) return { count: count || 1, lastDate: today };
    if (last && shiftDate(last, 1) === today) return { count: count + 1, lastDate: today };
    return { count: 1, lastDate: today };
  }

  var api = {
    GAME_TZ: GAME_TZ,
    ROUNDS: ROUNDS,
    gameDate: gameDate,
    hashDate: hashDate,
    dailyPool: dailyPool,
    practicePool: practicePool,
    pickDaily: pickDaily,
    pickPractice: pickPractice,
    shiftDate: shiftDate,
    nextStreak: nextStreak,
  };
  root.MadeHereDaily = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
