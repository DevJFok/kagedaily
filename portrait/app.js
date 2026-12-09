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
    shown: 1, // 1..6 currently visible index (count of images revealed)
    viewing: 1, // which image is in the main frame
    solved: false,
    wrongGuesses: 0,
    guessScore: 0,
    bonusCorrect: false,
    finished: false,
  };
  var suggestIndex = -1;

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

  function imageSrc(index1) {
    return state.subject.images[index1 - 1];
  }

  function renderMain() {
    var img = $('main-image');
    var frame = $('frame');
    img.src = imageSrc(state.viewing);
    img.alt = 'Portrait clue ' + state.viewing + ' of 6';
    frame.classList.remove('reveal-pulse');
    void frame.offsetWidth;
    frame.classList.add('reveal-pulse');
    renderStrip();
    updateLiveScore();
  }

  function renderStrip() {
    var host = $('strip');
    host.textContent = '';
    // Only earlier reveals belong in the strip; the current clue stays in the main frame.
    for (var i = 1; i < state.shown; i++) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Show image ' + i);
      if (i === state.viewing) btn.setAttribute('aria-current', 'true');
      var thumb = document.createElement('img');
      thumb.src = imageSrc(i);
      thumb.alt = '';
      btn.appendChild(thumb);
      (function (idx) {
        btn.onclick = function () {
          state.viewing = idx;
          renderMain();
        };
      })(i);
      host.appendChild(btn);
    }
    if (state.shown > 1 && state.viewing < state.shown) {
      var latest = document.createElement('button');
      latest.type = 'button';
      latest.className = 'strip-latest';
      latest.textContent = 'Latest';
      latest.setAttribute('aria-label', 'Show latest clue');
      latest.onclick = function () {
        state.viewing = state.shown;
        renderMain();
      };
      host.appendChild(latest);
    }
  }

  function hideSuggestions() {
    $('suggestions').hidden = true;
    $('suggestions').textContent = '';
    suggestIndex = -1;
    $('guess').setAttribute('aria-expanded', 'false');
  }

  function renderSuggestions(q) {
    var list = root.PortraitPuzzles.suggest(q, 8);
    var host = $('suggestions');
    host.textContent = '';
    if (!list.length || !String(q || '').trim()) {
      hideSuggestions();
      return;
    }
    list.forEach(function (name, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'option');
      btn.textContent = name;
      btn.onmousedown = function (e) { e.preventDefault(); };
      btn.onclick = function () {
        $('guess').value = name;
        hideSuggestions();
        $('guess').focus();
      };
      host.appendChild(btn);
    });
    host.hidden = false;
    $('guess').setAttribute('aria-expanded', 'true');
    suggestIndex = -1;
  }

  function moveSuggest(delta) {
    var host = $('suggestions');
    if (host.hidden) return;
    var items = host.querySelectorAll('button');
    if (!items.length) return;
    suggestIndex = (suggestIndex + delta + items.length) % items.length;
    items.forEach(function (el, i) {
      el.setAttribute('aria-selected', i === suggestIndex ? 'true' : 'false');
    });
    $('guess').value = items[suggestIndex].textContent;
  }

  function persistProgress() {
    if (state.mode !== 'daily' || !state.date) return;
    setJson(PROGRESS_KEY, {
      date: state.date,
      subjectId: state.subject && state.subject.id,
      shown: state.shown,
      viewing: state.viewing,
      wrongGuesses: state.wrongGuesses,
      solved: state.solved,
      finished: state.finished,
      guessScore: state.guessScore,
      bonusCorrect: state.bonusCorrect,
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
    state.viewing = state.shown;
    persistProgress();
    renderMain();
    return true;
  }

  function submitGuess() {
    if (state.finished || state.solved || !state.subject) return;
    var raw = $('guess').value;
    hideSuggestions();
    if (!String(raw || '').trim()) {
      say('Type a guess.');
      return;
    }
    if (root.PortraitPuzzles.matchGuess(state.subject, raw)) {
      state.solved = true;
      state.guessScore = root.PortraitScoring.guessScore(state.shown);
      state.viewing = state.shown;
      persistProgress();
      say('Correct!', true);
      $('guess').value = '';
      $('guess').disabled = true;
      $('submit-guess').disabled = true;
      updateLiveScore();
      setTimeout(function () { openBonus(); }, 450);
      return;
    }
    state.wrongGuesses += 1;
    $('guess').value = '';
    if (state.shown >= root.PortraitScoring.IMAGE_COUNT) {
      say('Not quite — all six images are open. Keep guessing.');
      persistProgress();
      return;
    }
    say('Not yet — next image.');
    revealNext();
  }

  function openBonus() {
    if (!state.subject.bonus || !state.subject.bonus.prompt) {
      finishRound(false);
      return;
    }
    showScreen('bonus');
    $('bonus-prompt').textContent = state.subject.bonus.prompt;
    $('bonus-input').value = '';
    $('bonus-msg').textContent = '';
    $('bonus-input').focus();
  }

  function submitBonus(skip) {
    if (state.finished) return;
    var correct = false;
    if (!skip) {
      correct = root.PortraitPuzzles.matchBonus(state.subject, $('bonus-input').value);
      if (!correct && String($('bonus-input').value || '').trim()) {
        $('bonus-msg').textContent = 'Not this time — bonus is 0.';
        setTimeout(function () { finishRound(false); }, 500);
        return;
      }
    }
    finishRound(correct);
  }

  function finishRound(bonusCorrect) {
    state.bonusCorrect = !!bonusCorrect;
    state.finished = true;
    var total = root.PortraitScoring.totalScore(state.shown, state.bonusCorrect);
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
    $('result-title').textContent = state.subject.name;
    $('final-score').textContent = String(total);
    $('reveal-note').textContent = state.subject.reveal || '';
    var text = root.PortraitScoring.buildShareText({
      mode: state.mode,
      date: state.mode === 'daily' ? state.date : '',
      score: total,
      imagesShown: state.shown,
      bonusCorrect: state.bonusCorrect,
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
    $('guess').disabled = false;
    $('submit-guess').disabled = false;
    $('guess').value = '';
    say('');
    hideSuggestions();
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
    state.viewing = resume && resume.viewing ? resume.viewing : state.shown;
    state.solved = !!(resume && resume.solved);
    state.wrongGuesses = resume && resume.wrongGuesses ? resume.wrongGuesses : 0;
    state.guessScore = resume && resume.guessScore ? resume.guessScore : 0;
    state.bonusCorrect = !!(resume && resume.bonusCorrect);
    state.finished = !!(resume && resume.finished);

    $('mode-tag').textContent = mode === 'unlimited' ? 'Unlimited' : 'Daily · ' + state.date;
    resetPlayUi();
    $('loading').hidden = true;

    if (state.finished && state.mode === 'daily') {
      showResults(root.PortraitScoring.totalScore(state.shown, state.bonusCorrect));
      return;
    }
    if (state.solved) {
      $('guess').disabled = true;
      $('submit-guess').disabled = true;
      openBonus();
      return;
    }
    showScreen('play');
    renderMain();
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
    var played = getJson(PLAYED_KEY, []);
    if (!resume && played.indexOf(resolved.date) >= 0) {
      // Fresh replay; do not clear played history.
    }
    beginRound('daily', resolved.subject, resolved.date, resume);
  }

  function startUnlimited() {
    var daily = root.PortraitDaily.resolveDaily(root.PortraitPuzzles);
    var subject = root.PortraitDaily.pickUnlimited(root.PortraitPuzzles, daily.subject && daily.subject.id);
    beginRound('unlimited', subject, '', null);
  }

  function goHome() {
    hideSuggestions();
    refreshHomeStats();
    showScreen('home');
  }

  $('play-daily').onclick = startDaily;
  $('play-unlimited').onclick = startUnlimited;
  $('home-link').onclick = function () { root.location.href = '../'; };
  $('quit-play').onclick = goHome;
  $('submit-guess').onclick = submitGuess;
  $('guess').addEventListener('input', function () { renderSuggestions($('guess').value); });
  $('guess').addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); moveSuggest(1); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); moveSuggest(-1); return; }
    if (e.key === 'Escape') { hideSuggestions(); return; }
    if (e.key === 'Enter') { e.preventDefault(); submitGuess(); }
  });
  $('bonus-submit').onclick = function () { submitBonus(false); };
  $('bonus-skip').onclick = function () { submitBonus(true); };
  $('bonus-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); submitBonus(false); }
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
