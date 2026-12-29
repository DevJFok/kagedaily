/* Which look the site wears today. Loaded in <head> so the right colours are there on first paint.
   The base ninja look runs all year; a season lays over it between two dates (New York, like the daily puzzles).
   Staging only: a preview switch can force either look. */
(function (root) {
  'use strict';
  var SEASONS = [{ id: 'xmas', from: '12-01', to: '01-01' }];
  var PREVIEW_KEY = 'kd_look_preview';

  function seasonFor(day) {
    var md = String(day).slice(5);
    for (var i = 0; i < SEASONS.length; i++) {
      var s = SEASONS[i];
      var on = s.from <= s.to ? md >= s.from && md <= s.to : md >= s.from || md <= s.to;
      if (on) return s.id;
    }
    return 'base';
  }

  // Anything that is not the live site may preview a look.
  function canPreview(host) {
    return /^(localhost$|127\.0\.0\.1$|staging\.)/.test(host || '');
  }

  var api = { seasonFor: seasonFor, canPreview: canPreview, PREVIEW_KEY: PREVIEW_KEY };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  var look = seasonFor(today);
  if (canPreview(root.location.hostname)) {
    var asked = /[?&]look=(xmas|base|auto)\b/.exec(root.location.search);
    try {
      if (asked) {
        if (asked[1] === 'auto') root.localStorage.removeItem(PREVIEW_KEY);
        else root.localStorage.setItem(PREVIEW_KEY, asked[1]);
      }
      var kept = root.localStorage.getItem(PREVIEW_KEY);
      if (kept === 'xmas' || kept === 'base') look = kept;
    } catch (e) { if (asked && asked[1] !== 'auto') look = asked[1]; }
  }
  root.document.documentElement.setAttribute('data-look', look);
  api.look = look;
  root.KDSeason = api;
})(typeof window !== 'undefined' ? window : globalThis);
