/* Which First daily pack. Day boundary is America/New_York (same as other Kage Daily games). */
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
    var h = 0;
    for (var i = 0; i < String(dateStr).length; i++) {
      h = ((h << 5) - h + dateStr.charCodeAt(i)) | 0;
    }
    return Math.abs(h);
  }

  function pickByHash(packs, dateStr) {
    var list = packs || [];
    if (!list.length) return null;
    return list[hashDate(dateStr) % list.length];
  }

  // Spreads nearby strings far apart, unlike hashDate.
  function mix(text) {
    var h = 2166136261;
    for (var i = 0; i < String(text).length; i++) {
      h ^= String(text).charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= h >>> 15;
    h = Math.imul(h, 2246822519);
    return (h ^ (h >>> 13)) >>> 0;
  }

  // Each pack comes round once before any repeats.
  function pickByDay(packs, dateStr) {
    var list = packs || [];
    if (!list.length) return null;
    var day = Math.floor(Date.parse(dateStr + 'T00:00:00Z') / 86400000);
    return list[((day % list.length) + list.length) % list.length];
  }

  // Puts each pair's two pictures on the left or right, the same for everyone with the same seed.
  // The earlier one is never on the same side all five rounds.
  function arrange(pack, seed) {
    if (!pack) return pack;
    var sides = pack.pairs.map(function (pair) { return mix(seed + '|' + pair.id) & 1; });
    var earlierLeft = pack.pairs.map(function (pair, i) {
      var left = sides[i] ? pair.b : pair.a;
      var right = sides[i] ? pair.a : pair.b;
      return String(left.date || left.year) < String(right.date || right.year);
    });
    if (earlierLeft.every(function (v) { return v === earlierLeft[0]; })) {
      var flip = mix(seed + '|flip') % pack.pairs.length;
      sides[flip] = sides[flip] ? 0 : 1;
    }
    var pairs = pack.pairs.map(function (pair, i) {
      return sides[i] ? { id: pair.id, a: pair.b, b: pair.a } : { id: pair.id, a: pair.a, b: pair.b };
    });
    return Object.assign({}, pack, { pairs: pairs });
  }

  // Rows from /api/archive?game=which-first → { 'YYYY-MM-DD': 'pack_id', ... }.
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
      var packId = String(row[1] || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && packId) out[d] = packId;
    }
    return out;
  }

  // Admin Firestore schedule (remote) wins over puzzles.json, which wins over hash-rotate.
  // Returns { pack, date, scheduled, missing }.
  function resolveDaily(puzzlesApi, dateStr, remoteSchedule) {
    var date = dateStr || gameDate(new Date());
    var packs = puzzlesApi && puzzlesApi.packs ? puzzlesApi.packs() : [];
    var local = puzzlesApi && puzzlesApi.schedule ? puzzlesApi.schedule() : {};
    var schedule = Object.assign({}, local || {}, remoteSchedule || {});
    var scheduledId = schedule && schedule[date] ? String(schedule[date]) : '';
    if (scheduledId) {
      var pinned = puzzlesApi.getPackById ? puzzlesApi.getPackById(scheduledId) : null;
      if (pinned) return { pack: pinned, date: date, scheduled: scheduledId, missing: false };
      return { pack: null, date: date, scheduled: scheduledId, missing: true };
    }
    return {
      pack: pickByDay(packs, date),
      date: date,
      scheduled: '',
      missing: false,
    };
  }

  var api = {
    GAME_TZ: GAME_TZ,
    ROUNDS: ROUNDS,
    gameDate: gameDate,
    hashDate: hashDate,
    pickByHash: pickByHash,
    pickByDay: pickByDay,
    mix: mix,
    arrange: arrange,
    parseSchedule: parseSchedule,
    resolveDaily: resolveDaily,
  };
  root.WhichFirstDaily = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
