/* Staircase daily play. Words come from the shared Entendre word list for today's Staircase category. */
(function (root) {
  'use strict';

  var PLAYED_KEY = 'staircase_played';
  var FINISHED_KEY = 'staircase_finished';
  var SCORES_KEY = 'staircase_scores';
  var FILLS_KEY = 'staircase_fills';
  var DURATION_MS = 60000;
  var DEADLINE_KEY = 'staircase_deadline';
  // One round a day. The staging build switches this on for testing.
  var ALLOW_REPLAY = false;

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    daily: null,
    fills: {}, // length -> word
    finished: false,
    waiting: false, // on the start screen
  };
  var common = null; // word -> rank, most common first
  var rejectTimer = null;
  var deadline = 0;
  var timerIv = null;
  var endedByTimer = false;
  var roomCode = null;
  var lenFlashUntil = 0;
  var lenFlashLen = 0;
  var lenFlashTimer = null;
  // Practice: another category, nothing saved or counted. See assets/practice.js.
  var P = root.KagePractice;
  var PRACTICE = !!(P && P.active) && !/[?&]room=/.test(root.location.search);
  var untimed = false; // "keep playing" after a practice round's minute is up

  function say(text) { $('msg').textContent = text || ''; }

  // Live length badge inside the input (before Enter): accent when open, red when taken, green pop on accept.
  function updateLenCounter(opts) {
    opts = opts || {};
    var el = $('lenCounter');
    var num = $('lenCounterNum');
    if (!el || !num) return;
    var now = Date.now();
    var typedLen = $('input') ? String($('input').value || '').trim().length : 0;
    // The accepted word's length stays up briefly, but typing the next word replaces it at once.
    var flashing = now < lenFlashUntil && lenFlashLen > 0 && !typedLen;
    var len = flashing ? lenFlashLen : typedLen;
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

  // Uncommon words are gold. Without the word list nothing is.
  function isRare(word) {
    return !!common && !common.has(word);
  }

  function loadCommon() {
    return fetch('common.txt')
      .then(function (r) { return r.ok ? r.text() : Promise.reject(new Error('common ' + r.status)); })
      .then(function (text) {
        var map = new Map();
        text.split('\n').forEach(function (w, i) { if (w) map.set(w, i); });
        common = map;
      })
      .catch(function () { common = null; });
  }

  // Each filled rung scores 10 + word length, plus a bonus for an uncommon word.
  function scoreNow() {
    return root.StaircaseScoring.scoreForFills(state.fills, isRare);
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
      if (PRACTICE) { timeUp(); return; }
      endedByTimer = true;
      finish();
    }
  }

  // Practice popups stop the clock while they are up.
  function pause() {
    var left = Math.max(0, deadline - Date.now());
    stopTimer();
    return function () {
      if (state.finished) return;
      if (!untimed) startTimer(Date.now() + left);
      $('input').focus();
    };
  }

  function feedback(kind, title, text) {
    if (!PRACTICE || !P.first('staircase', kind)) return;
    var resume = pause();
    P.popup({ title: title, text: text, onClose: resume });
  }

  function timeUp() {
    $('timer').textContent = '0:00';
    P.popup({ title: 'Game timer ends', text: 'You have ' + scoreNow() + ' points in this practice round.', actions: [
      { label: 'Continue playing', primary: true, run: keepPlaying },
      { label: 'Reset practice', run: P.reset },
      { label: 'Play daily', run: P.daily },
      { label: 'Back home', run: P.home },
    ] });
  }

  function keepPlaying() {
    untimed = true;
    $('timer').textContent = '∞';
    $('timer').classList.remove('low');
    $('input').focus();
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
    // Between rounds the page may scroll down to the text under the board.
    if (!document.body.classList.contains('kd-round')) return;
    if (root.scrollTo) root.scrollTo(0, 0);
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  }

  // Keep ladder+dock inside the visualViewport shell (no browser layout jump).
  var lastViewport = '';
  function syncViewport() {
    var vv = root.visualViewport;
    var h = vv && vv.height ? vv.height : (root.innerHeight || document.documentElement.clientHeight);
    var top = vv && typeof vv.offsetTop === 'number' ? vv.offsetTop : 0;
    var left = vv && typeof vv.offsetLeft === 'number' ? vv.offsetLeft : 0;
    var seen = [Math.round(h), Math.round(top), Math.round(left), root.innerWidth, root.innerHeight].join();
    if (seen === lastViewport) { pinScroll(); return; }
    lastViewport = seen;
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
    var rows = state.daily.lengths.length;
    // Long ladders get tighter gaps and smaller tiles so every step stays on screen.
    var gap = maxLen > 20 ? 2 : maxLen > 14 ? 3 : 6;
    var tile = Math.floor((avail - gap * Math.max(0, maxLen - 1)) / maxLen);
    tile = Math.max(8, Math.min(42, tile));
    // Without the on-screen keyboard (laptop) the whole ladder fits the height too, staying square.
    // With it, sizes stay put and the list scrolls.
    if (host && host.clientHeight && !document.body.classList.contains('kd-live')) {
      var each = Math.floor((host.clientHeight - 6 - 4 * (rows - 1)) / rows);
      tile = Math.min(tile, Math.max(22, each));
    }
    // Steps stay square. With the keyboard up the list scrolls instead of squashing them.
    var tileH = tile;
    if (host) host.style.rowGap = rows > 22 ? '1px' : rows > 14 ? '2px' : '';
    if (host) host.classList.toggle('tiny', tile < 16);
    document.documentElement.style.setProperty('--tile', tile + 'px');
    document.documentElement.style.setProperty('--tile-h', tileH + 'px');
    document.documentElement.style.setProperty('--tile-font', Math.floor(Math.min(tileH * 0.62, tile * 0.8)) + 'px');
    document.documentElement.style.setProperty('--slot-gap', gap + 'px');
    keepInView();
  }

  // Scrolls the ladder, never the page, so the step being typed can be seen.
  function keepInView() {
    var host = $('stairs');
    if (!host || state.finished) return;
    // The step being typed, or else the one filled last.
    var rung = host.querySelector('.rung.typing') || (newest && rungOf(newest)) || (sitAt && rungOf(sitAt));
    if (!rung) return;
    var box = host.getBoundingClientRect(), at = rung.getBoundingClientRect();
    var room = Math.min(at.height + 4, Math.max(0, (box.height - at.height) / 2));
    if (at.top - room < box.top) host.scrollTop -= box.top - at.top + room;
    else if (at.bottom + room > box.bottom) host.scrollTop += at.bottom + room - box.bottom;
  }

  // While typing, the letters show up in the step that matches their length.
  function preview() {
    if (!state.daily) return;
    var typed = state.finished ? '' : String($('input').value || '').trim();
    var rungs = document.querySelectorAll('#stairs .rung');
    for (var i = 0; i < rungs.length; i++) {
      var len = Number(rungs[i].dataset.len);
      if (state.fills[len]) continue;
      var on = typed.length === len;
      rungs[i].classList.toggle('typing', on);
      var slots = rungs[i].querySelectorAll('.slot');
      for (var j = 0; j < slots.length; j++) {
        var ch = on ? typed.charAt(j) : '';
        // Only the boxes that changed are redrawn.
        if (slots[j].textContent !== ch) slots[j].textContent = ch;
      }
    }
    keepInView();
  }

  function setLive(on) {
    document.body.classList.toggle('kd-round', !!on);
    if (on && root.scrollTo) root.scrollTo(0, 0);
    document.body.classList.toggle('kd-live', on && !!(root.KageKeys && root.KageKeys.isTouch()));
    document.body.classList.remove('kd-chrome');
    sizeTiles();
  }

  function shake() {
    var el = document.querySelector('.entry');
    if (!el || preferReducedMotion()) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  function floatPoints(len) {
    var rung = document.querySelector('#stairs .rung[data-len="' + len + '"]');
    if (!rung) return;
    var tag = document.createElement('span');
    tag.className = 'plus';
    tag.textContent = '+' + root.StaircaseScoring.pointsForWord(state.fills[len], isRare(state.fills[len]));
    if (rung.offsetWidth + 50 > rung.parentNode.clientWidth) tag.classList.add('over');
    rung.appendChild(tag);
  }

  function confetti() {
    if (preferReducedMotion()) return;
    var colours = ['#3ed66b', '#ffd54a', '#ff6b81', '#2ec5ff', '#d27bff'];
    for (var i = 0; i < 40; i++) {
      var bit = document.createElement('i');
      bit.className = 'bit';
      bit.style.left = Math.random() * 100 + 'vw';
      bit.style.background = colours[i % colours.length];
      bit.style.animationDelay = Math.random() * 0.4 + 's';
      document.body.appendChild(bit);
      setTimeout(function (el) { el.remove(); }, 2200, bit);
    }
  }

  // The ninja sits on the step below the last word, teleports to each new one and is puzzled by a miss.
  var sitAt = 0, ninjaTimers = [];
  var newest = 0; // the step filled last
  function later(fn, ms) { ninjaTimers.push(setTimeout(fn, ms)); }
  function dropNinjaTimers() { ninjaTimers.forEach(clearTimeout); ninjaTimers = []; }

  function rungOf(len) { return document.querySelector('#stairs .rung[data-len="' + len + '"]'); }

  function spotOn(rung) {
    var host = $('stairs');
    var tiles = rung.querySelector('.slots').offsetWidth;
    var gap = parseFloat(getComputedStyle(host).rowGap) || 4;
    var scale = Math.max(0.68, Math.min(0.9, rung.offsetHeight / 34));
    var room = host.clientWidth - tiles;
    // A step as wide as the ladder has no space beside it, so it gets no ninja rather than one on the letters.
    if (room < 36 * scale) return null;
    return { x: tiles + 16 * scale, y: rung.offsetHeight + (rung.nextElementSibling ? gap : 0), scale: scale };
  }

  function seatNinja(rung, pose) {
    var N = root.KDNinja;
    if (!N || !rung) return null;
    var at = spotOn(rung);
    if (!at) return null;
    var fig = N.ninja(pose || 'sit', { scale: at.scale, cape: 0.42 }).at(at.x, at.y);
    if (!pose || pose === 'sit') fig.classList.add('kd-breathe');
    rung.appendChild(fig);
    return fig;
  }

  function clearNinja() {
    var old = document.querySelectorAll('#stairs .kd-ninja-fig, #stairs .kd-ask');
    for (var i = 0; i < old.length; i++) old[i].remove();
  }

  function teleport(from, to) {
    var N = root.KDNinja;
    dropNinjaTimers();
    clearNinja();
    sitAt = to;
    if (!N) return;
    var target = rungOf(to);
    if (N.still) { seatNinja(target); return; }
    var leaving = from && from !== to ? seatNinja(rungOf(from), 'seal') : null;
    later(function () {
      if (leaving) { var a = spotOn(leaving.parentNode); if (a) N.puff(leaving.parentNode, a.x, a.y - 14); leaving.remove(); }
    }, 90);
    later(function () {
      var rung = rungOf(to);
      if (!rung) return;
      var b = spotOn(rung);
      if (b) N.puff(rung, b.x, b.y - 14);
      seatNinja(rung);
    }, 170);
  }

  function puzzled() {
    var N = root.KDNinja, rung = rungOf(sitAt);
    if (!N || !rung || !state.fills[sitAt]) return;
    dropNinjaTimers();
    clearNinja();
    var fig = seatNinja(rung, 'confused');
    if (!fig) return;
    var ask = document.createElement('b');
    ask.className = 'kd-ask';
    ask.textContent = '?';
    ask.style.left = (parseFloat(fig.style.left) + 12) + 'px';
    ask.style.top = (parseFloat(fig.style.top) - 40) + 'px';
    rung.appendChild(ask);
    later(function () { clearNinja(); seatNinja(rungOf(sitAt)); }, 1200);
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
      if (word && isRare(word)) rung.classList.add('gold');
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
    if (!flipLen) {
      if (!state.fills[sitAt]) sitAt = Number(Object.keys(state.fills).pop()) || 0;
      if (sitAt) seatNinja(rungOf(sitAt));
    }
    // The ladder was rebuilt at the top: bring the newest filled step back.
    keepInView();
  }

  function persistFills() {
    if (roomCode || PRACTICE) return;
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

  // The round's end time is saved, so reloading can't buy more time.
  function savedDeadline(date) {
    return Number(getJson(DEADLINE_KEY, {})[date]) || 0;
  }

  function saveDeadline(date, when) {
    var all = {};
    if (when) all[date] = when;
    setJson(DEADLINE_KEY, all);
  }

  function beginDaily() {
    if (PRACTICE) { untimed = false; startTimer(); return; }
    var when = Date.now() + DURATION_MS;
    saveDeadline(state.daily.date, when);
    startTimer(when);
    if (root.KageStart) root.KageStart('staircase', state.daily.date);
  }

  function showStart(on) {
    state.waiting = on;
    $('startScreen').hidden = !on;
    $('game').hidden = on;
    document.body.classList.toggle('pre-start', on);
  }

  function startNow() {
    if (!state.waiting) return;
    showStart(false);
    setLive(true);
    beginDaily();
    syncViewport();
    $('input').focus();
  }

  // After the round, each empty step shows one everyday answer in grey.
  function showExamples() {
    if (!state.finished || !state.daily || (roomCode && !endedByTimer)) return;
    var daily = state.daily;
    var popular = root.staircasePopularity ? root.staircasePopularity(daily.date, daily.category) : null;
    var patience = new Promise(function (done) { setTimeout(function () { done(null); }, 1500); });
    Promise.race([Promise.resolve(popular), patience]).catch(function () { return null; }).then(function (counts) {
      if (!state.finished || state.daily !== daily) return;
      var words = Array.from(daily.words);
      daily.lengths.forEach(function (len) {
        if (state.fills[len]) return;
        var word = root.StaircaseScoring.exampleWord(words, len, common, counts);
        var rung = document.querySelector('#stairs .rung[data-len="' + len + '"]');
        if (!word || !rung) return;
        rung.classList.add('example');
        var slots = rung.querySelectorAll('.slot');
        for (var i = 0; i < slots.length; i++) slots[i].textContent = word.charAt(i);
      });
    });
  }

  function markFinished() {
    if (!state.daily || PRACTICE) return;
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
    saveDeadline(date, 0);
  }

  // Shake, then empty the box. Anything typed since is kept.
  function reject(message, word) {
    say(message);
    shake();
    puzzled();
    clearTimeout(rejectTimer);
    rejectTimer = setTimeout(function () {
      var now = String($('input').value || '').trim();
      if (now.toLowerCase().indexOf(word) !== 0) return;
      $('input').value = now.slice(word.length);
      updateLenCounter();
      preview();
    }, 400);
  }

  function tryWord(raw) {
    if (state.finished || state.waiting || !state.daily) return;
    var word = String(raw || '').trim().toLowerCase();
    if (!word) return;
    var len = word.length;
    if (state.daily.lengths.indexOf(len) < 0) {
      reject('No ' + len + '-letter rung today.', word);
      feedback('wrong', 'Not this one', '“' + word + '” has ' + len + ' letters, and there is no ' + len + '-letter step in this category.');
      return;
    }
    var banned = root.EntendreRemote && root.EntendreRemote.blocked;
    if ((banned && banned.has(word)) || !root.StaircaseScoring.isValidWord(word, state.daily.words, len)) {
      reject('Not in this category.', word);
      if (PRACTICE) { feedback('wrong', 'Not this one', '“' + word + '” isn’t in the ' + root.StaircaseDaily.label(state.daily.category) + ' list, so it can’t fill a step.'); return; }
      if (root.ReviewQueue) root.ReviewQueue.add(word, state.daily.category, 'staircase');
      return;
    }
    if (state.fills[len]) {
      reject('That rung is already filled.', word);
      feedback('wrong', 'Step taken', 'The ' + len + '-letter step already has a word. Each step takes one.');
      return;
    }
    var scoreBefore = scoreNow();
    state.fills[len] = word;
    newest = len;
    persistFills();
    say(isRare(word) ? 'Uncommon word! +' + root.StaircaseScoring.RARE_BONUS + ' bonus' : '');
    updateScore();
    var from = sitAt;
    renderStairs({ flipLen: len });
    teleport(from, len);
    $('input').value = '';
    flashLenSuccess(len);
    floatPoints(len);
    if (root.KDNinja) root.KDNinja.hit({ el: document.querySelector('#score .score-num') || $('score'), from: rungOf(len) && rungOf(len).querySelector('.slots'), before: scoreBefore, after: scoreNow() });
    if (len === Math.max.apply(null, state.daily.lengths) || Object.keys(state.fills).length === state.daily.lengths.length) confetti();
    $('input').focus();
    if (PRACTICE) {
      if (Object.keys(state.fills).length === state.daily.lengths.length) { finish(); return; }
      feedback('right', 'That counts!', '“' + word + '” fills the ' + len + '-letter step for ' + root.StaircaseScoring.pointsForWord(word, isRare(word)) + ' points.');
      return;
    }
    try {
      if (root.recordStaircaseWord) {
        root.recordStaircaseWord(state.daily.date, state.daily.category, word);
      }
    } catch (e) { /* popularity is best-effort */ }
  }

  function showCurve(total) {
    if (roomCode) {
      root.ScoreCurve.hide();
      $('saveNote').textContent = 'Room round — score shared with the room.';
      if (root.StaircaseRooms) root.StaircaseRooms.finished(total, {});
      return;
    }
    markPlayed(total);
    $('saveNote').textContent = 'Saving score…';
    root.ScoreCurve.show({
      game: 'staircase', date: state.daily.date, a: state.daily.category, b: state.daily.scoreB, score: total,
      proof: { words: Object.keys(state.fills).map(function (k) { return state.fills[k]; }) },
      onSaved: function (ok) { $('saveNote').textContent = ok ? 'Score saved.' : 'Couldn’t save score.'; },
    });
  }

  // A round finished in another tab is finished here too.
  root.addEventListener('storage', function (e) {
    if (PRACTICE || e.key !== FINISHED_KEY || roomCode || !state.daily || state.finished || !isFinishedToday(state.daily.date)) return;
    state.finished = true;
    lockPlay();
    say('Already finished in another tab.');
  });

  function lockPlay() {
    stopTimer();
    setLive(false);
    $('input').disabled = true;
    $('enter').disabled = true;
    $('finish').hidden = true;
    $('reopen').hidden = false;
    $('practiceDone').hidden = !!roomCode;
    if (ALLOW_REPLAY && !roomCode) $('again').hidden = false;
    if ($('privateRoomEnd')) $('privateRoomEnd').hidden = !!roomCode;
    if ($('againEnd')) $('againEnd').hidden = !!roomCode || !ALLOW_REPLAY;
  }

  function unlockPlay() {
    state.finished = false;
    endedByTimer = false;
    setLive(true);
    $('input').disabled = false;
    $('enter').disabled = false;
    $('finish').hidden = false;
    $('reopen').hidden = true;
    $('again').hidden = true;
    $('practiceDone').hidden = true;
    if ($('privateRoomEnd')) $('privateRoomEnd').hidden = false;
    if ($('againEnd')) $('againEnd').hidden = !ALLOW_REPLAY;
  }

  // The next game not yet played today; no button once all are done.
  function showNextGame() {
    var date = root.StaircaseDaily.gameDate(new Date());
    var next = (root.KD_GAMES || []).filter(function (g) {
      return g.status === 'live' && g.id !== 'staircase' && getJson(g.played_key, []).indexOf(date) < 0;
    })[0];
    $('nextGame').hidden = !next;
    if (next) $('nextGame').onclick = function () { root.location.href = '../' + next.path; };
  }

  function finish() {
    if (state.finished || !state.daily) return;
    state.finished = true;
    if (!roomCode) markFinished(); // a room round doesn't use up the daily round
    lockPlay();
    if (PRACTICE) {
      $('reopen').hidden = true;
      P.finished('Practice over', scoreNow() + ' points · ' + Object.keys(state.fills).length + ' of ' + state.daily.lengths.length + ' steps. Nothing was saved.');
      return;
    }
    $('endTitle').textContent = endedByTimer ? "Time's up!" : 'Staircase complete';
    var total = scoreNow();
    $('finalTotal').textContent = String(total);
    var num = document.querySelector('#score .score-num');
    if (num) num.textContent = String(total);
    $('saveNote').textContent = '';
    showRecord(total);
    showNextGame();
    $('end').hidden = false;
    showCurve(total);
    showExamples();
  }

  function showRecord(total) {
    if (root.KDNight) {
      var words = Object.keys(state.fills).map(function (k) { return state.fills[k]; });
      var longest = words.reduce(function (n, w) { return Math.max(n, String(w).length); }, 0);
      var date = state.daily.date;
      root.KDNight.show({
        date: date, score: total, headline: words.length + ' of ' + state.daily.lengths.length + ' steps',
        previousBest: root.KDNight.bestBefore(getJson(SCORES_KEY, {}), date),
        rows: [['Longest word', longest ? longest + ' letters' : '—'], ['Uncommon words', words.filter(isRare).length], ['Streak', root.KDPopups.streak(getJson(PLAYED_KEY, []).concat(roomCode ? [] : date), date)]],
      });
    }
    $('endStreak').textContent = String(root.KDPopups.streak(getJson(PLAYED_KEY, []), state.daily.date));
    $('endBest').textContent = String(root.KDPopups.best(getJson(SCORES_KEY, {}), total));
  }

  function reopenResults() {
    if (!state.daily) return;
    var total = scoreNow();
    var saved = getJson(SCORES_KEY, {});
    if (typeof saved[state.daily.date] === 'number') total = saved[state.daily.date];
    $('endTitle').textContent = 'Results';
    $('finalTotal').textContent = String(total);
    $('saveNote').textContent = '';
    showRecord(total);
    showNextGame();
    $('end').hidden = false;
    root.ScoreCurve.show({ game: 'staircase', date: state.daily.date, a: state.daily.category, b: state.daily.scoreB, score: total, post: false });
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
    beginDaily();
    syncViewport();
    $('input').focus();
  }

  function share() {
    var total = scoreNow();
    var saved = getJson(SCORES_KEY, {});
    if (typeof saved[state.daily.date] === 'number') total = saved[state.daily.date];
    // Squares only: sharing the words would give the answers away. Ten to a line.
    var squares = state.daily.lengths.map(function (len) {
      var w = state.fills[len];
      return !w ? '⬜' : isRare(w) ? '🟨' : '🟩';
    });
    var filled = state.daily.lengths.filter(function (len) { return !!state.fills[len]; });
    var lines = ['Staircase · ' + new Date(state.daily.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })];
    for (var k = 0; k < squares.length; k += 10) lines.push(squares.slice(k, k + 10).join(''));
    lines.push(total + ' pts · ' + filled.length + '/' + squares.length + ' steps', 'Can you beat me? ' + root.location.origin + '/staircase/');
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
    showStart(false);
    $('category').textContent = root.StaircaseDaily.label(daily.category);
    $('themeKicker').textContent = PRACTICE ? 'Practice theme' : roomCode ? 'Room theme' : 'Today’s theme';
    updateScore();
    renderStairs();
    unlockPlay();
    say(roomCode ? 'Room — same category for everyone.' : '');
    var deadlineSaved = roomCode || PRACTICE ? 0 : savedDeadline(daily.date);
    if (PRACTICE) {
      stopTimer();
      setLive(false);
      showStart(true);
      return true;
    } else if (roomCode) {
      startTimer(opts.deadline || null);
    } else if (isFinishedToday(daily.date)) {
      stopTimer();
      state.finished = true;
      lockPlay();
      $('timer').textContent = '0:00';
      say('Today’s round is finished. Tap Results to see your score.');
      showExamples();
    } else if (deadlineSaved > Date.now()) {
      say('Your round is still running.');
      startTimer(deadlineSaved);
      // In case the page closed before the first start reached the server (the first one still counts).
      if (root.KageStart) root.KageStart('staircase', state.daily.date);
    } else if (deadlineSaved) {
      // Time ran out while the page was closed.
      endedByTimer = true;
      finish();
    } else {
      stopTimer();
      setLive(false);
      showStart(true);
      return true;
    }
    syncViewport();
    updateLenCounter();
    $('input').focus();
    return true;
  }

  // Any playable category except this week's daily ones.
  function practiceDaily(schedule, date) {
    var D = root.StaircaseDaily, curated = root.EntendreRemote.curated, taken = {}, todays = {};
    for (var i = 0; i < 8; i++) {
      var d = new Date(date + 'T12:00:00Z');
      d.setUTCDate(d.getUTCDate() + i);
      var day = d.toISOString().slice(0, 10);
      var r = D.resolveDaily(curated, day, schedule, entendreExclude(day));
      if (r.daily) taken[r.daily.category] = true;
      if (r.scheduled) taken[r.scheduled] = true;
      if (!i) todays = Object.assign({}, taken);
    }
    var all = D.sharedCategories(curated);
    var pool = all.filter(function (c) { return !taken[c.name]; });
    // With too few categories to skip the whole week, only today's is off limits.
    if (!pool.length) pool = all.filter(function (c) { return !todays[c.name]; });
    if (!pool.length) return null;
    return D.forCategory(curated, date, pool[Math.floor(Math.random() * pool.length)].name);
  }

  function start(schedule) {
    var date = root.StaircaseDaily.gameDate(new Date());
    if (PRACTICE) {
      var practice = practiceDaily(schedule, date);
      if (!practice || !applyDaily(practice, { resetFills: true })) $('loading').textContent = 'No practice category yet.';
      return;
    }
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
  $('input').addEventListener('input', function () { updateLenCounter(); preview(); });
  $('kdMenu').onclick = function () { document.body.classList.toggle('kd-chrome'); sizeTiles(); };
  $('kdFinish').onclick = function () { endedByTimer = false; finish(); };
  if (root.KageKeys) root.KageKeys.mount($('game'), $('input'), function () { tryWord($('input').value); });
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

  $('startBtn').onclick = startNow;

  if (PRACTICE) {
    document.body.classList.add('kd-practice');
    P.bar(function () {
      if (state.finished || state.waiting || !state.daily) P.daily();
      else { endedByTimer = false; finish(); }
    });
    $('startBtn').textContent = 'Start practice';
    $('finish').textContent = 'End practice';
    $('kdFinish').textContent = 'End';
  }

  var ready = Promise.all([root.EntendreReady || Promise.resolve(), loadCommon()]);
  ready.then(function () {
    return loadSchedule().then(start);
  }, function () {
    $('loading').textContent = 'Could not load the word list.';
  }).then(function () {
    if (!root.PrivateRooms || PRACTICE) return;
    root.PrivateRooms.mount({
      gameId: 'staircase',
      apiName: 'StaircaseRooms',
      nickKey: 'staircase_nick',
      roundMs: DURATION_MS,
      gameDate: function () { return root.StaircaseDaily.gameDate(new Date()); },
      playAgain: true,
      getPuzzle: function () {
        // A random category that is not this week's daily one, new every game.
        return loadSchedule().then(function (schedule) {
          var date = root.StaircaseDaily.gameDate(new Date());
          var pick = practiceDaily(schedule, date);
          if (!pick) throw new Error('No room category is ready yet.');
          return { category: pick.category, date: date };
        });
      },
      startRound: function (code, puzzle, deadlineMs) {
        startRoom(code, puzzle, deadlineMs);
      },
      hideOverlays: function () {
        if ($('end')) $('end').hidden = true;
      },
      onCloseToStart: function (playedRound) {
        if (playedRound) root.location.reload();
      }
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
