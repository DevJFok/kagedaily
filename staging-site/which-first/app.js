/* Which First daily play — 5 rounds; tap which image came first. */
(function (root) {
  'use strict';

  var PLAYED_KEY = 'which_first_played';
  var SCORES_KEY = 'which_first_scores';
  var PROGRESS_KEY = 'which_first_progress';
  var SITE_URL = 'https://staging.kagedaily.com/which-first/';
  // Staging testing: allow unlimited replays of the same day.
  var ALLOW_REPLAY = true;
  var ROOM_ROUND_MS = 30 * 60 * 1000;

  var $ = function (id) { return document.getElementById(id); };
  var roomCode = null;
  var remoteSchedule = Object.create(null);
  var state = {
    pack: null,
    date: '',
    round: 0,
    results: [],
    finished: false,
    locked: false,
    pendingAdvance: false,
  };

  function loadSchedule() {
    var day = root.WhichFirstDaily.gameDate(new Date());
    var url = '/api/archive?game=which-first&day=' + encodeURIComponent(day);
    return fetch(url, { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('schedule ' + r.status);
        return r.json();
      })
      .then(function (j) {
        remoteSchedule = root.WhichFirstDaily.parseSchedule(j.archiveRows || []);
        return remoteSchedule;
      })
      .catch(function () {
        remoteSchedule = remoteSchedule || Object.create(null);
        return remoteSchedule;
      });
  }

  function getJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  function setJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }

  function showScreen(id) {
    ['home', 'play'].forEach(function (name) {
      var el = $(name);
      if (el) el.hidden = name !== id;
    });
  }

  function currentPair() {
    if (!state.pack || !state.pack.pairs) return null;
    return state.pack.pairs[state.round] || null;
  }

  function scoreNow() {
    return root.WhichFirstScoring.scoreFromResults(state.results);
  }

  function updateLiveScore() {
    var s = scoreNow();
    $('score-live').textContent = String(s.score);
  }

  function markPlayed(score) {
    var date = state.date;
    if (!date) return;
    var played = getJson(PLAYED_KEY, []);
    if (played.indexOf(date) < 0) {
      played.push(date);
      setJson(PLAYED_KEY, played);
    }
    var scores = getJson(SCORES_KEY, {});
    var prev = scores[date];
    if (typeof prev !== 'number' || score > prev) scores[date] = score;
    setJson(SCORES_KEY, scores);
  }

  function clearDay() {
    var date = state.date;
    if (!date) return;
    setJson(PLAYED_KEY, getJson(PLAYED_KEY, []).filter(function (d) { return d !== date; }));
    var scores = getJson(SCORES_KEY, {});
    delete scores[date];
    setJson(SCORES_KEY, scores);
    var progress = getJson(PROGRESS_KEY, {});
    delete progress[date];
    setJson(PROGRESS_KEY, progress);
  }

  function saveProgress() {
    if (roomCode || !state.date) return;
    var progress = getJson(PROGRESS_KEY, {});
    progress[state.date] = {
      packId: state.pack && state.pack.id,
      round: state.round,
      results: state.results,
      finished: state.finished,
    };
    setJson(PROGRESS_KEY, progress);
  }

  function bestScore() {
    var scores = getJson(SCORES_KEY, {});
    var best = null;
    Object.keys(scores).forEach(function (d) {
      var n = Number(scores[d]);
      if (!isFinite(n)) return;
      if (best === null || n > best) best = n;
    });
    return best;
  }

  function packTheme(pack) {
    if (!pack) return '';
    return String(pack.theme || pack.title || '').trim();
  }

  function setThemeLabels(pack) {
    var theme = packTheme(pack);
    var playEl = $('theme-label');
    var homeEl = $('home-theme');
    if (playEl) {
      if (theme) {
        playEl.textContent = theme;
        playEl.hidden = false;
      } else {
        playEl.textContent = '';
        playEl.hidden = true;
      }
    }
    if (homeEl) {
      if (theme) {
        homeEl.textContent = 'Today’s theme: ' + theme;
        homeEl.hidden = false;
      } else {
        homeEl.textContent = '';
        homeEl.hidden = true;
      }
    }
  }

  function renderHome() {
    var best = bestScore();
    $('home-best').textContent = best === null ? '—' : String(best);
    var resolved = root.WhichFirstDaily.resolveDaily(root.WhichFirstPuzzles, null, remoteSchedule);
    setThemeLabels(resolved && resolved.pack);
    showScreen('home');
  }

  function setChoiceEnabled(on) {
    $('shot-a').disabled = !on;
    $('shot-b').disabled = !on;
  }

  function clearChoiceMarks() {
    ['shot-a', 'shot-b'].forEach(function (id) {
      $(id).classList.remove('is-selected', 'is-correct', 'is-wrong');
    });
  }

  function renderRound() {
    var pair = currentPair();
    var total = root.WhichFirstScoring.ROUNDS;
    if (!pair) return;
    setThemeLabels(state.pack);
    $('round-tag').textContent = 'Round ' + (state.round + 1) + ' / ' + total;
    $('img-a').src = pair.a.src;
    $('img-a').alt = pair.a.caption || 'Image A';
    $('cap-a').textContent = pair.a.caption || '';
    $('img-b').src = pair.b.src;
    $('img-b').alt = pair.b.caption || 'Image B';
    $('cap-b').textContent = pair.b.caption || '';
    clearChoiceMarks();
    setChoiceEnabled(true);
    state.locked = false;
    state.pendingAdvance = false;
    updateLiveScore();
    showScreen('play');
  }

  function buildReveal() {
    var list = $('revealList');
    list.innerHTML = '';
    (state.pack.pairs || []).forEach(function (pair, i) {
      var li = document.createElement('li');
      var result = state.results[i];
      var mark = result && result.correct ? '✓' : '✗';
      var pts = root.WhichFirstScoring.pointsForRound(i);
      var ptsNote = result && result.correct ? ('+' + pts) : ('0/' + pts);
      var line = root.WhichFirstScoring.revealLine(pair);
      li.innerHTML = '<strong>R' + (i + 1) + ' ' + mark + ' ' + ptsNote + '</strong> — ' + line;
      list.appendChild(li);
    });
  }

  function shareText(summary) {
    var glyphs = state.results.map(function (r) { return r.correct ? '🟩' : '🟥'; }).join('');
    return 'Which First ' + state.date + '\n' + glyphs + '\n' + summary.score + '/' + summary.maxScore + '\n' + SITE_URL;
  }

  // Score API categories: lowercase words only (same rules as Entendre/Staircase).
  function scoreCategory(raw, fallback) {
    var s = String(raw || '').toLowerCase().replace(/[^a-z]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^[a-z]+( [a-z]+)*$/.test(s)) return s;
    return fallback;
  }

  function finish() {
    state.finished = true;
    state.locked = true;
    setChoiceEnabled(false);
    var summary = scoreNow();
    updateLiveScore();
    if (!roomCode) {
      markPlayed(summary.score);
      saveProgress();
    }
    $('endTitle').textContent = summary.correct === summary.total ? 'Perfect!' : 'Results';
    $('finalTotal').textContent = String(summary.score);
    $('endMeta').textContent = summary.correct + ' of ' + summary.total + ' correct';
    buildReveal();
    if (roomCode) {
      $('saveNote').textContent = 'Private room round — score shared with the room.';
      $('againEnd').hidden = true;
      if ($('privateRoomEnd')) $('privateRoomEnd').hidden = true;
      $('end').hidden = false;
      if (root.WhichFirstRooms) root.WhichFirstRooms.finished(summary.score, {});
      return;
    }
    try {
      // Posts the multiplied total (base × round multipliers) for leaderboard compatibility.
      var theme = scoreCategory(state.pack && state.pack.theme, 'which first');
      if (root.postScore) {
        root.postScore(state.date, theme, 'which first', summary.score, 'daily', '00001', 'which-first');
      }
    } catch (e) { /* never stops the results card */ }
    $('saveNote').textContent = root.postScore ? 'Score saved.' : 'Score kept on this device.';
    $('againEnd').hidden = !ALLOW_REPLAY;
    if ($('privateRoomEnd')) $('privateRoomEnd').hidden = false;
    $('end').hidden = false;
  }

  function showRoundResult(pair, ok, expected) {
    var title = $('roundResultTitle');
    title.textContent = ok ? 'Correct' : 'Not quite';
    title.classList.remove('ok', 'bad');
    title.classList.add(ok ? 'ok' : 'bad');
    var pts = root.WhichFirstScoring.pointsForRound(state.round);
    $('roundResultStatus').textContent = ok
      ? ('You picked the earlier moment. +' + pts)
      : ('The earlier image was ' + (expected === 'a' ? 'A' : 'B') + '. +0');

    var list = $('dateReveal');
    list.innerHTML = '';
    [
      { side: 'a', img: pair.a },
      { side: 'b', img: pair.b },
    ].forEach(function (entry) {
      var li = document.createElement('li');
      if (entry.side === expected) li.classList.add('is-first');
      var dateText = root.WhichFirstScoring.formatDisplayDate(entry.img) || '—';
      var cap = entry.img.caption || ('Image ' + entry.side.toUpperCase());
      li.innerHTML =
        '<strong>' + entry.side.toUpperCase() + ' — ' + cap + '</strong>' +
        '<span class="date-value">' + dateText + '</span>';
      list.appendChild(li);
    });

    var lastRound = state.round + 1 >= root.WhichFirstScoring.ROUNDS;
    $('continueRound').textContent = lastRound ? 'See results' : 'Next round';
    state.pendingAdvance = true;
    $('roundResult').hidden = false;
  }

  function dismissRoundResult() {
    if ($('roundResult').hidden) return;
    $('roundResult').hidden = true;
    if (!state.pendingAdvance) return;
    state.pendingAdvance = false;
    if (state.round + 1 >= root.WhichFirstScoring.ROUNDS) {
      finish();
      return;
    }
    state.round += 1;
    renderRound();
  }

  function answer(side) {
    if (state.finished || state.locked) return;
    var pair = currentPair();
    if (!pair) return;
    var guess = root.WhichFirstScoring.normalizeAnswer(side);
    if (!guess) return;
    var expected = root.WhichFirstScoring.expectedAnswer(pair);
    var ok = root.WhichFirstScoring.isCorrect(guess, expected);
    state.locked = true;
    setChoiceEnabled(false);
    clearChoiceMarks();
    var pickId = guess === 'a' ? 'shot-a' : 'shot-b';
    var rightId = expected === 'a' ? 'shot-a' : 'shot-b';
    $(pickId).classList.add('is-selected');
    $(pickId).classList.add(ok ? 'is-correct' : 'is-wrong');
    if (!ok && rightId) $(rightId).classList.add('is-correct');
    state.results.push({
      pairId: pair.id,
      guess: guess,
      expected: expected,
      correct: ok,
    });
    updateLiveScore();
    saveProgress();
    showRoundResult(pair, ok, expected);
  }

  function startDaily(opts) {
    opts = opts || {};
    var resolved = root.WhichFirstDaily.resolveDaily(root.WhichFirstPuzzles, opts.date, remoteSchedule);
    if (opts.packId && root.WhichFirstPuzzles.getPackById) {
      var pinned = root.WhichFirstPuzzles.getPackById(opts.packId);
      if (pinned) resolved = {
        pack: pinned,
        date: opts.date || resolved.date,
        scheduled: opts.packId,
        missing: false
      };
    }
    if (!resolved.pack || !resolved.pack.pairs || resolved.pack.pairs.length < root.WhichFirstScoring.ROUNDS) {
      $('loading').hidden = false;
      $('loading').textContent = resolved.missing
        ? 'Today’s scheduled pack is missing.'
        : 'No Which First pack available.';
      return;
    }
    state.pack = resolved.pack;
    state.date = resolved.date;
    state.round = 0;
    state.results = [];
    state.finished = false;
    state.locked = false;
    state.pendingAdvance = false;
    roomCode = opts.roomCode || null;
    $('roundResult').hidden = true;

    if (!opts.forceNew && !roomCode) {
      var saved = getJson(PROGRESS_KEY, {})[state.date];
      if (saved && saved.packId === state.pack.id && saved.finished) {
        state.round = root.WhichFirstScoring.ROUNDS;
        state.results = saved.results || [];
        state.finished = true;
        updateLiveScore();
        showScreen('play');
        finish();
        return;
      }
      if (saved && saved.packId === state.pack.id && !saved.finished && Array.isArray(saved.results)) {
        state.results = saved.results.slice();
        state.round = Math.min(saved.round || state.results.length, root.WhichFirstScoring.ROUNDS - 1);
        if (state.results.length >= root.WhichFirstScoring.ROUNDS) {
          finish();
          return;
        }
        // Resume after the last answered round.
        if (state.results.length > state.round) {
          state.round = Math.min(state.results.length, root.WhichFirstScoring.ROUNDS - 1);
        }
      }
    }

    $('loading').hidden = true;
    renderRound();
  }

  function startRoom(code, puzzle) {
    startDaily({
      forceNew: true,
      roomCode: code,
      packId: puzzle && puzzle.packId,
      date: puzzle && puzzle.date
    });
  }

  function bind() {
    $('play-daily').addEventListener('click', function () { startDaily(); });
    $('home-link').addEventListener('click', function () { location.href = '../index.html'; });
    $('how-btn').addEventListener('click', function () { $('how').hidden = false; });
    $('closeHow').addEventListener('click', function () { $('how').hidden = true; });
    $('closeHowBtn').addEventListener('click', function () { $('how').hidden = true; });
    $('shot-a').addEventListener('click', function () { answer('a'); });
    $('shot-b').addEventListener('click', function () { answer('b'); });
    $('closeRoundResult').addEventListener('click', dismissRoundResult);
    $('continueRound').addEventListener('click', dismissRoundResult);
    $('closeEnd').addEventListener('click', function () { $('end').hidden = true; });
    $('homeEnd').addEventListener('click', function () { location.href = '../index.html'; });
    $('againEnd').addEventListener('click', function () {
      if (!ALLOW_REPLAY) return;
      $('end').hidden = true;
      clearDay();
      startDaily({ forceNew: true });
    });
    $('share').addEventListener('click', function () {
      var summary = scoreNow();
      var text = shareText(summary);
      if (navigator.share) {
        navigator.share({ text: text }).catch(function () {});
        return;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          $('saveNote').textContent = 'Copied to clipboard.';
        }).catch(function () {
          $('saveNote').textContent = text;
        });
        return;
      }
      $('saveNote').textContent = text;
    });
  }

  function boot() {
    bind();
    Promise.all([
      root.WhichFirstPuzzles.load(),
      loadSchedule(),
    ]).then(function () {
      $('loading').hidden = true;
      renderHome();
      var played = getJson(PLAYED_KEY, []);
      var today = root.WhichFirstDaily.gameDate(new Date());
      if (played.indexOf(today) >= 0) {
        // Stay on home; Play today reopens results via saved progress.
      }
      if (!root.PrivateRooms) return;
      root.PrivateRooms.mount({
        gameId: 'which-first',
        apiName: 'WhichFirstRooms',
        nickKey: 'which_first_nick',
        roundMs: ROOM_ROUND_MS,
        untimed: true,
        gameDate: function () { return root.WhichFirstDaily.gameDate(new Date()); },
        getPuzzle: function () {
          var resolved = root.WhichFirstDaily.resolveDaily(root.WhichFirstPuzzles, null, remoteSchedule);
          if (!resolved.pack) throw new Error('Today’s Which First pack is not ready yet.');
          return { packId: resolved.pack.id, date: resolved.date };
        },
        startRound: function (code, puzzle) {
          startRoom(code, puzzle);
        },
        hideOverlays: function () {
          if ($('end')) $('end').hidden = true;
          if ($('how')) $('how').hidden = true;
          if ($('roundResult')) $('roundResult').hidden = true;
        },
        onCloseToStart: function () {
          if (state.finished) {
            if ($('end')) $('end').hidden = false;
          } else {
            showScreen('home');
          }
        }
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
