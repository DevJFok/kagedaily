/* Staircase daily play. Words come from the shared Entendre word list for today's Staircase category. */
(function (root) {
  'use strict';

  var PLAYED_KEY = 'staircase_played';
  var SCORES_KEY = 'staircase_scores';
  var FILLS_KEY = 'staircase_fills';

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    daily: null,
    fills: {}, // length -> word
    finished: false,
  };

  function say(text) { $('msg').textContent = text || ''; }

  function getJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  function setJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }

  function scoreNow() { return root.StaircaseScoring.scoreForFills(state.fills); }

  function updateScore() { $('score').textContent = String(scoreNow()); }

  function renderStairs() {
    var host = $('stairs');
    host.textContent = '';
    state.daily.lengths.forEach(function (len) {
      var rung = document.createElement('div');
      rung.className = 'rung';
      rung.dataset.len = String(len);
      var word = state.fills[len] || '';
      rung.dataset.filled = word ? '1' : '0';
      var label = document.createElement('div');
      label.className = 'rung-len';
      label.textContent = len;
      var slots = document.createElement('div');
      slots.className = 'slots';
      slots.setAttribute('aria-label', len + ' letter word');
      for (var i = 0; i < len; i++) {
        var slot = document.createElement('div');
        slot.className = 'slot';
        slot.textContent = word ? word.charAt(i) : '';
        slots.appendChild(slot);
      }
      rung.appendChild(label);
      rung.appendChild(slots);
      host.appendChild(rung);
    });
  }

  function persistFills() {
    var all = getJson(FILLS_KEY, {});
    all[state.daily.date] = state.fills;
    setJson(FILLS_KEY, all);
  }

  function markPlayed(score) {
    var played = getJson(PLAYED_KEY, []);
    if (played.indexOf(state.daily.date) < 0) {
      played.push(state.daily.date);
      setJson(PLAYED_KEY, played);
    }
    var scores = getJson(SCORES_KEY, {});
    scores[state.daily.date] = score;
    setJson(SCORES_KEY, scores);
  }

  function tryWord(raw) {
    if (state.finished || !state.daily) return;
    var word = String(raw || '').trim().toLowerCase();
    if (!word) return;
    var len = word.length;
    if (state.daily.lengths.indexOf(len) < 0) {
      say('No ' + len + '-letter rung today.');
      return;
    }
    if (state.fills[len]) {
      say('That rung is already filled.');
      return;
    }
    if (!root.StaircaseScoring.isValidWord(word, state.daily.words, len)) {
      say('Not in this category.');
      if (root.ReviewQueue) root.ReviewQueue.add(word, state.daily.category);
      return;
    }
    state.fills[len] = word;
    persistFills();
    say('');
    updateScore();
    renderStairs();
    $('input').value = '';
    $('input').focus();
  }

  function drawCurve(stats, score) {
    if (!stats || !stats.n) {
      $('beatLine').textContent = stats && stats.n === 0
        ? "You're the first Staircase player today."
        : '';
      return;
    }
    var beat = typeof stats.beat === 'number' ? Math.round(stats.beat * 100) : null;
    $('beatLine').textContent = beat == null
      ? 'Compared with ' + stats.n + ' other scores today.'
      : 'Beat ' + beat + '% of ' + stats.n + ' scores today.';
  }

  function finish() {
    if (state.finished || !state.daily) return;
    state.finished = true;
    $('input').disabled = true;
    $('enter').disabled = true;
    $('finish').disabled = true;
    var total = scoreNow();
    markPlayed(total);
    $('finalTotal').textContent = String(total);
    $('saveNote').textContent = 'Saving…';
    $('end').hidden = false;

    if (root.postScore) {
      root.postScore(state.daily.date, state.daily.category, state.daily.scoreB, total, 'daily', '00001', 'staircase');
      $('saveNote').textContent = 'Score saved.';
    } else {
      $('saveNote').textContent = 'Score kept on this device.';
    }

    if (root.scoreStats) {
      root.scoreStats(state.daily.date, state.daily.category, state.daily.scoreB, total, 'daily', 'staircase')
        .then(function (stats) { drawCurve(stats, total); });
    }
  }

  function share() {
    var total = scoreNow();
    var lines = ['Staircase ' + state.daily.date, root.StaircaseDaily.label(state.daily.category), 'Score: ' + total];
    state.daily.lengths.forEach(function (len) {
      lines.push(len + ': ' + (state.fills[len] ? state.fills[len].toUpperCase() : '—'));
    });
    var text = lines.join('\n');
    if (root.navigator && navigator.share) {
      navigator.share({ text: text }).catch(function () {});
    } else if (root.navigator && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { $('saveNote').textContent = 'Copied.'; }, function () {});
    }
  }

  function entendreExclude(date) {
    var remote = root.EntendreRemote;
    if (!remote || !remote.archive || !remote.archive.length) return null;
    for (var i = 0; i < remote.archive.length; i++) {
      if (remote.archive[i].date === date) return { a: remote.archive[i].a, b: remote.archive[i].b };
    }
    return null;
  }

  function start() {
    var date = root.StaircaseDaily.gameDate(new Date());
    var daily = root.StaircaseDaily.pickDaily(root.EntendreRemote.curated, date, entendreExclude(date));
    if (!daily) {
      $('loading').textContent = 'No category has enough word lengths yet.';
      return;
    }
    state.daily = daily;
    var saved = getJson(FILLS_KEY, {});
    state.fills = saved[date] && typeof saved[date] === 'object' ? saved[date] : {};
    var already = getJson(PLAYED_KEY, []).indexOf(date) >= 0;
    $('loading').hidden = true;
    $('game').hidden = false;
    $('category').textContent = root.StaircaseDaily.label(daily.category);
    updateScore();
    renderStairs();
    if (already) {
      state.finished = true;
      $('input').disabled = true;
      $('enter').disabled = true;
      $('finish').disabled = true;
      say('Already finished today. Your fills are still here.');
    } else {
      $('input').focus();
    }
  }

  $('enter').onclick = function () { tryWord($('input').value); };
  $('input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); tryWord($('input').value); }
  });
  $('finish').onclick = finish;
  $('closeEnd').onclick = function () { $('end').hidden = true; };
  $('homeEnd').onclick = function () { root.location.href = '../'; };
  $('share').onclick = share;

  var ready = root.EntendreReady || Promise.resolve();
  ready.then(start, function () {
    $('loading').textContent = 'Could not load the word list.';
  });
})(typeof window !== 'undefined' ? window : globalThis);
