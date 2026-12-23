/* Gallery daily pack. Day boundary is America/New_York (same as other Kage Daily games). */
(function (root) {
  'use strict';

  var GAME_TZ = 'America/New_York';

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

  // Rows from /api/archive?game=gallery → { 'YYYY-MM-DD': 'pack_id', ... }.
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

  // Admin Firestore schedule (remote) wins over puzzles.json, which wins over hash pick.
  // Returns { pack, date, scheduled, missing }.
  function resolveDaily(puzzlesApi, dateStr, remoteSchedule) {
    var date = dateStr || gameDate(new Date());
    var packs = puzzlesApi && puzzlesApi.packs ? puzzlesApi.packs() : [];
    var local = puzzlesApi && puzzlesApi.schedule ? puzzlesApi.schedule() : {};
    var schedule = Object.assign({}, local || {}, remoteSchedule || {});
    var scheduledId = schedule && schedule[date] ? String(schedule[date]) : '';
    if (scheduledId) {
      var pinned = puzzlesApi.getPackById
        ? puzzlesApi.getPackById(scheduledId)
        : null;
      if (pinned) return { pack: pinned, date: date, scheduled: scheduledId, missing: false };
      return { pack: null, date: date, scheduled: scheduledId, missing: true };
    }
    return {
      pack: pickByHash(packs, date),
      date: date,
      scheduled: '',
      missing: false,
    };
  }

  // Unlimited: random pack, optionally excluding today's daily id.
  function pickUnlimited(puzzlesApi, excludeId) {
    var packs = puzzlesApi && puzzlesApi.packs ? puzzlesApi.packs() : [];
    var pool = packs.filter(function (p) { return !excludeId || p.id !== excludeId; });
    if (!pool.length) pool = packs;
    if (!pool.length) return null;
    var i = Math.floor(Math.random() * pool.length);
    return pool[i];
  }

  var api = {
    GAME_TZ: GAME_TZ,
    gameDate: gameDate,
    hashDate: hashDate,
    pickByHash: pickByHash,
    parseSchedule: parseSchedule,
    resolveDaily: resolveDaily,
    pickUnlimited: pickUnlimited,
  };
  root.GalleryDaily = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
