/* Numbers for the results popups, from the scores and played days this browser keeps. */
(function (root) {
  'use strict';
  // Days in a row ending on date.
  function streak(played, date) {
    var days = Array.isArray(played) ? played : [];
    var t = Date.parse(date + 'T12:00:00Z'), n = 0;
    while (days.indexOf(new Date(t - n * 86400000).toISOString().slice(0, 10)) >= 0) n++;
    return n;
  }
  function best(scores, now) {
    var all = Object.keys(scores || {}).map(function (k) { return Number(scores[k]) || 0; });
    return Math.max.apply(null, all.concat([Number(now) || 0]));
  }
  var api = { streak: streak, best: best };
  root.KDPopups = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
