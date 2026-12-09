/* Portrait daily subject. Day boundary is America/New_York (same as other Kage Daily games). */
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

  function pickByHash(subjects, dateStr) {
    var list = subjects || [];
    if (!list.length) return null;
    return list[hashDate(dateStr) % list.length];
  }

  // Admin/manual schedule wins when that day is set in puzzles.json schedule.
  // Returns { subject, date, scheduled, missing }.
  function resolveDaily(puzzlesApi, dateStr) {
    var date = dateStr || gameDate(new Date());
    var subjects = puzzlesApi && puzzlesApi.subjects ? puzzlesApi.subjects() : [];
    var schedule = puzzlesApi && puzzlesApi.schedule ? puzzlesApi.schedule() : {};
    var scheduledId = schedule && schedule[date] ? String(schedule[date]) : '';
    if (scheduledId) {
      var pinned = puzzlesApi.getById(scheduledId);
      if (pinned) return { subject: pinned, date: date, scheduled: scheduledId, missing: false };
      return { subject: null, date: date, scheduled: scheduledId, missing: true };
    }
    return {
      subject: pickByHash(subjects, date),
      date: date,
      scheduled: '',
      missing: false,
    };
  }

  // Unlimited: random subject, optionally excluding today's daily id.
  function pickUnlimited(puzzlesApi, excludeId) {
    var subjects = puzzlesApi && puzzlesApi.subjects ? puzzlesApi.subjects() : [];
    var pool = subjects.filter(function (s) { return !excludeId || s.id !== excludeId; });
    if (!pool.length) pool = subjects;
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
