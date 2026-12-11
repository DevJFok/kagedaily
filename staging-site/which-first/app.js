/* Which First daily play — 5 rounds of Before/After on image pairs. */
(function (root) {
  'use strict';

  var PLAYED_KEY = 'which_first_played';
  var SCORES_KEY = 'which_first_scores';
  var PROGRESS_KEY = 'which_first_progress';
  var SITE_URL = 'https://staging.kagedaily.com/which-first/';
  // Staging testing: allow unlimited replays of the same day.
  var ALLOW_REPLAY = true;

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    pack: null,
    date: '',
    round: 0,
    results: [],
    finished: false,
    locked: false,
  };

  function say(text, kind) {
    var el = $('msg');
    el.textContent = text || '';
    el.classList.remove('ok', 'bad');
    if (kind === 'ok') el.classList.add('ok');
    if (kind === 'bad') el.classList.add('bad');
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
    if (!state.date) return;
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

  function renderHome() {
    var best = bestScore();
    $('home-best').textContent = best === null ? '—' : String(best);
    showScreen('home');
  }

  function setChoiceEnabled(on) {
    $('pick-before').disabled = !on;
    $('pick-after').disabled = !on;
  }

  function clearChoiceMarks() {
    ['pick-before', 'pick-after'].forEach(function (id) {
      $(id).classList.remove('is-correct', 'is-wrong');
    });
  }

  function renderRound() {
    var pair = currentPair();
    var total = root.WhichFirstScoring.ROUNDS;
    if (!pair) return;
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
    say('');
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
      var line = root.WhichFirstScoring.revealLine(pair);
      li.innerHTML = '<strong>R' + (i + 1) + ' ' + mark + '</strong> — ' + line;
      list.appendChild(li);
    });
  }

  function shareText(summary) {
    var glyphs = state.results.map(function (r) { return r.correct ? '🟩' : '🟥'; }).join('');
    return 'Which First ' + state.date + '\n' + glyphs + '\n' + summary.score + '/' + summary.maxScore + '\n' + SITE_URL;
  }

  function finish() {
    state.finished = true;
    state.locked = true;
    setChoiceEnabled(false);
    var summary = scoreNow();
    updateLiveScore();
    markPlayed(summary.score);
    saveProgress();
    $('endTitle').textContent = summary.correct === summary.total ? 'Perfect!' : 'Results';
    $('finalTotal').textContent = String(summary.score);
    $('endMeta').textContent = summary.correct + ' of ' + summary.total + ' correct';
    buildReveal();
    $('saveNote').textContent = 'Score kept on this device.';
    $('againEnd').hidden = !ALLOW_REPLAY;
    $('end').hidden = false;
  }

  function answer(choice) {
    if (state.finished || state.locked) return;
    var pair = currentPair();
    if (!pair) return;
    var expected = root.WhichFirstScoring.expectedAnswer(pair);
    var ok = root.WhichFirstScoring.isCorrect(choice, expected);
    state.locked = true;
    setChoiceEnabled(false);
    clearChoiceMarks();
    var pickId = choice === 'before' ? 'pick-before' : 'pick-after';
    var rightId = expected === 'before' ? 'pick-before' : 'pick-after';
    $(pickId).classList.add(ok ? 'is-correct' : 'is-wrong');
    if (!ok) $(rightId).classList.add('is-correct');
    say(ok ? 'Correct' : ('B was ' + expected + ' A'), ok ? 'ok' : 'bad');
    state.results.push({
      pairId: pair.id,
      guess: choice,
      expected: expected,
      correct: ok,
    });
    updateLiveScore();
    saveProgress();
    setTimeout(function () {
      if (state.round + 1 >= root.WhichFirstScoring.ROUNDS) {
        finish();
        return;
      }
      state.round += 1;
      renderRound();
    }, 750);
  }

  function startDaily(opts) {
    opts = opts || {};
    var resolved = root.WhichFirstDaily.resolveDaily(root.WhichFirstPuzzles);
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

    if (!opts.forceNew) {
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
      }
    }

    $('loading').hidden = true;
    renderRound();
  }

  function bind() {
    $('play-daily').addEventListener('click', function () { startDaily(); });
    $('home-link').addEventListener('click', function () { location.href = '../index.html'; });
    $('how-btn').addEventListener('click', function () { $('how').hidden = false; });
    $('closeHow').addEventListener('click', function () { $('how').hidden = true; });
    $('closeHowBtn').addEventListener('click', function () { $('how').hidden = true; });
    $('pick-before').addEventListener('click', function () { answer('before'); });
    $('pick-after').addEventListener('click', function () { answer('after'); });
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
    root.WhichFirstPuzzles.load().then(function () {
      $('loading').hidden = true;
      renderHome();
      var played = getJson(PLAYED_KEY, []);
      var today = root.WhichFirstDaily.gameDate(new Date());
      if (played.indexOf(today) >= 0) {
        // Stay on home; Play today reopens results via saved progress.
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
