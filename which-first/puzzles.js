/* Which First puzzle packs. Loads puzzles.json and the picture credits. */
(function (root) {
  'use strict';

  var data = { packs: [], schedule: {} };
  var credits = {};

  function credit(src) { return credits[src] || null; }

  function packs() {
    return (data && data.packs) || [];
  }

  function schedule() {
    return (data && data.schedule) || {};
  }

  function getPackById(id) {
    var want = String(id || '');
    var list = packs();
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === want) return list[i];
    }
    return null;
  }

  function load() {
    fetch('images/credits.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (json) { credits = json || {}; })
      .catch(function () {});
    return fetch('puzzles.json', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('puzzles.json ' + r.status);
        return r.json();
      })
      .then(function (json) {
        if (json && json.packs && json.packs.length) data = json;
        return api;
      })
      .catch(function () {
        return api;
      });
  }

  var api = {
    load: load,
    packs: packs,
    schedule: schedule,
    getPackById: getPackById,
    credit: credit,
  };
  root.WhichFirstPuzzles = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
