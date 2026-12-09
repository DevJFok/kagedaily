/* Portrait daily play. Progress lives in localStorage for the prototype. */
(function (root) {
  'use strict';

  var PLAYED_KEY = 'portrait_played';
  var SCORES_KEY = 'portrait_scores';
  var BEST_KEY = 'portrait_best';
  var STREAK_KEY = 'portrait_streak';
  var PROGRESS_KEY = 'portrait_progress';
  var SITE_URL = 'https://kagedaily.com/portrait/';

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    mode: 'daily', // daily | unlimited
    subject: null,
    date: '',
    shown: 1, // 1..6 count of gallery cells revealed (clear)
    solved: false,
    wrongGuesses: 0,
    guessScore: 0,
    mediumCorrect: 0,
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
    ['home', 'play', 'bonus', 'result'].forEach(function (name) {
      var el = $(name);
      if (el) el.hidden = name !== id;
    });
  }

  function potentialScore() {
    return root.PortraitScoring.guessScore(state.shown);
  }

  function updateLiveScore() {
    if (state.solved) {
      $('score-live').textContent = String(state.guessScore);
      return;
    }
    $('score-live').textContent = potentialScore() + ' if correct';
  }

  function imageEntry(index1) {
    return root.PortraitPuzzles.imageAt(state.subject, index1);
  }

  function imageSrc(index1) {
    var entry = imageEntry(index1);
    return entry && entry.src ? entry.src : '';
  }

  // All six cells stay in the grid. Unrevealed cells stay blurred/hidden; wrong guesses clear the next.
  function renderGallery(pulseIndex) {
    var host = $('gallery');
    host.textContent = '';
    for (var i = 1; i <= root.PortraitScoring.IMAGE_COUNT; i++) {
      var cell = document.createElement('div');
      cell.className = 'gallery-cell';
      var revealed = i <= state.shown;
      cell.classList.toggle('revealed', revealed);
      cell.classList.toggle('hidden-clue', !revealed);
      if (pulseIndex && i === pulseIndex) cell.classList.add('just-revealed');
      cell.setAttribute('aria-label', revealed
        ? ('Clue ' + i + ' of 6, revealed')
        : ('Clue ' + i + ' of 6, still hidden'));

      var img = document.createElement('img');
      img.src = imageSrc(i);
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
    updateLiveScore();
  }

  function persistProgress() {
    if (state.mode !== 'daily' || !state.date) return;
    setJson(PROGRESS_KEY, {
      date: state.date,
      subjectId: state.subject && state.subject.id,
      shown: state.shown,
      wrongGuesses: state.wrongGuesses,
      solved: state.solved,
      finished: state.finished,
      guessScore: state.guessScore,
      mediumCorrect: state.mediumCorrect,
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
    // If today not finished yet, streak counts through yesterday.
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

  function revealNext() {
    if (state.shown >= root.PortraitScoring.IMAGE_COUNT) return false;
    state.shown += 1;
    persistProgress();
    renderGallery(state.shown);
    return true;
  }

  function submitGuess() {
    if (state.finished || state.solved || !state.subject) return;
    var raw = $('guess').value;
    if (!String(raw || '').trim()) {
      say('Type a guess.');
      return;
    }
    if (root.PortraitPuzzles.matchGuess(state.subject, raw)) {
      state.solved = true;
      state.guessScore = root.PortraitScoring.guessScore(state.shown);
      persistProgress();
      say('Correct!', true);
      $('guess').value = '';
      $('guess').disabled = true;
      $('submit-guess').disabled = true;
      updateLiveScore();
      setTimeout(function () { openMediumBonus(); }, 450);
      return;
    }
    state.wrongGuesses += 1;
    $('guess').value = '';
    if (state.shown >= root.PortraitScoring.IMAGE_COUNT) {
      say('Not quite — all six images are open. Keep guessing.');
      persistProgress();
      return;
    }
    say('Not yet — another image opens.');
    revealNext();
  }

  function openMediumBonus() {
    var count = state.shown;
    var host = $('medium-list');
    host.textContent = '';
    $('bonus-prompt').textContent = count === 1
      ? 'What type is this revealed card — item or place category? (+10 if correct)'
      : ('Name the type of each of the ' + count + ' revealed cards — item or place category (+10 each).');
    $('bonus-msg').textContent = '';

    for (var i = 1; i <= count; i++) {
      var entry = imageEntry(i);
      var row = document.createElement('div');
      row.className = 'medium-row';
      row.dataset.index = String(i);

      var thumb = document.createElement('img');
      thumb.className = 'medium-thumb';
      thumb.src = entry && entry.src ? entry.src : '';
      thumb.alt = 'Revealed card ' + i;
      thumb.draggable = false;
      row.appendChild(thumb);

      var fields = document.createElement('div');
      var label = document.createElement('label');
      label.setAttribute('for', 'medium-input-' + i);
      label.textContent = 'Card ' + i + ' · type';
      var input = document.createElement('input');
      input.id = 'medium-input-' + i;
      input.type = 'text';
      input.inputMode = 'text';
      input.autocomplete = 'off';
      input.autocapitalize = 'sentences';
      input.spellcheck = false;
      input.placeholder = 'e.g. casino, sports car…';
      input.setAttribute('aria-label', 'Type for card ' + i);
      fields.appendChild(label);
      fields.appendChild(input);
      row.appendChild(fields);
      host.appendChild(row);
    }

    showScreen('bonus');
    var first = $('medium-input-1');
    if (first) first.focus();
  }

  function submitMediumBonus(skip) {
    if (state.finished) return;
    var correct = 0;
    var asked = state.shown;

    if (!skip) {
      for (var i = 1; i <= asked; i++) {
        var input = $('medium-input-' + i);
        var row = input && input.closest ? input.closest('.medium-row') : null;
        var entry = imageEntry(i);
        var ok = root.PortraitPuzzles.matchMedium(entry, input ? input.value : '');
        if (ok) correct += 1;
        if (row) {
          row.classList.toggle('ok', ok);
          row.classList.toggle('bad', !ok);
          var note = row.querySelector('.medium-answer');
          if (!note) {
            note = document.createElement('div');
            note.className = 'medium-answer';
            var fields = row.children[1];
            if (fields) fields.appendChild(note);
          }
          note.textContent = ok
            ? ('Yes — ' + (entry && entry.medium ? entry.medium : 'correct'))
            : ('Answer: ' + (entry && entry.medium ? entry.medium : '—'));
        }
      }
      $('bonus-msg').textContent = correct + ' of ' + asked + ' types correct (+'
        + root.PortraitScoring.mediumBonus(correct) + ').';
      $('bonus-msg').classList.toggle('ok', correct > 0);
      setTimeout(function () { finishRound(correct); }, 700);
      return;
    }

    finishRound(0);
  }

  function finishRound(mediumCorrect) {
    state.mediumCorrect = Number(mediumCorrect) || 0;
    state.finished = true;
    var total = root.PortraitScoring.totalScore(state.shown, state.mediumCorrect);
    if (state.mode === 'daily') {
      markPlayed(total);
      clearProgress();
    } else {
      var best = Number(localStorage.getItem(BEST_KEY) || 0);
      if (total > best) localStorage.setItem(BEST_KEY, String(total));
    }
    showResults(total);
  }

  function hideResultMediums() {
    var panel = $('result-mediums');
    var btn = $('show-mediums');
    if (panel) {
      panel.hidden = true;
      panel.textContent = '';
    }
    if (btn) {
      btn.setAttribute('aria-expanded', 'false');
      btn.textContent = 'Show type answers';
    }
  }

  function renderResultMediums() {
    var host = $('result-mediums');
    if (!host || !state.subject) return;
    host.textContent = '';
    var count = Math.max(1, Math.min(state.shown || 1, root.PortraitScoring.IMAGE_COUNT));
    for (var i = 1; i <= count; i++) {
      var entry = imageEntry(i);
      var row = document.createElement('div');
      row.className = 'result-medium-row';

      var thumb = document.createElement('img');
      thumb.className = 'medium-thumb';
      thumb.src = entry && entry.src ? entry.src : '';
      thumb.alt = 'Revealed card ' + i;
      thumb.draggable = false;
      row.appendChild(thumb);

      var meta = document.createElement('div');
      meta.className = 'result-medium-meta';
      var card = document.createElement('span');
      card.className = 'result-medium-card';
      card.textContent = 'Card ' + i;
      var label = document.createElement('span');
      label.className = 'result-medium-label';
      label.textContent = entry && entry.medium ? entry.medium : '—';
      meta.appendChild(card);
      meta.appendChild(label);
      row.appendChild(meta);
      host.appendChild(row);
    }
  }

  function toggleResultMediums() {
    var panel = $('result-mediums');
    var btn = $('show-mediums');
    if (!panel || !btn) return;
    if (!panel.hidden) {
      hideResultMediums();
      return;
    }
    renderResultMediums();
    panel.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    btn.textContent = 'Hide type answers';
  }

  function showResults(total) {
    showScreen('result');
    hideResultMediums();
    $('result-title').textContent = state.subject.name;
    $('final-score').textContent = String(total);
    $('reveal-note').textContent = state.subject.reveal || '';
    var text = root.PortraitScoring.buildShareText({
      mode: state.mode,
      date: state.mode === 'daily' ? state.date : '',
      score: total,
      imagesShown: state.shown,
      mediumCorrect: state.mediumCorrect,
      mediumAsked: state.shown,
      url: SITE_URL,
    });
    $('share-preview').textContent = text;
    $('again-unlimited').hidden = state.mode !== 'unlimited';
    $('show-mediums').hidden = !(state.shown >= 1 && state.subject);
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
    $('guess').disabled = false;
    $('submit-guess').disabled = false;
    $('guess').value = '';
    say('');
  }

  function beginRound(mode, subject, date, resume) {
    if (!subject) {
      $('loading').hidden = false;
      $('loading').textContent = 'No subjects available yet.';
      return;
    }
    state.mode = mode;
    state.subject = subject;
    state.date = date || '';
    state.shown = resume && resume.shown ? resume.shown : 1;
    state.solved = !!(resume && resume.solved);
    state.wrongGuesses = resume && resume.wrongGuesses ? resume.wrongGuesses : 0;
    state.guessScore = resume && resume.guessScore ? resume.guessScore : 0;
    state.mediumCorrect = resume && resume.mediumCorrect ? resume.mediumCorrect : 0;
    state.finished = !!(resume && resume.finished);

    $('mode-tag').textContent = mode === 'unlimited' ? 'Unlimited' : 'Daily · ' + state.date;
    resetPlayUi();
    $('loading').hidden = true;

    if (state.finished && state.mode === 'daily') {
      showResults(root.PortraitScoring.totalScore(state.shown, state.mediumCorrect));
      return;
    }
    if (state.solved) {
      $('guess').disabled = true;
      $('submit-guess').disabled = true;
      openMediumBonus();
      return;
    }
    showScreen('play');
    renderGallery();
    persistProgress();
    $('guess').focus();
  }

  function startDaily() {
    var resolved = root.PortraitDaily.resolveDaily(root.PortraitPuzzles);
    if (resolved.missing) {
      $('loading').hidden = false;
      $('loading').textContent = 'Today’s scheduled subject is missing from the puzzle store.';
      showScreen('home');
      return;
    }
    var progress = getJson(PROGRESS_KEY, null);
    var resume = null;
    if (progress && progress.date === resolved.date && progress.subjectId === resolved.subject.id && !progress.finished) {
      resume = progress;
    }
    // If already finished today, still allow replay (staging-friendly), starting fresh.
    beginRound('daily', resolved.subject, resolved.date, resume);
  }

  function startUnlimited() {
    var daily = root.PortraitDaily.resolveDaily(root.PortraitPuzzles);
    var subject = root.PortraitDaily.pickUnlimited(root.PortraitPuzzles, daily.subject && daily.subject.id);
    beginRound('unlimited', subject, '', null);
  }

  // Association order playtests: ?pack=a|b|c (Bond) or trump-a|trump-b|trump-c.
  function packFromQuery() {
    try {
      var params = new URLSearchParams(root.location.search || '');
      var pack = String(params.get('pack') || '').toLowerCase();
      if (pack === 'a' || pack === 'b' || pack === 'c') return { topic: 'bond', pack: pack };
      if (pack === 'trump-a' || pack === 'trump-b' || pack === 'trump-c') {
        return { topic: 'trump', pack: pack.replace('trump-', '') };
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  function startAssociationPack(topic, pack) {
    var idPrefix = topic === 'trump' ? 'donald-trump-' : 'james-bond-';
    var label = topic === 'trump' ? 'Trump items' : 'Bond items';
    var id = idPrefix + String(pack || '').toLowerCase();
    var subject = root.PortraitPuzzles.getById(id);
    if (!subject) {
      say(label + ' ' + String(pack).toUpperCase() + ' is not in the puzzle store.');
      return;
    }
    clearProgress();
    beginRound('unlimited', subject, '', null);
    var method = subject.ladderMethod || ('pack ' + String(pack).toUpperCase());
    $('mode-tag').textContent = label + ' ' + String(pack).toUpperCase() + ' · ' + method;
  }

  function startBondPack(pack) { startAssociationPack('bond', pack); }
  function startTrumpPack(pack) { startAssociationPack('trump', pack); }

  function goHome() {
    refreshHomeStats();
    showScreen('home');
  }

  $('play-daily').onclick = startDaily;
  $('play-unlimited').onclick = startUnlimited;
  $('home-link').onclick = function () { root.location.href = '../'; };
  $('quit-play').onclick = goHome;
  $('submit-guess').onclick = submitGuess;
  $('guess').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); submitGuess(); }
  });
  $('bonus-submit').onclick = function () { submitMediumBonus(false); };
  $('bonus-skip').onclick = function () { submitMediumBonus(true); };
  $('medium-list').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') {
      e.preventDefault();
      submitMediumBonus(false);
    }
  });
  $('share').onclick = share;
  $('show-mediums').onclick = toggleResultMediums;
  $('result-home').onclick = goHome;
  $('again-unlimited').onclick = startUnlimited;

  var bondA = $('play-bond-a');
  var bondB = $('play-bond-b');
  var bondC = $('play-bond-c');
  if (bondA) bondA.onclick = function () { startBondPack('a'); };
  if (bondB) bondB.onclick = function () { startBondPack('b'); };
  if (bondC) bondC.onclick = function () { startBondPack('c'); };
  var trumpA = $('play-trump-a');
  var trumpB = $('play-trump-b');
  var trumpC = $('play-trump-c');
  if (trumpA) trumpA.onclick = function () { startTrumpPack('a'); };
  if (trumpB) trumpB.onclick = function () { startTrumpPack('b'); };
  if (trumpC) trumpC.onclick = function () { startTrumpPack('c'); };

  root.PortraitPuzzles.load().then(function () {
    $('loading').hidden = true;
    refreshHomeStats();
    var forced = packFromQuery();
    if (forced) {
      startAssociationPack(forced.topic, forced.pack);
      return;
    }
    showScreen('home');
  });
})(typeof window !== 'undefined' ? window : globalThis);
