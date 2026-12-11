/* Which First daily pack. Day boundary is America/New_York (same as other Kage Daily games). */
(function (root) {
  'use strict';

  var GAME_TZ = 'America/New_York';
  var ROUNDS = 3;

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

  // Schedule id wins when set in puzzles.json; otherwise hash-rotate packs.
  // Returns { pack, date, scheduled, missing }.
  function resolveDaily(puzzlesApi, dateStr) {
    var date = dateStr || gameDate(new Date());
    var packs = puzzlesApi && puzzlesApi.packs ? puzzlesApi.packs() : [];
    var schedule = puzzlesApi && puzzlesApi.schedule ? puzzlesApi.schedule() : {};
    var scheduledId = schedule && schedule[date] ? String(schedule[date]) : '';
    if (scheduledId) {
      var pinned = puzzlesApi.getPackById ? puzzlesApi.getPackById(scheduledId) : null;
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

  var api = {
    GAME_TZ: GAME_TZ,
    ROUNDS: ROUNDS,
    gameDate: gameDate,
    hashDate: hashDate,
    pickByHash: pickByHash,
    resolveDaily: resolveDaily,
  };
  root.WhichFirstDaily = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
