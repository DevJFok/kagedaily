/* Word Chain daily letter. Day boundary is America/New_York (same as other Kage Daily games). */
(function (root) {
  'use strict';

  var GAME_TZ = 'America/New_York';
  var LETTERS = 'abcdefghijklmnopqrstuvwxyz';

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

  // Deterministic a–z pick from the calendar day so every player shares the same letter.
  function letterForDate(dateStr) {
    return LETTERS.charAt(hashDate(dateStr) % LETTERS.length);
  }

  function resolveDaily(dateStr) {
    var date = dateStr || gameDate(new Date());
    return { date: date, letter: letterForDate(date) };
  }

  var api = {
    GAME_TZ: GAME_TZ,
    LETTERS: LETTERS,
    gameDate: gameDate,
    hashDate: hashDate,
    letterForDate: letterForDate,
    resolveDaily: resolveDaily,
  };
  root.WordChainDaily = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
