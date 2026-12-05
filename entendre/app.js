/* Entendre game screen. Pure flow logic (checkCandidate) is exported for tests; DOM code runs only in a browser. */
(function (root) {
  'use strict';
  var ScoringRef = (typeof module !== 'undefined' && module.exports && typeof require === 'function' && typeof Scoring === 'undefined')
    ? require('./scoring.js') : root.Scoring;

  var MESSAGES = {
    empty: 'type something first',
    duplicate: 'already used',
    notword: 'not a word',
    nofit: "doesn't fit either category",
    pluralEntered: 'plural form already entered',
    singularEntered: 'singular form already entered',
    banned: 'Invalid entry'
  };

  // A singular and its plural share one key (see remote.js), so only the first of the pair can score.
  function pairReason(state, word, pairOf) {
    var key = pairOf(word);
    var hit = state.submitted.some(function (s) { return pairOf(s) === key; });
    if (!hit) return null;
    return word === key ? 'pluralEntered' : 'singularEntered';
  }

  /* Runs the ordered checks. dictionaryCheck(word) -> Promise<bool>; fitCheck(word) -> Promise<{fitA,fitB}>.
     Returns {accepted, reason, type, word, message}. */
  async function checkCandidate(state, raw, dictionaryCheck, fitCheck, pairOf, isBanned) {
    pairOf = pairOf || function (w) { return w; };
    var word = String(raw == null ? '' : raw).trim().toLowerCase();
    function rej(reason) { return { accepted: false, reason: reason, type: null, word: word, message: MESSAGES[reason] }; }
    if (!word) return rej('empty');
    if (isBanned && isBanned(word)) return rej('banned'); // ban_list words are refused and never reviewed
    if (state.submitted.indexOf(word) !== -1) return rej('duplicate');
    var paired = pairReason(state, word, pairOf);
    if (paired) return rej(paired);
    if (!(await dictionaryCheck(word))) return rej('notword');
    var fits = await fitCheck(word);
    // re-check duplicate in case state changed while awaiting
    if (state.submitted.indexOf(word) !== -1) return rej('duplicate');
    paired = pairReason(state, word, pairOf);
    if (paired) return rej(paired);
    var r = ScoringRef.submitWord(state, word, !!fits.fitA, !!fits.fitB);
    if (!r.accepted) return rej(r.reason);
    return { accepted: true, reason: null, type: r.type, word: word, message: '' };
  }

  // Uses New York time so every player gets the same puzzle, and the day flips at midnight Eastern to match the Archive tab.
  function localDateString(d) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  }

  var api = { checkCandidate: checkCandidate, localDateString: localDateString, MESSAGES: MESSAGES, pairReason: pairReason };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  root.EntendreGame = api;
  var DURATION_MS = 120000;
  var $ = function (id) { return document.getElementById(id); };
  var state = ScoringRef.createState();
  var wordLog = []; // accepted words with their type (A, B or AB), in the order entered: sent to a private room at the end
  var puzzle = null; // chosen in begin(), once the word sheets have loaded
  var over = false, busy = false, msgTimer = null;
  var roundDate = null; // the date a round is recorded under: today for daily and endless, the archive date for archive plays
  var roundMode = 'endless'; // daily, archive or endless: sent with every score; only the daily round shows the results curve
  var isDaily = false;
  var started = false; // false until the player picks Play today or a round from the archive; the start buttons show until then
  var input = $('input'), form = $('form'), list = $('words');
  input.disabled = true; $('enter').disabled = true;

  function showMsg(t) {
    $('msg').textContent = t;
    clearTimeout(msgTimer);
    if (t) msgTimer = setTimeout(function () { $('msg').textContent = ''; }, 2200);
  }

  function render() {
    var b = ScoringRef.breakdown(state);
    $('aScore').textContent = '+ ' + b.aOnlyPoints;
    $('mult').textContent = 'x ' + b.multiplier;
    $('entendre').textContent = 'Entendre x' + Math.pow(2, b.entendreCount);
  }

  function addLine(word, type) {
    var li = document.createElement('li');
    var w = document.createElement('span'); w.textContent = word;
    var t = document.createElement('span'); t.className = 'tag ' + type;
    t.textContent = type === 'AB' ? 'Entendre' : (type === 'A' ? 'A' : 'B');
    li.appendChild(w); li.appendChild(t);
    list.appendChild(li);
    list.scrollTop = list.scrollHeight; // keep the newest word in view
    list.scrollTop = list.scrollHeight;
  }

  // Feedback for an accepted word. A: catA pulses with a gentle note. B: catB pulses with the same note a whole step up.
  // Entendre: both cards pulse, the entendre box jumps and slams down with sparkles, and a rising chime plays.
  var audioCtx = null;
  function tone(ctx, freq, start, dur, vol, wave) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = wave; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(start); o.stop(start + dur + 0.05);
  }
  function playSound(type) {
    try {
      audioCtx = audioCtx || new (root.AudioContext || root.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var t = audioCtx.currentTime;
      if (type === 'AB') {
        [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(audioCtx, f, t + i * 0.09, 0.5, 0.18, 'triangle'); });
      } else if (type === 'A') {
        tone(audioCtx, 523.25, t, 0.35, 0.12, 'sine');            // C5
      } else if (type === 'B') {
        tone(audioCtx, 523.25 * Math.pow(2, 2 / 12), t, 0.35, 0.12, 'sine'); // D5, a whole step above C5
      }
    } catch (err) { /* no audio available: the game still works */ }
  }
  function restartAnim(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function sparkle(host, count) {
    for (var i = 0; i < count; i++) {
      var s = document.createElement('span');
      s.className = 'spark';
      var ang = (i / count) * Math.PI * 2 + Math.random() * 0.4, dist = 60 + Math.random() * 50;
      s.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      s.style.setProperty('--dy', (Math.sin(ang) * dist).toFixed(1) + 'px');
      var size = 8 + Math.random() * 10;
      s.style.width = s.style.height = size.toFixed(1) + 'px';
      s.style.animationDelay = (Math.random() * 0.15).toFixed(2) + 's';
      host.appendChild(s);
      setTimeout(function (el) { return function () { el.remove(); }; }(s), 1200);
    }
  }
  function celebrate(type) {
    if (type === 'A' || type === 'AB') restartAnim($('catA'), 'pulse');
    if (type === 'B' || type === 'AB') restartAnim($('catB'), 'pulse');
    if (type === 'AB') { restartAnim($('entendre'), 'burst'); sparkle($('entendre'), 12); }
    playSound(type);
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (over || busy) return;
    busy = true;
    try {
      var res = await checkCandidate(state, input.value, root.Words.isDictionaryWord, async function (w) {
        var r = await Promise.all([root.Words.fits(w, puzzle.categoryA.term), root.Words.fits(w, puzzle.categoryB.term)]);
        return { fitA: r[0], fitB: r[1] };
      }, root.EntendreRemote && root.EntendreRemote.canonical, function (w) {
        return !!(root.EntendreRemote && root.EntendreRemote.blocked && root.EntendreRemote.blocked.has(w));
      });
      if (!res.accepted && (res.reason === 'notword' || res.reason === 'nofit') && root.ReviewQueue) {
        root.ReviewQueue.add(res.word, puzzle.categoryA.term + ',' + puzzle.categoryB.term);
      }
      if (over && res.accepted) return; // (cannot un-score; end screen reads state anyway)
      if (res.accepted) { wordLog.push({ w: res.word, t: res.type }); addLine(res.word, res.type); render(); input.value = ''; showMsg(''); celebrate(res.type); }
      else showMsg(res.message);
    } catch (err) { showMsg('something went wrong'); }
    finally { busy = false; if (!over) input.focus(); }
  }
  // Enter key and the Enter button both submit (the entry is a div so iOS shows no accessory bar).
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') onSubmit(e); });
  $('enter').addEventListener('click', onSubmit);

  function endGame() {
    document.body.classList.remove('in-round');
    over = true;
    input.disabled = true; $('enter').disabled = true;
    if (root.ReviewQueue) root.ReviewQueue.flush();
    var b = ScoringRef.breakdown(state);
    $('finalTotal').textContent = ScoringRef.total(state);
    var ul = $('breakdown'); ul.innerHTML = '';
    ScoringRef.breakdownRows(b).forEach(function (r) {
      var li = document.createElement('li');
      var a = document.createElement('span'); a.textContent = r[0];
      var v = document.createElement('strong'); v.textContent = r[1];
      li.appendChild(a); li.appendChild(v); ul.appendChild(li);
    });
    $('end').hidden = false; $('reopen').hidden = true; $('giveUp').hidden = true;
    if (root.EntendreAds) root.EntendreAds.fillSlot($('adEnd'), document);
    showCurve(ScoringRef.total(state));
    if (roomCode && root.EntendreRooms) root.EntendreRooms.finished(ScoringRef.total(state), { b: b, words: wordLog.slice() });
  }

  // Results curve: for today's daily game and for endless. Reads the earlier scores first, draws the curve without this
  // player, then sends this player's score so it counts for later players. Endless compares against every endless round
  // ever played on the same pair. Archive and room rounds show no curve here.
  function showCurve(total) {
    var box = $('curveBox');
    if (roundMode === 'endless') { $('saveNote').textContent = ''; return showEndlessCurve(total); }
    if (!isDaily) { box.hidden = true; $('beatLine').textContent = ''; if (root.postScore) root.postScore(roundDate, puzzle.categoryA.term, puzzle.categoryB.term, total, roundMode, roomCode); return; }
    box.hidden = false;
    $('beatLine').textContent = 'checking today’s scores…';
    // Saves to the account first, and never stops the results card if the page has no save note.
    var saveNote = $('saveNote');
    var setNote = function (text) { if (saveNote) saveNote.textContent = text; };
    try {
      if (root.EntendreAccount) {
        setNote('Saving to your account…');
        root.EntendreAccount.saveDailyScore(roundDate, puzzle.categoryA.term, puzzle.categoryB.term, total)
          .then(function (r) { setNote(r.message); }, function () { setNote('Couldn’t save to your account.'); });
      } else {
        setNote('Account saving isn’t loaded on this page.');
      }
    } catch (err) { setNote('Couldn’t save to your account.'); }
    var date = roundDate, a = puzzle.categoryA.term, b = puzzle.categoryB.term;
    var read = root.scoreStats ? root.scoreStats(date, a, b, total) : Promise.resolve(null);
    return read
      .then(function (s) { try { drawCurve(s, total); } catch (e) { drawCurve(null, total); } })
      .then(function () {
        // Save this browser's record first, so the homepage shows the day even if the network post fails.
        markPlayed(date, total);
        try { if (root.postScore) root.postScore(date, a, b, total, 'daily'); } catch (e) { /* never stops the results card */ }
      });
  }

  function showEndlessCurve(total) {
    var date = roundDate, a = puzzle.categoryA.term, b = puzzle.categoryB.term;
    var ui = { svg: $('curve'), beat: $('beatLine'), box: $('curveBox'), who: 'endless players', first: 'You’re the first endless player.' };
    ui.box.hidden = false;
    ui.beat.textContent = 'checking endless scores…';
    var read = root.scoreStats ? root.scoreStats(date, a, b, total, 'endless') : Promise.resolve(null);
    return read
      .then(function (s) { try { drawCurve(s, total, ui); } catch (e) { drawCurve(null, total, ui); } })
      .then(function () { try { if (root.postScore) root.postScore(date, a, b, total, 'endless'); } catch (e) { /* never stops the results card */ } });
  }

  // Remembers each finished daily date so the homepage can show the streak.
  // Also keeps this browser's score for that date, so the homepage can show it under the day.
  function markPlayed(date, score) {
    try {
      var list = JSON.parse(localStorage.getItem('entendre_played') || '[]');
      if (list.indexOf(date) < 0) { list.push(date); localStorage.setItem('entendre_played', JSON.stringify(list.slice(-60))); }
      var scores = JSON.parse(localStorage.getItem('entendre_scores') || '{}');
      scores[date] = score;
      var keys = Object.keys(scores).sort().slice(-60), kept = {};
      keys.forEach(function (k) { kept[k] = scores[k]; });
      localStorage.setItem('entendre_scores', JSON.stringify(kept));
    } catch (e) { /* private mode */ }
  }

  // Draws a smooth bell curve of logged daily scores, with the player's score marked.
  // s: the stats from the sheet ({n, mean, sd,
