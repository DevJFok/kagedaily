/* Staircase daily play. Words come from the shared Entendre word list for today's Staircase category. */
(function (root) {
  'use strict';

  var PLAYED_KEY = 'staircase_played';
  var FINISHED_KEY = 'staircase_finished';
  var SCORES_KEY = 'staircase_scores';
  var FILLS_KEY = 'staircase_fills';
  var DURATION_MS = 60000;
  // Staging testing: allow unlimited replays of the same day.
  var ALLOW_REPLAY = true;

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    daily: null,
    fills: {}, // length -> word
    finished: false,
  };
  var deadline = 0;
  var timerIv = null;
  var endedByTimer = false;
  var roomCode = null;
  var lenFlashUntil = 0;
  var lenFlashLen = 0;
  var lenFlashTimer = null;

  function say(text) { $('msg').textContent = text || ''; }

  // Live length badge inside the input (before Enter): accent when open, red when taken, green pop on accept.
  function updateLenCounter(opts) {
    opts = opts || {};
    var el = $('lenCounter');
    var num = $('lenCounterNum');
    if (!el || !num) return;
    var now = Date.now();
    var flashing = now < lenFlashUntil && lenFlashLen > 0;
    var len = flashing ? lenFlashLen : (typeof opts.len === 'number' ? opts.len : 0);
    if (!flashing) {
      var raw = $('input') ? String($('input').value || '') : '';
      len = String(raw).trim().length;
    }
    if (!len) {
      el.hidden = true;
      el.className = 'len-counter';
      num.textContent = '0';
      return;
    }
    el.hidden = false;
    num.textContent = String(len);
    el.className = 'len-counter';
    if (flashing || opts.success) {
      el.classList.add('is-success');
      return;
    }
    if (!state.daily || !state.daily.lengths || state.daily.lengths.indexOf(len) < 0) {
      el.classList.add('is-miss');
      return;
    }
    if (state.fills[len]) el.classList.add('is-taken');
    else el.classList.add('is-open');
  }

  function flashLenSuccess(len) {
    lenFlashLen = len;
    lenFlashUntil = Date.now() + 500;
    if (lenFlashTimer !== null) clearTimeout(lenFlashTimer);
    updateLenCounter({ success: true, len: len });
    lenFlashTimer = setTimeout(function () {
      lenFlashTimer = null;
      lenFlashUntil = 0;
      lenFlashLen = 0;
      updateLenCounter();
    }, 500);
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

  // Each filled rung scores 10 + word length (same live and at finish).
  function scoreNow() {
    return root.StaircaseScoring.scoreForFills(state.fills);
  }

  function updateScore() {
    var n = String(scoreNow());
    var num = document.querySelector('#score .score-num');
    if (num) num.textContent = n;
    else $('score').textContent = n;
  }

  function formatClock(msLeft) {
    var s = Math.max(0, Math.ceil(msLeft / 1000));
    return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }

  function stopTimer() {
    if (timerIv !== null) { clearInterval(timerIv); timerIv = null; }
  }

  function tick() {
    if (state.finished) return;
    var left = Math.max(0, deadline - Date.now());
    $('timer').textContent = formatClock(left);
    $('timer').classList.toggle('low', left <= 10000);
    if (left <= 0) {
      stopTimer();
      endedByTimer = true;
      finish();
    }
  }

  function startTimer(absoluteDeadline) {
    stopTimer();
    deadline = absoluteDeadline || (Date.now() + DURATION_MS);
    timerIv = setInterval(tick, 250);
    tick();
  }

  function preferReducedMotion() {
    try {
      return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { return false; }
  }

  // Pin document scroll so iOS Safari cannot scroll-into-view the focused input
  // (that jump leaves a huge blank gap above the keyboard).
  function pinScroll() {
    if (root.scrollTo) root.scrollTo(0, 0);
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  }

  // Keep ladder+dock inside the visualViewport shell (no browser layout jump).
  function syncViewport() {
    var vv = root.visualViewport;
    var h = vv && vv.height ? vv.height : (root.innerHeight || document.documentElement.clientHeight);
    var top = vv && typeof vv.offsetTop === 'number' ? vv.offsetTop : 0;
    var left = vv && typeof vv.offsetLeft === 'number' ? vv.offsetLeft : 0;
    document.documentElement.style.setProperty('--vvh', Math.max(240, Math.round(h)) + 'px');
    document.documentElement.style.setProperty('--vv-top', Math.round(top) + 'px');
    document.documentElement.style.setProperty('--vv-left', Math.round(left) + 'px');
    var keyboardLikely = vv && root.innerHeight && (root.innerHeight - vv.height) > 120;
    document.body.classList.toggle('keyboard-open', !!keyboardLikely);
    pinScroll();
    sizeTiles();
  }

  function bindViewport() {
    syncViewport();
    var vv = root.visualViewport;
    if (vv) {
      vv.addEventListener('resize', syncViewport);
      vv.addEventListener('scroll', syncViewport);
    }
    root.addEventListener('resize', syncViewport);
    root.addEventListener('scroll', pinScroll, { passive: true });

    var input = $('input');
    // Stop Safari from scrolling the focused field to the top of the layout viewport.
    input.scrollIntoView = function () { pinScroll(); };
    input.addEventListener('focus', function () {
      // Hide Play again while typing so it does not compete with the dock/keyboard.
      document.body.classList.add('input-focused');
      pinScroll();
      syncViewport();
      root.requestAnimationFrame(function () { pinScroll(); syncViewport(); });
      setTimeout(function () { pinScroll(); syncViewport(); }, 50);
      setTimeout(function () { pinScroll(); syncViewport(); }, 300);
    });
    input.addEventListener('blur', function () {
      document.body.classList.remove('input-focused');
      setTimeout(function () { pinScroll(); syncViewport(); }, 50);
    });
  }

  // Equal fixed tile size for every rung. Scale down so the longest rung still fits one line.
  function sizeTiles() {
    if (!state.daily || !state.daily.lengths || !state.daily.lengths.length) return;
    var maxLen = 0;
    state.daily.lengths.forEach(function (n) { if (n > maxLen) maxLen = n; });
    var host = $('stairs');
    var avail = host && host.clientWidth ? host.clientWidth : (document.getElementById('app').clientWidth - 32);
    var gap = 6;
    var tile = Math.floor((avail - gap * Math.max(0, maxLen - 1)) / maxLen);
    tile = Math.max(16, Math.min(42, tile));
    document.documentElement.style.setProperty('--tile', tile + 'px');
    document.documentElement.style.setProperty('--slot-gap', gap + 'px');
  }

  // opts.flipLen: Wordle-like flip for that newly accepted rung only.
  function renderStairs(opts) {
    opts = opts || {};
    var flipLen = opts.flipLen || 0;
    var animate = flipLen && !preferReducedMotion();
    var host = $('stairs');
    host.textContent = '';
    sizeTiles();
    // Rungs = lengths that exist in today's category list only (no placeholder gaps).
    // Left-aligned staircase: fixed equal tiles; short rows stay short (do not stretch).
    var lengths = state.daily.lengths || [];
    lengths.forEach(function (len) {
      var rung = document.createElement('div');
      rung.className = 'rung';
      rung.dataset.len = String(len);
      var word = state.fills[len] || '';
      var flipping = animate && len === flipLen && !!word;
      rung.dataset.filled = word && !flipping ? '1' : '0';
      var slots = document.createElement('div');
      slots.className = 'slots';
      slots.setAttribute('aria-label', len + ' letter word');
      for (var i = 0; i < len; i++) {
        var slot = document.createElement('div');
        slot.className = 'slot';
        if (flipping) {
          slot.classList.add('flip');
          slot.style.animationDelay = (i * 0.12) + 's';
          (function (slotEl, ch, delayMs, isLast) {
            setTimeout(function () {
              slotEl.textContent = ch;
              slotEl.classList.add('reveal');
              if (isLast) rung.dataset.filled = '1';
            }, delayMs + 280);
          })(slot, word.charAt(i), i * 120, i === len - 1);
        } else {
          slot.textContent = word ? word.charAt(i) : '';
        }
        slots.appendChild(slot);
      }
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
    var prev = scores[state.daily.date];
    if (typeof prev !== 'number' || score > prev) scores[state.daily.date] = score;
    setJson(SCORES_KEY, scores);
  }

  function markFinished() {
    if (!state.daily) return;
    var done = getJson(FINISHED_KEY, {});
    done[state.daily.date] = true;
    setJson(FINISHED_KEY, done);
  }

  function isFinishedToday(date) {
    return !!getJson(FINISHED_KEY, {})[date];
  }

  function clearPlayedToday() {
    if (!state.daily) return;
    var date = state.daily.date;
    setJson(PLAYED_KEY, getJson(PLAYED_KEY, []).filter(function (d) { return d !== date; }));
    var fills = getJson(FILLS_KEY, {});
    delete fills[date];
    setJson(FILLS_KEY, fills);
    var done = getJson(FINISHED_KEY, {});
    delete done[date];
    setJson(FINISHED_KEY, done);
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
      if (root.ReviewQueue) root.ReviewQueue.add(word, state.daily.category, 'staircase');
      return;
    }
    state.fills[len] = word;
    persistFills();
    say('');
    updateScore();
    renderStairs({ flipLen: len });
    $('input').value = '';
    flashLenSuccess(len);
    $('input').focus();
    try {
      if (root.recordStaircaseWord) {
        root.recordStaircaseWord(state.daily.date, state.daily.category, word);
      }
    } catch (e) { /* popularity is best-effort */ }
  }

  // Same results-curve drawing as Entendre (entendre/app.js drawCurve), using Scoring.density.
  function drawCurve(s, total, ui) {
    ui = ui || { svg: $('curve'), beat: $('beatLine'), box: $('curveBox') };
    var svg = ui.svg, beat = ui.beat, box = ui.box;
    var W = 140, BASE = 72, TOP = 12, STEPS = 70;
    svg.innerHTML = '';
    var who = ui.who || 'players today';
    if (!s) { box.hidden = true; beat.textContent = 'Couldn’t load the scores.'; return; }
    if (!s.n) { box.hidden = true; beat.textContent = ui.first || 'You’re the first Staircase player today.'; return; }
    beat.textContent = s.beat == null ? '' : 'You beat ' + Math.round(s.beat * 100) + '% of ' + who;
    if (s.n < 2) { box.hidden = true; return; }
    var scores = Array.isArray(s.scores) && s.scores.length ? s.scores.slice() : null;
    if (!scores && !(s.sd > 0)) { box.hidden = true; return; }
    var density = root.Scoring && root.Scoring.density;
    var hi = Math.max(1, total, scores ? scores[scores.length - 1] : s.mean + 3 * s.sd);
    var yAt = scores && density
      ? function (x) { return density(scores, [x])[0]; }
      : function (x) { var z = (x - s.mean) / s.sd; return Math.exp(-0.5 * z * z); };
    box.hidden = false;

    var xs = [], i;
    for (i = 0; i <= STEPS; i++) xs.push(hi * i / STEPS);
    var ys = xs.map(yAt);
    var peak = Math.max.apply(null, ys) || 1;
    var k = (BASE - TOP) / peak;
    var pts = xs.map(function (x, j) { return [(W * j / STEPS), BASE - ys[j] * k]; });
    var line = pts.map(function (p, j) { return (j ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
    var parts = [];
    parts.push('<path class="curve-area" d="' + line + ' L' + W + ',' + BASE + ' L0,' + BASE + ' Z"></path>');
    parts.push('<path class="curve-line" d="' + line + '"></path>');

    var ux = W * total / hi;
    var uy = BASE - yAt(total) * k;
    parts.push('<line class="curve-you" x1="' + ux.toFixed(1) + '" y1="' + (TOP + 6) + '" x2="' + ux.toFixed(1) + '" y2="' + BASE + '"></line>');
    parts.push('<circle class="curve-dot" cx="' + ux.toFixed(1) + '" cy="' + uy.toFixed(1) + '" r="2.6"></circle>');
    parts.push('<text class="curve-you-label" x="' + Math.min(W - 10, Math.max(10, ux)).toFixed(1) + '" y="' + (TOP - 2) + '" text-anchor="middle">you</text>');
    parts.push('<text class="curve-text" x="0" y="' + (BASE + 10) + '">0</text>');
    parts.push('<text class="curve-text" x="' + W + '" y="' + (BASE + 10) + '" text-anchor="end">' + Math.round(hi) + '</text>');
    svg.innerHTML = parts.join('');
  }

  function showCurve(total) {
    var box = $('curveBox');
    box.hidden = false;
    $('beatLine').textContent = 'checking today’s scores…';
    var date = state.daily.date, a = state.daily.category, b = state.daily.scoreB;
    if (roomCode) {
      box.hidden = true;
      $('beatLine').textContent = '';
      $('saveNote').textContent = 'Private room round — score shared with the room.';
      if (root.StaircaseRooms) root.StaircaseRooms.finished(total, {});
      return Promise.resolve();
    }
    var read = root.scoreStats
      ? root.scoreStats(date, a, b, total, 'daily', 'staircase')
      : Promise.resolve(null);
    return read
      .then(function (s) { try { drawCurve(s, total); } catch (e) { drawCurve(null, total); } })
      .then(function () {
        markPlayed(total);
        try {
          if (root.postScore) root.postScore(date, a, b, total, 'daily', '00001', 'staircase');
        } catch (e) { /* never stops the results card */ }
        $('saveNote').textContent = root.postScore ? 'Score saved.' : 'Score kept on this device.';
      });
  }

  function lockPlay() {
    stopTimer();
    $('input').disabled = true;
    $('enter').disabled = true;
    $('finish').hidden = true;
    $('reopen').hidden = false;
    if (ALLOW_REPLAY && !roomCode) $('again').hidden = false;
    if ($('privateRoomEnd')) $('privateRoomEnd').hidden = !!roomCode;
    if ($('againEnd')) $('againEnd').hidden = !!roomCode || !ALLOW_REPLAY;
  }

  function unlockPlay() {
    state.finished = false;
    endedByTimer = false;
    $('input').disabled = false;
    $('enter').disabled = false;
    $('finish').hidden = false;
    $('reopen').hidden = true;
    $('again').hidden = true;
    if ($('privateRoomEnd')) $('privateRoomEnd').hidden = false;
    if ($('againEnd')) $('againEnd').hidden = !ALLOW_REPLAY;
  }

  function finish() {
    if (state.finished || !state.daily) return;
    state.finished = true;
    markFinished();
    lockPlay();
    $('endTitle').textContent = endedByTimer ? "Time's up!" : 'Staircase complete';
    var total = scoreNow();
    $('finalTotal').textContent = String(total);
    var num = document.querySelector('#score .score-num');
    if (num) num.textContent = String(total);
    $('saveNote').textContent = '';
    $('curveBox').hidden = true;
    $('beatLine').textContent = '';
    $('end').hidden = false;
    showCurve(total);
  }

  function reopenResults() {
    if (!state.daily) return;
    var total = scoreNow();
    var saved = getJson(SCORES_KEY, {});
    if (typeof saved[state.daily.date] === 'number') total = saved[state.daily.date];
    $('endTitle').textContent = 'Results';
    $('finalTotal').textContent = String(total);
    $('saveNote').textContent = '';
    $('curveBox').hidden = true;
    $('beatLine').textContent = 'checking today’s scores…';
    $('end').hidden = false;
    var date = state.daily.date, a = state.daily.category, b = state.daily.scoreB;
    var read = root.scoreStats
      ? root.scoreStats(date, a, b, total, 'daily', 'staircase')
      : Promise.resolve(null);
    read.then(function (s) { try { drawCurve(s, total); } catch (e) { drawCurve(null, total); } });
  }

  function playAgain() {
    if (!ALLOW_REPLAY || !state.daily) return;
    $('end').hidden = true;
    clearPlayedToday();
    state.fills = {};
    unlockPlay();
    updateScore();
    renderStairs();
    say('');
    updateLenCounter();
    startTimer();
    syncViewport();
    $('input').focus();
  }

  function share() {
    var total = scoreNow();
    var saved = getJson(SCORES_KEY, {});
    if (typeof saved[state.daily.date] === 'number') total = saved[state.daily.date];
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

  // Admin schedule for Staircase. cache:'no-store' avoids a stale CDN/browser hit of an empty
  // or Entendre-shaped /api/archive response (that used to leave play on the Color hash pick).
  function loadSchedule() {
    var day = root.StaircaseDaily.gameDate(new Date());
    var url = '/api/archive?game=staircase&day=' + encodeURIComponent(day);
    function once(cacheMode) {
      return fetch(url, { cache: cacheMode || 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('schedule ' + r.status);
          return r.json();
        })
        .then(function (j) { return root.StaircaseDaily.parseSchedule(j.archiveRows || []); });
    }
    return once('no-store').catch(function () {
      return once('reload').catch(function () { return Object.create(null); });
    });
  }

  function applyDaily(daily, opts) {
    opts = opts || {};
    state.daily = daily;
    state.daily.lengths = root.StaircaseDaily.lengthsFor(state.daily.words);
    if (!state.daily.lengths.length) return false;
    roomCode = opts.roomCode || null;
    if (opts.resetFills) state.fills = {};
    else {
      var saved = getJson(FILLS_KEY, {});
      state.fills = saved[daily.date] && typeof saved[daily.date] === 'object' ? saved[daily.date] : {};
      Object.keys(state.fills).forEach(function (k) {
        if (state.daily.lengths.indexOf(Number(k)) < 0) delete state.fills[k];
      });
    }
    $('loading').hidden = true;
    $('game').hidden = false;
    $('category').textContent = root.StaircaseDaily.label(daily.category) + ':';
    updateScore();
    renderStairs();
    unlockPlay();
    if (!roomCode && Object.keys(state.fills).length) {
      say('Resumed fills from this device. Finish or Play again.');
      $('again').hidden = false;
    } else {
      say(roomCode ? 'Private room — same category for everyone.' : '');
    }
    if (!roomCode && isFinishedToday(daily.date)) {
      state.finished = true;
      lockPlay();
      say('Today’s round is finished. Tap Results to see your score.');
    } else {
      startTimer(opts.deadline || null);
    }
    syncViewport();
    updateLenCounter();
    $('input').focus();
    return true;
  }

  function start(schedule) {
    var date = root.StaircaseDaily.gameDate(new Date());
    var resolved = root.StaircaseDaily.resolveDaily(
      root.EntendreRemote.curated, date, schedule, entendreExclude(date)
    );
    if (resolved.missing) {
      $('loading').textContent = 'Today\'s scheduled category ("' + resolved.scheduled + '") is not playable yet.';
      return;
    }
    var daily = resolved.daily;
    if (!daily) {
      $('loading').textContent = 'No category has enough word lengths yet.';
      return;
    }
    if (!applyDaily(daily, { resetFills: false })) {
      $('loading').textContent = 'No category has enough word lengths yet.';
    }
  }

  function todayPuzzlePayload() {
    if (!state.daily) return null;
    return { category: state.daily.category, date: state.daily.date };
  }

  function startRoom(code, puzzle, deadlineMs) {
    var curated = root.EntendreRemote && root.EntendreRemote.curated;
    var date = (puzzle && puzzle.date) || root.StaircaseDaily.gameDate(new Date());
    var daily = root.StaircaseDaily.forCategory(curated, date, puzzle && puzzle.category);
    if (!daily) {
      say('Could not load the room’s category.');
      return;
    }
    applyDaily(daily, { roomCode: code, deadline: deadlineMs, resetFills: true });
  }

  $('enter').onclick = function () { tryWord($('input').value); };
  $('input').addEventListener('input', function () { updateLenCounter(); });
  $('input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); tryWord($('input').value); }
  });
  $('finish').onclick = function () { endedByTimer = false; finish(); };
  $('reopen').onclick = reopenResults;
  $('again').onclick = playAgain;
  $('againEnd').onclick = playAgain;
  $('closeEnd').onclick = function () { $('end').hidden = true; };
  $('homeEnd').onclick = function () { root.location.href = '../'; };
  $('share').onclick = share;

  bindViewport();

  var ready = root.EntendreReady || Promise.resolve();
  ready.then(function () {
    return loadSchedule().then(start);
  }, function () {
    $('loading').textContent = 'Could not load the word list.';
  }).then(function () {
    if (!root.PrivateRooms) return;
    root.PrivateRooms.mount({
      gameId: 'staircase',
      apiName: 'StaircaseRooms',
      nickKey: 'staircase_nick',
      roundMs: DURATION_MS,
      gameDate: function () { return root.StaircaseDaily.gameDate(new Date()); },
      getPuzzle: function () {
        return ready.then(function () {
          var p = todayPuzzlePayload();
          if (p) return p;
          return loadSchedule().then(function (schedule) {
            var date = root.StaircaseDaily.gameDate(new Date());
            var resolved = root.StaircaseDaily.resolveDaily(
              root.EntendreRemote.curated, date, schedule, entendreExclude(date)
            );
            if (!resolved.daily) throw new Error('Today’s staircase is not ready yet.');
            state.daily = resolved.daily;
            return todayPuzzlePayload();
          });
        });
      },
      startRound: function (code, puzzle, deadlineMs) {
        startRoom(code, puzzle, deadlineMs);
      },
      hideOverlays: function () {
        if ($('end')) $('end').hidden = true;
      },
      onCloseToStart: function () {
        /* stay on the game board */
      }
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
