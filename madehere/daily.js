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

  function dailyIds(products) {
    var ids = {};
    dailyPool(products).forEach(function (p) { if (p && p.id) ids[p.id] = p; });
    return ids;
  }

  // Rows from /api/archive?game=madehere → { 'YYYY-MM-DD': ['id', ...], ... }.
  // A day's puzzle is five product ids. MadeHere has no categories or packs.
  function parseSchedule(archiveRows) {
    var out = Object.create(null);
    if (!archiveRows || !archiveRows.length) return out;
    var start = 0;
    var header = archiveRows[0];
    if (header && String(header[0]).toLowerCase() === 'date') start = 1;
    for (var i = start; i < archiveRows.length; i++) {
      var row = archiveRows[i];
      if (!row || row.length < 2) continue;
      var d = String(row[0] || '').trim();
      var ids = String(row[1] || '').split(',').map(function (id) { return id.trim(); }).filter(Boolean);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && ids.length) out[d] = ids;
    }
    return out;
  }

  function productsFromIds(products, ids) {
    if (!ids || ids.length !== ROUNDS) return null;
    var byId = dailyIds(products);
    var seen = {};
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (!byId[id] || seen[id]) return null;
      seen[id] = true;
      out.push(byId[id]);
    }
    return out;
  }

  // Admin schedule wins when it names five known daily products. Otherwise the date hash pick.
  function resolveDaily(products, dateStr, remoteSchedule) {
    var date = dateStr || gameDate();
    var scheduled = remoteSchedule && remoteSchedule[date] ? remoteSchedule[date] : null;
    if (scheduled) {
      var picked = productsFromIds(products, scheduled);
      if (picked) return { products: picked, date: date, scheduled: true, missing: false };
      return { products: pickDaily(products, date), date: date, scheduled: true, missing: true };
    }
    return { products: pickDaily(products, date), date: date, scheduled: false, missing: false };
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
    parseSchedule: parseSchedule,
    productsFromIds: productsFromIds,
    resolveDaily: resolveDaily,
    pickPractice: pickPractice,
    shiftDate: shiftDate,
    nextStreak: nextStreak,
  };
  root.MadeHereDaily = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
