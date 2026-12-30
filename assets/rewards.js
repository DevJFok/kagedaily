/* Streak flames and the weekly champion emblem, drawn once for the home page and the leaderboard. */
(function (root) {
  'use strict';
  var FLAME = 'M52 3C58 24 84 36 88 68c4 29-14 49-38 49S9 99 12 72c2-17 12-27 20-35 0 11 3 18 10 21C36 37 41 17 52 3Z';
  // Ember, then blue from a week, then shadow purple from a month.
  function colours(n) {
    if (n >= 30) return { outer: '#6b3fd1', ink: '#f3ead8', name: 'Shadow flame' };
    if (n >= 7) return { outer: '#2f7fe8', ink: '#f3ead8', name: 'Blue flame' };
    return { outer: '#f08a34', ink: '#2a0f02', name: 'Ember' };
  }
  function flame(n, width) {
    var c = colours(n), size = String(n).length > 2 ? 38 : 52;
    return '<svg class="flame" width="' + width + '" height="' + Math.round(width * 1.2) + '" viewBox="0 0 100 120" role="img" aria-label="' + n + ' day streak">'
      + '<path d="' + FLAME + '" fill="' + c.outer + '"/><text x="50" y="98" text-anchor="middle" font-size="' + size
      + '" font-weight="800" fill="' + c.ink + '" font-family="Outfit, system-ui">' + n + '</text></svg>';
  }
  function emblem(width) {
    return '<svg class="emblem" width="' + width + '" height="' + width + '" viewBox="0 0 100 100" role="img" aria-label="Last week’s champion">'
      + '<path d="M50 0 64 30 100 50 64 70 50 100 36 70 0 50 36 30Z" fill="#8d6fe0"/><circle cx="50" cy="50" r="30" fill="#171026" stroke="#d9ccff" stroke-width="4"/>'
      + '<path d="M31 65 27 35l13 11 10-19 10 19 13-11-4 30Z" fill="#d9ccff"/></svg>';
  }
  var api = { flame: flame, emblem: emblem, colours: colours };
  root.KDRewards = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
