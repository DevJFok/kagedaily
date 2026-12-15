/* Gallery daily play — theme pack of 3 rounds × 6 cards, one set visible at a time. */
(function (root) {
  'use strict';

  // Legacy portrait_* keys: renaming would wipe streaks/progress; UI says Gallery.
  var PLAYED_KEY = 'portrait_played';
  var SCORES_KEY = 'portrait_scores';
  var BEST_KEY = 'portrait_best';
  var STREAK_KEY = 'portrait_streak';
  var PROGRESS_KEY = 'portrait_progress';
  var SITE_URL = 'https://staging.kagedaily.com/gallery/';
  var SETS = root.GalleryScoring.SETS_PER_PACK;
  var CARDS = root.GalleryScoring.CARDS_PER_SET;
  var POST_REVEAL_MAX = root.GalleryScoring.POST_REVEAL_MAX_GUESSES;
  var ROOM_ROUND_MS = 30 * 60 * 1000;

  var $ = function (id) { return document.getElementById(id); };
  var roomCode = null;
  var remoteSchedule = Object.create(null);
  var state = {
    mode: 'daily',
    pack: null,
    date: '',
    setIndex: 0,
    shownInSet: [1, 0, 0],
    // Person guesses made after all 6 cards in that set are already open.
    postRevealGuesses: [0, 0, 0],
    personSolved: [false, false, false],
    personGivenUp: [false, false, false],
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

  function roundDone(i) {
    return !!(state.personSolved[i] || state.personGivenUp[i]);
  }

  function allRoundsDone() {
    for (var i = 0; i < SETS; i++) {
      if (!roundDone(i)) return false;
    }
    return true;
  }

  function personsSolvedCount() {
    var n = 0;
    for (var i = 0; i < SETS; i++) if (state.personSolved[i]) n += 1;
    return n;
  }

  function setFullyRevealed(i) {
    return (state.shownInSet[i] || 0) >= CARDS || roundDone(i);
  }

  function postRevealLeft(i) {
    var used = state.postRevealGuesses[i] || 0;
    return Math.max(0, POST_REVEAL_MAX - used);
  }

  function runComplete() {
    return allRoundsDone() && state.themeSolved;
  }

  function scoreNow() {
    return root.GalleryScoring.totalScore(state.totalGuesses, personsSolvedCount());
  }

  function updateLiveScore() {
    if (state.finished) {
      $('score-live').textContent = String(scoreNow());
      return;
    }
    $('score-live').textContent =
      state.totalGuesses + ' guesses · ' +
      root.GalleryScoring.potentialScore(state.totalGuesses) + ' if next is right';
  }

  function updateModeTag() {
    var base = state.mode === 'unlimited' ? 'Unlimited' : ('Daily · ' + state.date);
    var setBit = ' · Round ' + (state.setIndex + 1) + '/' + SETS;
    var themeBit = state.themeSolved ? ' · Theme ✓' : '';
    $('mode-tag').textContent = base + setBit + themeBit;
  }

  function updateGuessPlaceholders() {
    var personInput = $('guess-person');
    var themeInput = $('guess-theme');
    var giveUpBtn = $('give-up-person');
    var personLocked = roundDone(state.setIndex) || allRoundsDone();

    if (personInput) {
      if (allRoundsDone()) {
        personInput.placeholder = 'Rounds done — name the theme';
        personInput.disabled = true;
        $('submit-person').disabled = true;
      } else if (state.personSolved[state.setIndex]) {
        personInput.placeholder = 'Subject solved — next round…';
        personInput.disabled = true;
        $('submit-person').disabled = true;
      } else if (state.personGivenUp[state.setIndex]) {
        personInput.placeholder = 'Gave up — next round…';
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
    if (giveUpBtn) {
      giveUpBtn.hidden = personLocked || state.finished;
      giveUpBtn.disabled = personLocked || state.finished;
    }
  }

  // One set of six at a time (3×2). Past/future rounds are not shown.
  function renderGallery(pulseCard) {
    var host = $('gallery');
    host.textContent = '';
    host.classList.remove('gallery-18');
    host.classList.add('gallery-set');
    if (!state.pack) return;

    var s = state.setIndex;
    var subject = state.pack.subjects[s];
    var shown = state.shownInSet[s] || 1;
    if (roundDone(s)) shown = CARDS;

    for (var c = 1; c <= CARDS; c++) {
      var entry = root.GalleryPuzzles.imageAt(subject, c);
      var cell = document.createElement('div');
      cell.className = 'gallery-cell';
      var revealed = c <= shown;
      cell.classList.toggle('revealed', revealed);
      cell.classList.toggle('hidden-clue', !revealed);
      cell.classList.toggle('set-done', !!state.personSolved[s]);
      cell.classList.toggle('set-given-up', !!state.personGivenUp[s]);
      if (pulseCard && pulseCard === c) cell.classList.add('just-revealed');
      cell.setAttribute('aria-label',
        'Clue ' + c + (revealed ? ', revealed' : ', hidden'));

      var img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      if (root.GalleryImageLibrary && entry) {
        root.GalleryImageLibrary.applyToImg(img, entry);
      } else {
        img.src = entry && entry.src ? entry.src : '';
      }
      cell.appendChild(img);

      if (!revealed) {
        var veil = document.createElement('span');
        veil.className = 'veil';
        veil.setAttribute('aria-hidden', 'true');
        cell.appendChild(veil);
      }
      host.appendChild(cell);
    }
    updateLiveScore();
    updateModeTag();
    updateGuessPlaceholders();
  }

  function persistProgress() {
    if (roomCode || state.mode !== 'daily' || !state.date) return;
    setJson(PROGRESS_KEY, {
      date: state.date,
      packId: state.pack && state.pack.id,
      setIndex: state.setIndex,
      shownInSet: state.shownInSet.slice(),
      postRevealGuesses: state.postRevealGuesses.slice(),
      personSolved: state.personSolved.slice(),
      personGivenUp: state.personGivenUp.slice(),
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
    var today = root.GalleryDaily.gameDate(new Date());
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
    var today = root.GalleryDaily.gameDate(new Date());
    var played = getJson(PLAYED_KEY, []);
    $('play-daily').textContent = played.indexOf(today) >= 0 ? 'Replay today' : 'Play today';
  }

  function revealNextInSet() {
    var shown = state.shownInSet[state.setIndex] || 1;
    if (shown >= CARDS) return false;
    state.shownInSet[state.setIndex] = shown + 1;
    persistProgress();
    renderGallery(state.shownInSet[state.setIndex]);
    return true;
  }

  function advanceAfterRound() {
    if (state.setIndex < SETS - 1) {
      state.setIndex += 1;
      if (!state.shownInSet[state.setIndex]) state.shownInSet[state.setIndex] = 1;
      persistProgress();
      renderGallery(1);
      say('Next round — new set of six.', true);
      if (!roundDone(state.setIndex)) $('guess-person').focus();
      else if (!state.themeSolved) $('guess-theme').focus();
      return;
    }
    if (state.themeSolved) {
      finishRun();
      return;
    }
    persistProgress();
    renderGallery();
    say('Rounds done — name the theme to finish.', true);
    $('guess-theme').focus();
  }

  function maybeFinish() {
    if (runComplete()) finishRun();
  }

  function submitPerson() {
    if (state.finished || !state.pack) return;
    if (allRoundsDone()) {
      say('Rounds done — try the theme.');
      return;
    }
    if (roundDone(state.setIndex)) {
      say('This round is already closed.');
      return;
    }
    var raw = $('guess-person').value;
    if (!String(raw || '').trim()) {
      say('Type a person guess.');
      return;
    }
    state.totalGuesses += 1;
    var subject = currentSubject();
    if (root.GalleryPuzzles.matchGuess(subject, raw)) {
      state.personSolved[state.setIndex] = true;
      state.shownInSet[state.setIndex] = CARDS;
      $('guess-person').value = '';
      persistProgress();
      updateLiveScore();
      say('Correct — ' + subject.name + '!', true);
      setTimeout(function () { advanceAfterRound(); maybeFinish(); }, 450);
      return;
    }
    $('guess-person').value = '';
    persistProgress();
    updateLiveScore();
    if ((state.shownInSet[state.setIndex] || 1) >= CARDS) {
      state.postRevealGuesses[state.setIndex] =
        (state.postRevealGuesses[state.setIndex] || 0) + 1;
      persistProgress();
      var left = postRevealLeft(state.setIndex);
      if (left <= 0) {
        say('Out of post-reveal guesses — moving on.');
        setTimeout(function () {
          forceCloseRound('exhausted');
        }, 450);
        return;
      }
      say(
        'Not quite — all six clues are open. ' +
          left + (left === 1 ? ' guess' : ' guesses') +
          ' left, or give up this person.'
      );
      updateGuessPlaceholders();
      return;
    }
    revealNextInSet();
    if (setFullyRevealed(state.setIndex)) {
      say(
        'All six clues are open — ' + POST_REVEAL_MAX +
          ' more person guesses, then we move on. Or give up.'
      );
    } else {
      say('Not yet — another clue opens.');
    }
  }

  // Close the current person round without a solve.
  // reason: 'give-up' applies the early-bailout guess penalty; 'exhausted'
  // (3 wrongs after full reveal) does not — those guesses already counted.
  function forceCloseRound(reason) {
    if (state.finished || !state.pack) return;
    if (allRoundsDone() || roundDone(state.setIndex)) return;
    var subject = currentSubject();
    state.personGivenUp[state.setIndex] = true;
    state.shownInSet[state.setIndex] = CARDS;
    if (reason === 'give-up') {
      state.totalGuesses += root.GalleryScoring.GIVE_UP_GUESS_PENALTY;
    }
    $('guess-person').value = '';
    persistProgress();
    updateLiveScore();
    if (reason === 'exhausted') {
      say('Time’s up — it was ' + subject.name + '.', false);
    } else {
      say('Gave up — it was ' + subject.name + '.', false);
    }
    setTimeout(function () { advanceAfterRound(); maybeFinish(); }, 700);
  }

  function giveUpPerson() {
    if (state.finished || !state.pack) return;
    if (allRoundsDone() || roundDone(state.setIndex)) return;
    forceCloseRound('give-up');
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
    if (root.GalleryPuzzles.matchTheme(state.pack, raw)) {
      state.themeSolved = true;
      $('guess-theme').value = '';
      persistProgress();
      updateLiveScore();
      updateGuessPlaceholders();
      updateModeTag();
      say('Theme locked — ' + state.pack.theme.name + '!', true);
      if (allRoundsDone()) {
        setTimeout(finishRun, 450);
      }
      return;
    }
    $('guess-theme').value = '';
    persistProgress();
    updateLiveScore();
    say('Theme not quite — keep playing.');
  }

  // Score API categories: lowercase words only (same rules as Entendre/Staircase).
  function scoreCategory(raw, fallback) {
    var s = String(raw || '').toLowerCase().replace(/[^a-z]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^[a-z]+( [a-z]+)*$/.test(s)) return s;
    return fallback;
  }

  function postDailyScore(total) {
    if (state.mode !== 'daily' || roomCode || !state.date) return;
    try {
      var theme = scoreCategory(state.pack && state.pack.theme && state.pack.theme.name, 'gallery');
      if (root.postScore) root.postScore(state.date, theme, 'gallery', total, 'daily', '00001', 'gallery');
    } catch (e) { /* never stops the results card */ }
    if ($('saveNote')) {
      $('saveNote').textContent = root.postScore ? 'Score saved.' : 'Score kept on this device.';
    }
  }

  function finishRun() {
    state.finished = true;
    for (var i = 0; i < SETS; i++) {
      if (roundDone(i)) state.shownInSet[i] = CARDS;
    }
    var total = scoreNow();
    if (roomCode) {
      showResults(total);
      if (root.GalleryRooms) root.GalleryRooms.finished(total, {});
      return;
    }
    if (state.mode === 'daily') {
      markPlayed(total);
      clearProgress();
      showResults(total);
      postDailyScore(total);
      return;
    }
    var best = Number(localStorage.getItem(BEST_KEY) || 0);
    if (total > best) localStorage.setItem(BEST_KEY, String(total));
    showResults(total);
  }

  function showResults(total) {
    showScreen('result');
    var themeName = state.pack.theme.name;
    $('result-title').textContent = 'Fun fact · ' + themeName;

    var funEl = $('fun-fact');
    var packFact = state.pack.funFact || '';
    if (funEl) {
      funEl.textContent = packFact ||
        (state.pack.reveal || ('Theme: ' + themeName + '.'));
    }

    var subjectsEl = $('fun-fact-subjects');
    if (subjectsEl) {
      subjectsEl.textContent = '';
      state.pack.subjects.forEach(function (s, i) {
        var li = document.createElement('li');
        var status = state.personSolved[i]
          ? ''
          : (state.personGivenUp[i] ? ' (moved on)' : '');
        var bit = s.funFact || s.reveal || '';
        li.textContent = s.name + status + (bit ? ' — ' + bit : '');
        subjectsEl.appendChild(li);
      });
    }

    $('final-score').textContent = String(total);
    var meta = $('result-meta');
    if (meta) {
      meta.textContent =
        state.totalGuesses + ' guesses · ' +
        personsSolvedCount() + '/' + SETS + ' people · ' +
        (state.themeSolved ? 'theme ✓' : 'theme —');
    }
    var text = root.GalleryScoring.buildShareText({
      mode: state.mode,
      date: state.mode === 'daily' ? state.date : '',
      score: total,
      totalGuesses: state.totalGuesses,
      themeSolved: state.themeSolved,
      personSolved: state.personSolved,
      personGivenUp: state.personGivenUp,
      revealedPerSet: state.shownInSet,
      url: SITE_URL,
    });
    $('share-preview').textContent = text;
    $('again-unlimited').hidden = state.mode !== 'unlimited' || !!roomCode;
    if ($('privateRoomEnd')) $('privateRoomEnd').hidden = !!roomCode;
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

  function beginPack(mode, pack, date, resume, opts) {
    opts = opts || {};
    if (!pack) {
      $('loading').hidden = false;
      $('loading').textContent = 'No packs available yet.';
      return;
    }
    state.mode = mode;
    state.pack = pack;
    state.date = date || '';
    roomCode = opts.roomCode || null;
    state.setIndex = resume && typeof resume.setIndex === 'number' ? resume.setIndex : 0;
    state.shownInSet = resume && Array.isArray(resume.shownInSet)
      ? resume.shownInSet.slice()
      : [1, 0, 0];
    if (!state.shownInSet[state.setIndex]) state.shownInSet[state.setIndex] = 1;
    state.postRevealGuesses = resume && Array.isArray(resume.postRevealGuesses)
      ? resume.postRevealGuesses.slice()
      : [0, 0, 0];
    while (state.postRevealGuesses.length < SETS) state.postRevealGuesses.push(0);
    state.personSolved = resume && Array.isArray(resume.personSolved)
      ? resume.personSolved.slice()
      : [false, false, false];
    state.personGivenUp = resume && Array.isArray(resume.personGivenUp)
      ? resume.personGivenUp.slice()
      : [false, false, false];
    state.themeSolved = !!(resume && resume.themeSolved);
    state.totalGuesses = resume && resume.totalGuesses ? resume.totalGuesses : 0;
    state.finished = !!(resume && resume.finished);

    resetPlayUi();
    $('loading').hidden = true;

    if (state.finished && state.mode === 'daily' && !roomCode) {
      showResults(scoreNow());
      return;
    }
    showScreen('play');
    renderGallery();
    if (!roomCode) persistProgress();
    if (!roundDone(state.setIndex)) $('guess-person').focus();
    else if (!state.themeSolved) $('guess-theme').focus();
  }

  function loadSchedule() {
    var day = root.GalleryDaily.gameDate(new Date());
    var url = '/api/archive?game=gallery&day=' + encodeURIComponent(day);
    return fetch(url, { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('schedule ' + r.status);
        return r.json();
      })
      .then(function (j) {
        remoteSchedule = root.GalleryDaily.parseSchedule(j.archiveRows || []);
        return remoteSchedule;
      })
      .catch(function () {
        remoteSchedule = remoteSchedule || Object.create(null);
        return remoteSchedule;
      });
  }

  function startRoom(code, puzzle) {
    var packId = puzzle && puzzle.packId;
    var pack = packId && root.GalleryPuzzles.getPackById
      ? root.GalleryPuzzles.getPackById(packId)
      : null;
    if (!pack) {
      var resolved = root.GalleryDaily.resolveDaily(root.GalleryPuzzles, puzzle && puzzle.date, remoteSchedule);
      pack = resolved.pack;
    }
    beginPack('daily', pack, (puzzle && puzzle.date) || root.GalleryDaily.gameDate(new Date()), null, {
      roomCode: code
    });
  }

  function startDaily() {
    var resolved = root.GalleryDaily.resolveDaily(root.GalleryPuzzles, null, remoteSchedule);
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
    var daily = root.GalleryDaily.resolveDaily(root.GalleryPuzzles, null, remoteSchedule);
    var pack = root.GalleryDaily.pickUnlimited(root.GalleryPuzzles, daily.pack && daily.pack.id);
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
  $('give-up-person').onclick = giveUpPerson;
  $('guess-person').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); submitPerson(); }
  });
  $('guess-theme').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); submitTheme(); }
  });
  $('share').onclick = share;
  $('result-home').onclick = goHome;
  $('again-unlimited').onclick = startUnlimited;

  var puzzlesReady = root.GalleryPuzzles.load();
  var libraryReady = root.GalleryImageLibrary
    ? root.GalleryImageLibrary.load({ endpoint: '/api/gallery-images' })
    : Promise.resolve(null);
  var scheduleReady = loadSchedule();
  Promise.all([puzzlesReady, libraryReady, scheduleReady]).then(function () {
    $('loading').hidden = true;
    refreshHomeStats();
    showScreen('home');
    if (!root.PrivateRooms) return;
    root.PrivateRooms.mount({
      gameId: 'gallery',
      apiName: 'GalleryRooms',
      nickKey: 'gallery_nick',
      roundMs: ROOM_ROUND_MS,
      untimed: true,
      gameDate: function () { return root.GalleryDaily.gameDate(new Date()); },
      getPuzzle: function () {
        var resolved = root.GalleryDaily.resolveDaily(root.GalleryPuzzles, null, remoteSchedule);
        if (!resolved.pack) throw new Error('Today’s Gallery pack is not ready yet.');
        return { packId: resolved.pack.id, date: resolved.date };
      },
      startRound: function (code, puzzle) {
        startRoom(code, puzzle);
      },
      hideOverlays: function () {
        /* room overlays sit above screens */
      },
      onCloseToStart: function () {
        if (!state.finished) showScreen('home');
        else showScreen('result');
      }
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
