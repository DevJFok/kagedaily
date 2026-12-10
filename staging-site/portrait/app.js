/* Portrait daily play — theme pack of 3×6 associated cards. Progress in localStorage. */
(function (root) {
  'use strict';

  var PLAYED_KEY = 'portrait_played';
  var SCORES_KEY = 'portrait_scores';
  var BEST_KEY = 'portrait_best';
  var STREAK_KEY = 'portrait_streak';
  var PROGRESS_KEY = 'portrait_progress';
  var SITE_URL = 'https://staging.kagedaily.com/portrait/';
  var SETS = root.PortraitScoring.SETS_PER_PACK;
  var CARDS = root.PortraitScoring.CARDS_PER_SET;

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    mode: 'daily',
    pack: null,
    date: '',
    setIndex: 0,
    shownInSet: [1, 0, 0],
    personSolved: [false, false, false],
    themeSolved: false,
    totalGuesses: 0,
    finished: false,
  };

  function say(text, ok) {
    var el = $('msg');
    el.textContent = text || '';
    el.classList.toggle('ok', !!ok);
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
    ['home', 'play', 'result'].forEach(function (name) {
      var el = $(name);
      if (el) el.hidden = name !== id;
    });
  }

  function currentSubject() {
    if (!state.pack) return null;
    return state.pack.subjects[state.setIndex] || null;
  }

  function allPersonsSolved() {
    return state.personSolved.every(Boolean);
  }

  function runComplete() {
    return allPersonsSolved() && state.themeSolved;
  }

  function updateLiveScore() {
    if (state.finished) {
      $('score-live').textContent = String(root.PortraitScoring.totalScore(state.totalGuesses));
      return;
    }
    $('score-live').textContent =
      state.totalGuesses + ' guesses · ' +
      root.PortraitScoring.potentialScore(state.totalGuesses) + ' if next is right';
  }

  function updateModeTag() {
    var base = state.mode === 'unlimited' ? 'Unlimited' : ('Daily · ' + state.date);
    var setBit = ' · Round ' + (state.setIndex + 1) + '/' + SETS;
    var themeBit = state.themeSolved ? ' · Theme ✓' : '';
    $('mode-tag').textContent = base + setBit + themeBit;
  }

  function updateGuessPlaceholders() {
    var subject = currentSubject();
    var personInput = $('guess-person');
    var themeInput = $('guess-theme');
    if (personInput) {
      if (state.personSolved[state.setIndex]) {
        personInput.placeholder = allPersonsSolved() ? 'All subjects solved' : 'Subject solved — next round…';
        personInput.disabled = true;
        $('submit-person').disabled = true;
      } else {
        personInput.placeholder = 'Who is this round’s person?';
        personInput.disabled = false;
        $('submit-person').disabled = false;
      }
    }
    if (themeInput) {
      if (state.themeSolved) {
        themeInput.placeholder = 'Theme solved';
        themeInput.disabled = true;
        $('submit-theme').disabled = true;
      } else {
        themeInput.placeholder = 'Theme? (anytime)';
        themeInput.disabled = false;
        $('submit-theme').disabled = false;
      }
    }
  }

  // 18-cell continuous gallery: 3 rows (sets) × 6 cards. Past sets clear; future veiled.
  function renderGallery(pulseKey) {
    var host = $('gallery');
    host.textContent = '';
    host.classList.add('gallery-18');
    if (!state.pack) return;

    for (var s = 0; s < SETS; s++) {
      for (var c = 1; c <= CARDS; c++) {
        var subject = state.pack.subjects[s];
        var entry = root.PortraitPuzzles.imageAt(subject, c);
        var cell = document.createElement('div');
        cell.className = 'gallery-cell';
        var revealed;
        if (s < state.setIndex || state.personSolved[s]) {
          revealed = c <= (state.shownInSet[s] || CARDS);
          if (state.personSolved[s]) revealed = true;
        } else if (s === state.setIndex) {
          revealed = c <= state.shownInSet[s];
        } else {
          revealed = false;
        }
        // Future sets stay fully hidden until reached.
        if (s > state.setIndex && !state.personSolved[s]) revealed = false;

        cell.classList.toggle('revealed', revealed);
        cell.classList.toggle('hidden-clue', !revealed);
        cell.classList.toggle('set-done', !!state.personSolved[s]);
        cell.classList.toggle('set-future', s > state.setIndex && !state.personSolved[s]);
        var key = s + '-' + c;
        if (pulseKey && pulseKey === key) cell.classList.add('just-revealed');
        cell.setAttribute('aria-label',
          'Round ' + (s + 1) + ', clue ' + c + (revealed ? ', revealed' : ', hidden'));

        var img = document.createElement('img');
        img.src = entry && entry.src ? entry.src : '';
        img.alt = '';
        img.draggable = false;
        cell.appendChild(img);

        if (!revealed) {
          var veil = document.createElement('span');
          veil.className = 'veil';
          veil.setAttribute('aria-hidden', 'true');
          cell.appendChild(veil);
        }
        host.appendChild(cell);
      }
    }
    updateLiveScore();
    updateModeTag();
    updateGuessPlaceholders();
  }

  function persistProgress() {
    if (state.mode !== 'daily' || !state.date) return;
    setJson(PROGRESS_KEY, {
      date: state.date,
      packId: state.pack && state.pack.id,
      setIndex: state.setIndex,
      shownInSet: state.shownInSet.slice(),
      personSolved: state.personSolved.slice(),
      themeSolved: state.themeSolved,
      totalGuesses: state.totalGuesses,
      finished: state.finished,
    });
  }

  function clearProgress() {
    try { localStorage.removeItem(PROGRESS_KEY); } catch (e) { /* ignore */ }
  }

  function markPlayed(score) {
    if (state.mode !== 'daily' || !state.date) return;
    var played = getJson(PLAYED_KEY, []);
    if (played.indexOf(state.date) < 0) {
      played.push(state.date);
      setJson(PLAYED_KEY, played);
    }
    var scores = getJson(SCORES_KEY, {});
    var prev = scores[state.date];
    if (typeof prev !== 'number' || score > prev) scores[state.date] = score;
    setJson(SCORES_KEY, scores);

    var best = Number(localStorage.getItem(BEST_KEY) || 0);
    if (score > best) localStorage.setItem(BEST_KEY, String(score));
    updateStreak();
  }

  function updateStreak() {
    var played = getJson(PLAYED_KEY, []).slice().sort();
    if (!played.length) {
      localStorage.setItem(STREAK_KEY, '0');
      return 0;
    }
    var today = root.PortraitDaily.gameDate(new Date());
    var cursor = today;
    if (played.indexOf(today) < 0) {
      var y = new Date(today + 'T12:00:00Z');
      y.setUTCDate(y.getUTCDate() - 1);
      cursor = y.toISOString().slice(0, 10);
    }
    var streak = 0;
    while (played.indexOf(cursor) >= 0) {
      streak++;
      var d = new Date(cursor + 'T12:00:00Z');
      d.setUTCDate(d.getUTCDate() - 1);
      cursor = d.toISOString().slice(0, 10);
    }
    localStorage.setItem(STREAK_KEY, String(streak));
    return streak;
  }

  function refreshHomeStats() {
    updateStreak();
    $('streak').textContent = localStorage.getItem(STREAK_KEY) || '0';
    $('best').textContent = localStorage.getItem(BEST_KEY) || '0';
    var today = root.PortraitDaily.gameDate(new Date());
    var played = getJson(PLAYED_KEY, []);
    $('play-daily').textContent = played.indexOf(today) >= 0 ? 'Replay today' : 'Play today';
  }

  function revealNextInSet() {
    var shown = state.shownInSet[state.setIndex] || 1;
    if (shown >= CARDS) return false;
    state.shownInSet[state.setIndex] = shown + 1;
    persistProgress();
    renderGallery(state.setIndex + '-' + state.shownInSet[state.setIndex]);
    return true;
  }

  function advanceAfterPerson() {
    if (state.setIndex < SETS - 1) {
      state.setIndex += 1;
      if (!state.shownInSet[state.setIndex]) state.shownInSet[state.setIndex] = 1;
      persistProgress();
      renderGallery(state.setIndex + '-1');
      say('Next round — new person.', true);
      $('guess-person').focus();
      return;
    }
    // Last subject solved.
    if (state.themeSolved) {
      finishRun();
      return;
    }
    persistProgress();
    renderGallery();
    say('All three people solved — name the theme to finish.', true);
    $('guess-theme').focus();
  }

  function maybeFinish() {
    if (runComplete()) finishRun();
  }

  function submitPerson() {
    if (state.finished || !state.pack) return;
    if (state.personSolved[state.setIndex]) {
      say(allPersonsSolved() ? 'Subjects done — try the theme.' : 'Already solved this round.');
      return;
    }
    var raw = $('guess-person').value;
    if (!String(raw || '').trim()) {
      say('Type a person guess.');
      return;
    }
    state.totalGuesses += 1;
    var subject = currentSubject();
    if (root.PortraitPuzzles.matchGuess(subject, raw)) {
      state.personSolved[state.setIndex] = true;
      // Reveal remaining cards in the set once solved.
      state.shownInSet[state.setIndex] = CARDS;
      $('guess-person').value = '';
      persistProgress();
      updateLiveScore();
      say('Correct — ' + subject.name + '!', true);
      setTimeout(function () { advanceAfterPerson(); maybeFinish(); }, 450);
      return;
    }
    $('guess-person').value = '';
    persistProgress();
    updateLiveScore();
    if ((state.shownInSet[state.setIndex] || 1) >= CARDS) {
      say('Not quite — all six clues are open. Keep guessing.');
      return;
    }
    say('Not yet — another clue opens.');
    revealNextInSet();
  }

  function submitTheme() {
    if (state.finished || !state.pack) return;
    if (state.themeSolved) {
      say('Theme already solved.', true);
      return;
    }
    var raw = $('guess-theme').value;
    if (!String(raw || '').trim()) {
      say('Type a theme guess.');
      return;
    }
    state.totalGuesses += 1;
    if (root.PortraitPuzzles.matchTheme(state.pack, raw)) {
      state.themeSolved = true;
      $('guess-theme').value = '';
      persistProgress();
      updateLiveScore();
      updateGuessPlaceholders();
      updateModeTag();
      say('Theme locked — ' + state.pack.theme.name + '!', true);
      if (allPersonsSolved()) {
        setTimeout(finishRun, 450);
      }
      return;
    }
    $('guess-theme').value = '';
    persistProgress();
    updateLiveScore();
    say('Theme not quite — keep playing.');
  }

  function finishRun() {
    state.finished = true;
    // Ensure all cards count as revealed for share grid.
    for (var i = 0; i < SETS; i++) {
      if (state.personSolved[i]) state.shownInSet[i] = CARDS;
    }
    var total = root.PortraitScoring.totalScore(state.totalGuesses);
    if (state.mode === 'daily') {
      markPlayed(total);
      clearProgress();
    } else {
      var best = Number(localStorage.getItem(BEST_KEY) || 0);
      if (total > best) localStorage.setItem(BEST_KEY, String(total));
    }
    showResults(total);
  }

  function showResults(total) {
    showScreen('result');
    var names = state.pack.subjects.map(function (s) { return s.name; }).join(' · ');
    $('result-title').textContent = state.pack.theme.name + ' · ' + names;
    $('final-score').textContent = String(total);
    var notes = [];
    if (state.pack.reveal) notes.push(state.pack.reveal);
    state.pack.subjects.forEach(function (s) {
      if (s.reveal) notes.push(s.reveal);
    });
    $('reveal-note').textContent = notes.join(' ');
    var text = root.PortraitScoring.buildShareText({
      mode: state.mode,
      date: state.mode === 'daily' ? state.date : '',
      score: total,
      totalGuesses: state.totalGuesses,
      themeSolved: state.themeSolved,
      revealedPerSet: state.shownInSet,
      url: SITE_URL,
    });
    $('share-preview').textContent = text;
    $('again-unlimited').hidden = state.mode !== 'unlimited';
  }

  function share() {
    var text = $('share-preview').textContent || '';
    if (root.navigator && navigator.share) {
      navigator.share({ text: text }).catch(function () {});
      return;
    }
    if (root.navigator && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        $('share').textContent = 'Copied';
        setTimeout(function () { $('share').textContent = 'Share results'; }, 1600);
      }, function () {});
    }
  }

  function resetPlayUi() {
    $('guess-person').value = '';
    $('guess-theme').value = '';
    say('');
  }

  function beginPack(mode, pack, date, resume) {
    if (!pack) {
      $('loading').hidden = false;
      $('loading').textContent = 'No packs available yet.';
      return;
    }
    state.mode = mode;
    state.pack = pack;
    state.date = date || '';
    state.setIndex = resume && typeof resume.setIndex === 'number' ? resume.setIndex : 0;
    state.shownInSet = resume && Array.isArray(resume.shownInSet)
      ? resume.shownInSet.slice()
      : [1, 0, 0];
    if (!state.shownInSet[state.setIndex]) state.shownInSet[state.setIndex] = 1;
    state.personSolved = resume && Array.isArray(resume.personSolved)
      ? resume.personSolved.slice()
      : [false, false, false];
    state.themeSolved = !!(resume && resume.themeSolved);
    state.totalGuesses = resume && resume.totalGuesses ? resume.totalGuesses : 0;
    state.finished = !!(resume && resume.finished);

    resetPlayUi();
    $('loading').hidden = true;

    if (state.finished && state.mode === 'daily') {
      showResults(root.PortraitScoring.totalScore(state.totalGuesses));
      return;
    }
    showScreen('play');
    renderGallery();
    persistProgress();
    if (!state.personSolved[state.setIndex]) $('guess-person').focus();
    else if (!state.themeSolved) $('guess-theme').focus();
  }

  function startDaily() {
    var resolved = root.PortraitDaily.resolveDaily(root.PortraitPuzzles);
    if (resolved.missing) {
      $('loading').hidden = false;
      $('loading').textContent = 'Today’s scheduled pack is missing from the puzzle store.';
      showScreen('home');
      return;
    }
    var progress = getJson(PROGRESS_KEY, null);
    var resume = null;
    if (progress && progress.date === resolved.date && progress.packId === resolved.pack.id && !progress.finished) {
      resume = progress;
    }
    beginPack('daily', resolved.pack, resolved.date, resume);
  }

  function startUnlimited() {
    var daily = root.PortraitDaily.resolveDaily(root.PortraitPuzzles);
    var pack = root.PortraitDaily.pickUnlimited(root.PortraitPuzzles, daily.pack && daily.pack.id);
    beginPack('unlimited', pack, '', null);
  }

  function goHome() {
    refreshHomeStats();
    showScreen('home');
  }

  $('play-daily').onclick = startDaily;
  $('play-unlimited').onclick = startUnlimited;
  $('home-link').onclick = function () { root.location.href = '../'; };
  $('quit-play').onclick = goHome;
  $('submit-person').onclick = submitPerson;
  $('submit-theme').onclick = submitTheme;
  $('guess-person').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); submitPerson(); }
  });
  $('guess-theme').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); submitTheme(); }
  });
  $('share').onclick = share;
  $('result-home').onclick = goHome;
  $('again-unlimited').onclick = startUnlimited;

  root.PortraitPuzzles.load().then(function () {
    $('loading').hidden = true;
    refreshHomeStats();
    showScreen('home');
  });
})(typeof window !== 'undefined' ? window : globalThis);
