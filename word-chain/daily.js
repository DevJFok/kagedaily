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

  // Days picked ahead: date -> [letter, theme]. An admin entry for the same date wins.
  var PLAN = {
    '2026-12-27': ['y', 'food'], // kept: q, x and z went live partway through this day
    '2026-12-28': ['s', 'animal'],
    '2026-12-29': ['m', 'food'],
    '2026-12-30': ['b', 'city'],
    '2026-12-31': ['t', 'color'],
    '2027-01-01': ['c', 'occupation'],
    '2027-01-02': ['q', 'body part'],
    '2027-01-03': ['p', 'plants'],
    '2027-01-04': ['a', 'things in space'],
    '2027-01-05': ['r', 'animal'],
    '2027-01-06': ['x', 'food'],
    '2027-01-07': ['f', 'city'],
    '2027-01-08': ['d', 'color'],
    '2027-01-09': ['z', 'occupation'],
    '2027-01-10': ['w', 'body part'],
    '2027-01-11': ['e', 'plants']
  };

  // Deterministic a–z pick from the calendar day so every player shares the same letter.
  function letterForDate(dateStr) {
    if (PLAN[dateStr]) return PLAN[dateStr][0];
    return LETTERS.charAt(hashDate(dateStr) % LETTERS.length);
  }

  // One theme list for Word Chain and Staircase (staircase/daily.js holds the same list; a test keeps them equal).
  var THEMES = ['animal', 'plants', 'city', 'body part', 'color', 'food', 'occupation', 'things in space',
    'emotion', 'school', 'ocean', 'building', 'music',
    'fruit', 'sport', 'vehicle', 'tree', 'clothing', 'bird', 'country', 'instrument', 'vegetable', 'fish',
    'flower', 'drink', 'furniture', 'insect', 'weather'];

  // Days go through the list in order. Staircase reads the same list half a turn ahead, so the two never match.
  function themeForDate(dateStr) {
    if (PLAN[dateStr]) return PLAN[dateStr][1];
    var n = Math.round((Date.parse(dateStr) - Date.parse('2027-01-12')) / 86400000) || 0;
    return THEMES[((n % THEMES.length) + THEMES.length) % THEMES.length];
  }

  // A private room game gets its own letter and theme. rand is for tests.
  function randomRound(rand) {
    var r = typeof rand === 'function' ? rand : Math.random;
    return { letter: LETTERS.charAt(Math.floor(r() * LETTERS.length)), theme: THEMES[Math.floor(r() * THEMES.length)] };
  }

  // Scheduled themes from the same rows as the letters: { 'YYYY-MM-DD': 'category' }.
  function parseThemes(archiveRows) {
    var out = Object.create(null);
    (archiveRows || []).forEach(function (row) {
      var d = String((row && row[0]) || '').trim();
      var theme = String((row && row[2]) || '').trim().toLowerCase();
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && theme) out[d] = theme;
    });
    return out;
  }

  // Rows from /api/archive?game=word-chain → { 'YYYY-MM-DD': 'letter', ... }.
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
      var letter = String(row[1] || '').trim().toLowerCase();
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && /^[a-z]$/.test(letter)) out[d] = letter;
    }
    return out;
  }

  // Admin-scheduled letter wins when set; otherwise hash pick.
  function resolveDaily(dateStr, remoteSchedule) {
    var date = dateStr || gameDate(new Date());
    var scheduled = remoteSchedule && remoteSchedule[date] ? String(remoteSchedule[date]).toLowerCase() : '';
    if (/^[a-z]$/.test(scheduled)) {
      return { date: date, letter: scheduled, scheduled: scheduled };
    }
    return { date: date, letter: letterForDate(date), scheduled: '' };
  }

  var api = {
    THEMES: THEMES,
    themeForDate: themeForDate,
    randomRound: randomRound,
    parseThemes: parseThemes,
    GAME_TZ: GAME_TZ,
    LETTERS: LETTERS,
    gameDate: gameDate,
    hashDate: hashDate,
    letterForDate: letterForDate,
    parseSchedule: parseSchedule,
    resolveDaily: resolveDaily,
  };
  root.WordChainDaily = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
