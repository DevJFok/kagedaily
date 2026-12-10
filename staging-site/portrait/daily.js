/* Portrait daily pack. Day boundary is America/New_York (same as other Kage Daily games). */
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

  // Admin/manual schedule wins when that day is set in puzzles.json schedule.
  // Returns { pack, date, scheduled, missing }.
  function resolveDaily(puzzlesApi, dateStr) {
    var date = dateStr || gameDate(new Date());
    var packs = puzzlesApi && puzzlesApi.packs ? puzzlesApi.packs() : [];
    var schedule = puzzlesApi && puzzlesApi.schedule ? puzzlesApi.schedule() : {};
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
    resolveDaily: resolveDaily,
    pickUnlimited: pickUnlimited,
  };
  root.PortraitDaily = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
