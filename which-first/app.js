/* Which First daily play — 5 rounds; tap which came first, then guess how far apart. */
(function (root) {
  'use strict';

  var PLAYED_KEY = 'which_first_played';
  var SCORES_KEY = 'which_first_scores';
  var PROGRESS_KEY = 'which_first_progress';
  var SITE_URL = 'https://kagedaily.com/which-first/';
  // Practice: another day's pack, nothing saved or counted. See assets/practice.js.
  var P = root.KagePractice;
  var practising = !!(P && P.active);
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
  };

  var facts = {};
  var factTimer = 0;
  fetch('facts.json').then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { facts = j; }).catch(function () {});

  // One fun fact for each pair, with the picture it is about, shown once the years are out.
  function showFact(pair) {
    var entry = facts[pair.id];
    var img = entry && [pair.a, pair.b].filter(function (x) { return x.src.indexOf('/' + entry[0] + '.jpg') >= 0; })[0];
    if (!img) return;
    $('factPhoto').src = img.src;
    $('factPhoto').alt = img.caption || '';
    $('factTitle').textContent = img.caption || '';
    $('factText').textContent = entry[1];
    var link = creditLink(img.src);
    $('factCredit').textContent = '';
    if (link) $('factCredit').appendChild(link);
    $('factPop').showModal();
  }

  function factSoon(pair) {
    clearTimeout(factTimer);
    var round = state.round;
    factTimer = setTimeout(function () {
      if (state.finished || state.round !== round || $('play').hidden || document.querySelector('dialog[open]')) return;
      showFact(pair);
    }, 900);
  }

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
    document.body.classList.toggle('pre-start', id === 'home');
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

  function saveProgress() {
    if (roomCode || practising || !state.date) return;
    var progress = getJson(PROGRESS_KEY, {});
    progress[state.date] = {
      packId: state.pack && state.pack.id,
      round: state.round,
      results: state.results,
      finished: state.finished,
    };
    setJson(PROGRESS_KEY, progress);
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
    ['a', 'b'].forEach(function (side) {
      var img = pair[side];
      $('img-' + side).src = img.src;
      $('img-' + side).alt = img.caption || 'Picture';
      $('cap-' + side).textContent = img.caption || '';
      $('date-' + side).hidden = true;
      $('credit-' + side).textContent = '';
    });
    clearChoiceMarks();
    setChoiceEnabled(true);
    $('prompt').textContent = 'Which came first?';
    $('prompt').className = 'prompt';
    $('after').hidden = true;
    state.locked = false;
    updateLiveScore();
    showScreen('play');
  }

  function creditLink(src) {
    var c = root.WhichFirstPuzzles.credit(src);
    if (!c) return null;
    var link = document.createElement('a');
    link.textContent = 'Photo: ' + c.author + ' · ' + c.licence;
    if (/^https:\/\//.test(c.source_url || '')) link.href = c.source_url;
    link.target = '_blank';
    link.rel = 'noopener';
    return link;
  }

  // After the pick. When the game is about to end, the years stay hidden until the bonus is answered.
  function showReveal(result) {
    var pair = currentPair();
    var sc = root.WhichFirstScoring;
    var expected = result.expected;
    var last = sc.endsGame(result, state.round);
    var answered = typeof result.gapCorrect === 'boolean';
    var reveal = !last || answered;
    $('shot-' + result.guess).classList.add('is-selected', result.correct ? 'is-correct' : 'is-wrong');
    $('shot-' + expected).classList.add('is-correct');
    ['a', 'b'].forEach(function (side) {
      var tag = $('date-' + side);
      tag.textContent = reveal ? sc.formatDisplayDate(pair[side]) + (side === expected ? ' · first' : '') : '';
      tag.hidden = !reveal;
      var credit = reveal ? creditLink(pair[side].src) : null;
      $('credit-' + side).textContent = '';
      if (credit) $('credit-' + side).appendChild(credit);
    });
    $('prompt').textContent = result.correct ? 'Correct! +' + sc.pointsForRound(state.round) : 'Not quite. That ends the run.';
    $('prompt').className = 'prompt ' + (result.correct ? 'ok' : 'bad');
    showGap(result);
    $('after').hidden = false;
    if (reveal) factSoon(pair);
  }

  function showGap(result) {
    var pair = currentPair();
    var sc = root.WhichFirstScoring;
    var last = sc.endsGame(result, state.round);
    var answered = typeof result.gapCorrect === 'boolean';
    var box = $('gapChoices');
    box.textContent = '';
    $('gapTitle').hidden = !last;
    box.hidden = !last;
    if (last) {
      var gap = sc.yearsApart(pair);
      sc.gapChoices(gap, root.WhichFirstDaily.mix(state.date + '|' + pair.id)).forEach(function (n) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'gap-btn';
        b.textContent = sc.gapLabel(n);
        b.disabled = answered;
        if (answered && n === gap) b.classList.add('is-correct');
        if (answered && n === result.gapPick && n !== gap) b.classList.add('is-wrong');
        b.addEventListener('click', function () { answerGap(n); });
        box.appendChild(b);
      });
      $('gapTitle').textContent = !answered
        ? 'Bonus: how many years apart? +' + sc.GAP_BONUS
        : (result.gapCorrect ? 'Bonus won: +' + sc.GAP_BONUS : 'No bonus: ' + sc.gapLabel(gap).toLowerCase() + ' apart.');
    }
    $('continueRound').textContent = last ? 'See results' : 'Next round';
    $('continueRound').hidden = last && !answered;
  }

  function answerGap(n) {
    var result = state.results[state.round];
    if (!result || typeof result.gapCorrect === 'boolean') return;
    if (!root.WhichFirstScoring.endsGame(result, state.round)) return;
    result.gapPick = n;
    result.gapCorrect = n === root.WhichFirstScoring.yearsApart(currentPair());
    updateLiveScore();
    saveProgress();
    showReveal(result);
  }

  function nextRound() {
    if (state.finished) return;
    var result = state.results[state.round];
    if (!result) return;
    if (root.WhichFirstScoring.endsGame(result, state.round)) {
      if (typeof result.gapCorrect !== 'boolean') return;
      finish();
      return;
    }
    state.round += 1;
    saveProgress();
    renderRound();
  }

  function buildReveal() {
    var list = $('revealList');
    list.textContent = '';
    var credits = $('creditList');
    credits.textContent = '';
    var sc = root.WhichFirstScoring;
    (state.pack.pairs || []).forEach(function (pair, i) {
      var result = state.results[i];
      if (!result) return; // pairs never reached stay unrevealed
      var li = document.createElement('li');
      var pts = (result.correct ? sc.pointsForRound(i) : 0) + (result.gapCorrect ? sc.GAP_BONUS : 0);
      var head = document.createElement('strong');
      head.textContent = (result.correct ? '✓' : '✗') + ' +' + pts;
      var first = sc.expectedAnswer(pair);
      var early = pair[first];
      var late = pair[first === 'a' ? 'b' : 'a'];
      li.appendChild(head);
      li.appendChild(document.createTextNode(' ' + early.caption + ' (' + sc.yearFromImage(early) + ') → ' +
        late.caption + ' (' + sc.yearFromImage(late) + ')'));
      list.appendChild(li);
      [early, late].forEach(function (img) {
        var link = creditLink(img.src);
        if (!link) return;
        var item = document.createElement('li');
        item.appendChild(document.createTextNode(img.caption + '. '));
        item.appendChild(link);
        credits.appendChild(item);
      });
    });
  }

  function shareText(summary) {
    var glyphs = '';
    for (var i = 0; i < root.WhichFirstScoring.ROUNDS; i++) {
      var r = state.results[i];
      glyphs += !r ? '⬛' : (r.correct ? '🟩' : '🟥') + (r.gapCorrect ? '⭐' : '');
    }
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
    if (practising) {
      P.finished('Practice over', summary.score + ' points · ' + summary.correct + ' of ' + root.WhichFirstScoring.ROUNDS + ' in the right order. Nothing was saved.');
      return;
    }
    if (!roomCode) {
      markPlayed(summary.score);
      saveProgress();
    }
    var clean = summary.correct === root.WhichFirstScoring.ROUNDS;
    var bonus = state.results.some(function (r) { return r && r.gapCorrect; });
    $('endTitle').textContent = clean ? 'Perfect run!' : 'Run over';
    $('finalTotal').textContent = String(summary.score);
    $('endCorrect').textContent = summary.correct + '/' + root.WhichFirstScoring.ROUNDS;
    $('endBonus').textContent = bonus ? '+' + root.WhichFirstScoring.GAP_BONUS : '0';
    buildReveal();
    if (roomCode) {
      $('saveNote').textContent = 'Private room round — score shared with the room.';
      $('practiceEnd').hidden = true;
      if ($('privateRoomEnd')) $('privateRoomEnd').hidden = true;
      $('end').hidden = false;
      if (root.WhichFirstRooms) root.WhichFirstRooms.finished(summary.score, {});
      return;
    }
    try {
      var theme = scoreCategory(state.pack && state.pack.theme, 'which first');
      if (root.postScore) {
        root.postScore(state.date, theme, 'which first', summary.score, 'daily', '00001', 'which-first');
      }
    } catch (e) { /* never stops the results card */ }
    $('saveNote').textContent = 'Score kept on this device.';
    $('practiceEnd').hidden = false;
    if ($('privateRoomEnd')) $('privateRoomEnd').hidden = false;
    $('end').hidden = false;
  }

  // The first right and first wrong answer ever in practice get a word of explanation.
  function teach(result) {
    var kind = result.correct ? 'right' : 'wrong';
    if (!practising || !P.first('which-first', kind)) return;
    P.popup(result.correct
      ? { title: 'That’s right', text: 'The one you tapped came first. Keep going: one wrong pick ends the run.' }
      : { title: 'Not this one', text: 'The other picture came first, so this run is over. Guess the years between them for a bonus.' });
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
    var result = { pairId: pair.id, guess: guess, expected: expected, correct: ok };
    state.results[state.round] = result;
    updateLiveScore();
    saveProgress();
    showReveal(result);
    teach(result);
  }

  // Today's pack, or for practice any other one.
  function pickRound(opts) {
    var daily = root.WhichFirstDaily;
    var resolved = daily.resolveDaily(root.WhichFirstPuzzles, opts.date, remoteSchedule);
    var pinned = opts.packId && root.WhichFirstPuzzles.getPackById(opts.packId);
    if (pinned) resolved = { pack: pinned, date: opts.date || resolved.date, missing: false };
    var seed = resolved.date;
    if (practising && !opts.roomCode) {
      var todays = resolved.pack && resolved.pack.id;
      var others = root.WhichFirstPuzzles.packs().filter(function (p) { return p.id !== todays; });
      if (others.length) resolved = { pack: others[Math.floor(Math.random() * others.length)], date: resolved.date };
      seed = 'practice ' + Math.random();
    }
    return { pack: daily.arrange(resolved.pack, seed), date: resolved.date, missing: resolved.missing };
  }

  function startDaily(opts) {
    opts = opts || {};
    var resolved = pickRound(opts);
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
    roomCode = opts.roomCode || null;
    $('loading').hidden = true;

    if (!roomCode && !practising) {
      var saved = getJson(PROGRESS_KEY, {})[state.date];
      if (saved && saved.packId === state.pack.id && Array.isArray(saved.results)) {
        state.results = saved.results.slice();
        if (saved.finished) {
          state.round = root.WhichFirstScoring.ROUNDS - 1;
          showScreen('play');
          finish();
          return;
        }
        state.round = Math.min(saved.round || 0, root.WhichFirstScoring.ROUNDS - 1);
        var done = state.results[state.round];
        if (done) {
          // Back to the reveal the player left from.
          renderRound();
          state.locked = true;
          setChoiceEnabled(false);
          showReveal(done);
          return;
        }
      }
    }
    renderRound();
  }

  function startRoom(code, puzzle) {
    startDaily({ roomCode: code, packId: puzzle && puzzle.packId, date: puzzle && puzzle.date });
  }

  function bind() {
    $('play-daily').addEventListener('click', function () { startDaily(); });
    $('how-btn').addEventListener('click', function () { $('howto').showModal(); });
    $('shot-a').addEventListener('click', function () { answer('a'); });
    $('shot-b').addEventListener('click', function () { answer('b'); });
    $('continueRound').addEventListener('click', nextRound);
    $('closeEnd').addEventListener('click', function () { $('end').hidden = true; });
    $('homeEnd').addEventListener('click', function () { location.href = '../index.html'; });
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
      if (practising) {
        P.bar(function () { P.finished('Practice over', 'Nothing was saved.'); });
        startDaily();
        return;
      }
      renderHome();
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
          if ($('howto') && $('howto').open) $('howto').close();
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
