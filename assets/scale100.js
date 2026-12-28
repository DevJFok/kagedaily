/* Every game now scores out of 100. Scores this browser kept from before are converted once; scores saved
 * to an account are converted when shown, if they are from before the change. */
(function (root) {
  'use strict';
  var SINCE = '2026-12-28'; // first day scored out of 100. Set this to the release day when releasing.
  var OLD = { madehere: 200, staircase: 100, 'word-chain': 900, orderup: 420 };
  var KEYS = { madehere: 'madehere_scores', staircase: 'staircase_scores', 'word-chain': 'word_chain_scores', orderup: 'orderup_scores' };

  function convert(game, v) {
    if (typeof v !== 'number' || !OLD[game]) return v;
    if (game === 'madehere' && v > 200) v = v * 200 / 26200; // the first MadeHere scale
    return Math.min(100, Math.round(v * 100 / OLD[game]));
  }

  function migrate(storage) {
    try {
      if (storage.getItem('kd_scale100')) return;
      Object.keys(KEYS).forEach(function (game) {
        var all = JSON.parse(storage.getItem(KEYS[game]) || 'null');
        if (!all) return;
        Object.keys(all).forEach(function (date) { all[date] = convert(game, all[date]); });
        storage.setItem(KEYS[game], JSON.stringify(all));
      });
      var high = JSON.parse(storage.getItem('madehere_high') || 'null');
      if (typeof high === 'number') storage.setItem('madehere_high', JSON.stringify(convert('madehere', high)));
      storage.setItem('kd_scale100', '1');
    } catch (e) { /* private mode: nothing is kept anyway */ }
  }

  var api = { SINCE: SINCE, convert: convert, migrate: migrate };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.KDScale = api;
  try { migrate(root.localStorage); } catch (e) { /* storage blocked */ }
})(typeof window !== 'undefined' ? window : globalThis);
