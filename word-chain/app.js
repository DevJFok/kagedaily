/* Word Chain daily play.
 * Allowlist = shared /api/words approved ∩ WordNet dictionary (Words), plus everyday words (extra-words.js), minus bans.
 * Prefer the shared DB with other games; WordNet only filters non-dictionary tokens. */
(function (root) {
  'use strict';

  var PLAYED_KEY = 'word_chain_played';
  var FINISHED_KEY = 'word_chain_finished';
  var SCORES_KEY = 'word_chain_scores';
  var CHAIN_KEY = 'word_chain_chain';
  var DURATION_MS = 60000;
  // One round a day. The staging build switches this on for testing.
  var ALLOW_REPLAY = false;
  var DEADLINE_KEY = 'word_chain_deadline';
  var commonLists = null;

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    daily: null,
    chain: [],
    used: null,
    finished: false,
    started: false,
  };
  var deadline = 0;
  var timerIv = null;
  var endedByTimer = false;
  var roomCode = null;
  var playDict = null;
  var armed = null;
  var armedTimer = null;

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

  function statsNow() {
    return root.WordChainScoring.scoreFromChain(state.chain, state.daily && state.daily.letter, commonLists, themed);
  }

  // Practice: another letter and theme, nothing saved or counted. See assets/practice.js.
  var P = root.KagePractice;
  var PRACTICE = !!(P && P.active) && !/[?&]room=/.test(root.location.search);
  var untimed = false; // "keep playing" after a practice round's minute is up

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
    if (!PRACTICE || !P.first('word-chain', kind)) return;
    var resume = pause();
    P.popup({ title: title, text: text, onClose: resume });
  }

  function timeUp() {
    $('timer').textContent = '0:00';
    P.popup({ title: 'Game timer ends', text: 'You have ' + statsNow().score + ' points in this practice round.', actions: [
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

  function themeSet() {
    var curated = root.EntendreRemote && root.EntendreRemote.curated;
    var theme = state.daily && state.daily.theme;
    return (theme && curated && curated[theme]) || null;
  }

  function themed(word) {
    var set = themeSet();
    return !!set && root.WordChainScoring.isThemed(word, function (w) { return set.has(w); });
  }

  function showTheme() {
    var on = !!themeSet();
    $('themeBox').hidden = !on;
    if (on) $('themeName').textContent = state.daily.theme;
    $('gateTheme').hidden = !on;
    if (on) {
      var bold = document.createElement('b');
      bold.style.textTransform = 'capitalize';
      bold.textContent = state.daily.theme;
      $('gateTheme').textContent = '';
      $('gateTheme').append('Theme: ', bold, ' ⭐ counts double');
    }
  }

  function updateLiveStats() {
    var s = statsNow();
    $('statWords').textContent = String(s.wordCount);
    $('statAvg').textContent = s.wordCount ? s.averageWordLength.toFixed(2) : '—';
    $('statLong').textContent = s.wordCount ? String(s.longestWordLength) : '—';
    var num = document.querySelector('#score .score-num');
    if (num) num.textContent = s.wordCount ? String(s.score) : '0';
  }

  function requiredLetter() {
    if (!state.daily) return '';
    return root.WordChainScoring.nextRequiredLetter(state.chain, state.daily.letter);
  }

  function updateRequired() {
    var letter = requiredLetter();
    $('needLetter').textContent = letter ? letter.toUpperCase() : '—';
    $('input').placeholder = letter ? letter.toUpperCase() + '  type the whole word' : 'Type a word';
    var hint = $('needHint');
    if (!state.chain.length) {
      hint.textContent = 'First word starts with today’s letter';
    } else {
      hint.textContent = 'Next word starts with the last letter of the previous word';
    }
  }

  function formatClock(msLeft) {
    var s = Math.max(0, Math.ceil(msLeft / 1000));
    return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }

  function stopTimer() {
    if (timerIv !== null) { clearInterval(timerIv); timerIv = null; }
  }

  function tick() {
    if (state.finished || !state.started) return;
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

  // absoluteDeadline must be a finite epoch ms (private rooms). Click handlers pass an Event —
  // treat non-numbers as “no deadline” so solo Play does not become NaN:NaN.
  function coerceDeadline(absoluteDeadline) {
    return typeof absoluteDeadline === 'number' && isFinite(absoluteDeadline)
      ? absoluteDeadline
      : null;
  }

  function startTimer(absoluteDeadline) {
    stopTimer();
    var fixed = coerceDeadline(absoluteDeadline);
    deadline = fixed != null ? fixed : (Date.now() + DURATION_MS);
    if (!roomCode && !PRACTICE) saveDeadline(deadline);
    timerIv = setInterval(tick, 250);
    tick();
  }

  function pinScroll() {
    // Between rounds the page may scroll down to the text under the board.
    if (!document.body.classList.contains('kd-round')) return;
    if (root.scrollTo) root.scrollTo(0, 0);
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  }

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
    input.scrollIntoView = function () { pinScroll(); };
    input.addEventListener('focus', function () {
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

  // Each link gets the next of ten colours. The last letter of a word and the first letter of the next one share a colour.
  var LINKS = ['#4da3ff', '#ff9f43', '#3ed66b', '#c58bff', '#ff7ab6', '#35d0c5', '#ff6b6b', '#ffd54a', '#b5e34a', '#9aa5ff'];
  function linkColour(i) { return LINKS[i % LINKS.length]; }

  // The chain is a trail: words zigzag down the board on a dotted path that ends at the next letter.
  var needEl = null;
  var trailWatch = null;
  var slotEl = null;
  var ninjaRun = 0;

  // The dashed slot is where the next word lands. It mirrors the typing; the box itself is never filled in for you.
  function slotBox(need) {
    if (!slotEl) {
      slotEl = document.createElement('div');
      slotEl.className = 'kd-slot';
      slotEl.appendChild(need);
      var rest = document.createElement('span');
      rest.className = 'kd-slot-typed';
      slotEl.appendChild(rest);
    }
    return slotEl;
  }

  function mirror() {
    if (!slotEl) return;
    var typed = String($('input').value || '').trim().toLowerCase();
    var lead = typed && typed.charAt(0) === requiredLetter().toLowerCase();
    needEl.classList.toggle('off', !!typed && !lead);
    slotEl.lastChild.textContent = lead ? typed.slice(1) : typed;
  }

  // Where the ninja stands on a word, measured inside the trail.
  function spot(el) { return { x: el.offsetLeft + Math.min(34, el.offsetWidth / 3), y: el.offsetTop + 1 }; }

  function stand(at, pose) {
    var fig = root.KDNinja.ninja(pose || 'idle', { scale: 0.95 }).at(at.x, at.y);
    fig.classList.add('kd-breathe');
    return fig;
  }

  // The ninja on the latest word must show whole. A short board tightens up first, then scrolls as far as needed.
  function fitNinja(host, last, end) {
    var body = document.body;
    body.classList.remove('kd-tight');
    if (!root.KDNinja || !last || !host.clientHeight) { host.scrollTop = host.scrollHeight; return; }
    var head = function () { return last.offsetTop - (body.classList.contains('kd-tight') ? 46 : 56); };
    if (end.offsetTop + end.offsetHeight - head() > host.clientHeight) body.classList.add('kd-tight');
    host.scrollTop = host.scrollHeight;
    var trailTop = last.offsetParent ? last.offsetParent.offsetTop - host.offsetTop : 0;
    var top = trailTop + head();
    if (host.scrollTop > top) host.scrollTop = Math.max(0, top);
  }

  // Runs a(progress 0..1) over ms, stopping as soon as another move starts.
  function tween(run, ms, step, done) {
    var from = null;
    root.requestAnimationFrame(function frame(now) {
      if (run !== ninjaRun) return;
      if (from === null) from = now;
      var k = Math.min(1, (now - from) / ms);
      step(k);
      if (k < 1) root.requestAnimationFrame(frame);
      else if (done) done();
    });
  }

  function throwAndJump(trail, fig, from, to, themedWord) {
    var N = root.KDNinja;
    var run = ++ninjaRun;
    var dir = to.x < from.x ? -1 : 1;
    fig.at(from.x, from.y);
    if (N.still) { fig.at(to.x, to.y); return; }
    // No room to jump (the last word has scrolled away): vanish and reappear instead, never half off the top.
    var board = trail.parentNode;
    var tight = from.y - 56 < board.scrollTop;
    if (themedWord || tight) {
      fig.pose('seal');
      var twice = document.createElement('b');
      twice.className = 'kd-twice';
      twice.textContent = themedWord ? 'x2' : '';
      twice.style.left = (to.x + 18) + 'px';
      twice.style.top = (to.y - 40) + 'px';
      tween(run, 110, function () {}, function () {
        N.puff(trail, from.x, from.y - 18);
        fig.at(to.x, to.y);
        fig.pose('idle');
        N.puff(trail, to.x, to.y - 18);
        if (themedWord) trail.appendChild(twice);
      });
      return;
    }
    var star = N.star();
    var hand = { x: from.x + 24 * dir, y: from.y - 23 };
    var land = { x: to.x, y: to.y + 4 };
    fig.style.transform = dir < 0 ? 'scaleX(-1)' : '';
    tween(run, 150, function (k) { fig.pose(k < 0.4 ? 'ready' : k < 0.85 ? 'windup' : 'release'); }, function () {
      trail.appendChild(star);
      fig.pose('follow');
      tween(run, 110, function (k) {
        star.style.left = (hand.x + (land.x - hand.x) * k) + 'px';
        star.style.top = (hand.y + (land.y - hand.y) * k) + 'px';
        star.style.transform = 'rotate(' + 500 * k + 'deg)';
      }, function () {
        fig.pose('jump');
        tween(run, 230, function (k) {
          fig.at(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k - Math.sin(Math.PI * k) * 34);
        }, function () { star.remove(); fig.style.transform = ''; fig.pose('idle'); });
      });
    });
  }

  // A wrong word: the throw stalls halfway and drops.
  function stall() {
    var N = root.KDNinja, trail = document.querySelector('#chain .trail');
    if (!N || N.still || !trail) return;
    var fig = trail.querySelector('.kd-ninja-fig');
    if (!fig || !slotEl) return;
    var run = ++ninjaRun;
    Array.prototype.forEach.call(trail.querySelectorAll('.kd-thrown'), function (n) { n.remove(); });
    var at = { x: parseFloat(fig.style.left), y: parseFloat(fig.style.top) };
    var goal = { x: slotEl.parentNode.offsetLeft + slotEl.parentNode.offsetWidth / 2, y: slotEl.parentNode.offsetTop };
    var star = N.star();
    var mid = { x: (at.x + goal.x) / 2, y: (at.y - 23 + goal.y) / 2 };
    fig.pose('release');
    trail.appendChild(star);
    tween(run, 130, function (k) {
      star.style.left = (at.x + (mid.x - at.x) * k) + 'px';
      star.style.top = (at.y - 23 + (mid.y - at.y + 23) * k) + 'px';
      star.style.transform = 'rotate(' + 300 * k + 'deg)';
    }, function () {
      fig.pose('idle');
      tween(run, 320, function (k) {
        star.style.top = (mid.y + 60 * k * k) + 'px';
        star.style.opacity = String(1 - k);
      }, function () { star.remove(); });
    });
  }
  function renderChain(fresh) {
    var host = $('chain');
    needEl = needEl || $('needLetter');
    var need = needEl;
    host.textContent = '';
    need.style.background = state.chain.length ? linkColour(state.chain.length - 1) : '';
    var trail = document.createElement('div');
    trail.className = 'trail';
    var nodes = state.chain.map(function (word, i) {
      var pill = document.createElement('div');
      pill.className = 'chain-word ' + (i % 2 ? 'right' : 'left') + (fresh && i === state.chain.length - 1 ? ' fresh' : '');
      var bonus = themed(word);
      if (bonus) pill.classList.add('themed');
      pill.setAttribute('aria-label', word + (bonus ? ', theme word, counts double' : ''));
      word.split('').forEach(function (ch, j) {
        var letter = document.createElement('span');
        letter.textContent = ch;
        var colour = j === word.length - 1 ? linkColour(i) : (j === 0 && i > 0 ? linkColour(i - 1) : '');
        if (colour) { letter.className = 'link'; letter.style.background = colour; }
        pill.appendChild(letter);
      });
      trail.appendChild(pill);
      return pill;
    });
    var end = document.createElement('div');
    end.className = 'trail-end ' + (!state.chain.length ? 'first' : (state.chain.length % 2 ? 'right' : 'left'));
    if (!state.chain.length) {
      var label = document.createElement('p');
      label.className = 'kd-slot-label';
      label.textContent = 'First word starts with';
      end.appendChild(label);
    }
    end.appendChild(slotBox(need));
    trail.appendChild(end);
    nodes.push(end);
    host.appendChild(trail);
    mirror();
    drawPath(trail, nodes);
    ninjaRun++;
    if (root.KDNinja && trail.offsetWidth) {
      var count = state.chain.length;
      var here = count ? nodes[count - 1] : end.lastChild;
      var at = count ? spot(here) : { x: here.offsetLeft + 30, y: here.offsetTop + 2 };
      var fig = stand(at);
      trail.appendChild(fig);
      if (fresh && count) {
        var before = count > 1 ? spot(nodes[count - 2]) : { x: trail.offsetWidth / 2, y: at.y };
        throwAndJump(trail, fig, before, at, themed(state.chain[count - 1]));
      }
    }
    var last = state.chain.length ? nodes[state.chain.length - 1] : null;
    fitNinja(host, last, end);
    drawPath(trail, nodes);
    // A resumed chain is built while the board is still hidden, so draw again once it has a size.
    if (root.ResizeObserver) {
      if (trailWatch) trailWatch.disconnect();
      var height = host.clientHeight;
      trailWatch = new root.ResizeObserver(function () {
        // The keyboard opening changes the board's height, so fit again.
        if (host.clientHeight !== height) { height = host.clientHeight; fitNinja(host, last, end); }
        drawPath(trail, nodes);
      });
      trailWatch.observe(trail);
      trailWatch.observe(host);
    }
  }

  function drawPath(trail, nodes) {
    if (nodes.length < 2 || !trail.offsetWidth) return;
    var old = trail.querySelector('.trail-path');
    if (old) trail.removeChild(old);
    var base = trail.getBoundingClientRect();
    var d = '';
    for (var i = 1; i < nodes.length; i++) {
      var from = nodes[i - 1];
      var to = nodes[i];
      var x = from.offsetLeft + ((i - 1) % 2 ? 0 : from.offsetWidth);
      var y = from.offsetTop + from.offsetHeight / 2;
      var endX = to.offsetLeft + to.offsetWidth / 2;
      d += 'M' + x + ' ' + y + 'Q' + endX + ' ' + y + ' ' + endX + ' ' + (to.offsetTop + 4);
    }
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'trail-path');
    svg.setAttribute('width', base.width);
    svg.setAttribute('height', trail.offsetHeight);
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
    trail.insertBefore(svg, trail.firstChild);
  }

  function replay(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function setLive(on) {
    document.body.classList.toggle('kd-round', !!on);
    if (on && root.scrollTo) root.scrollTo(0, 0);
    document.body.classList.toggle('kd-live', on && !!(root.KageKeys && root.KageKeys.isTouch()));
    document.body.classList.remove('kd-chrome');
  }

  // The round's end time is kept, so a reload resumes the same clock instead of starting over.
  function savedDeadline(date) {
    var at = getJson(DEADLINE_KEY, {})[date];
    return typeof at === 'number' && isFinite(at) ? at : null;
  }

  function saveDeadline(at) {
    var all = {};
    all[state.daily.date] = at;
    setJson(DEADLINE_KEY, all);
  }

  function persistChain() {
    if (!state.daily || roomCode || PRACTICE) return;
    var all = getJson(CHAIN_KEY, {});
    all[state.daily.date] = state.chain.slice();
    setJson(CHAIN_KEY, all);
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
    var chains = getJson(CHAIN_KEY, {});
    delete chains[date];
    setJson(CHAIN_KEY, chains);
    var done = getJson(FINISHED_KEY, {});
    delete done[date];
    setJson(FINISHED_KEY, done);
    setJson(DEADLINE_KEY, {});
  }

  function dictionarySet() {
    return playDict;
  }

  function tryWord(raw) {
    if (state.finished || !state.daily || !state.started) return;
    var need = requiredLetter();
    var res = root.WordChainScoring.validateCandidate(raw, need, state.used, dictionarySet());
    if (!res.ok) {
      say(res.message, 'bad');
      replay(document.querySelector('.entry'), 'shake');
      stall();
      // Empty the box after the shake, keeping anything typed since.
      var bad = $('input').value;
      setTimeout(function () {
        var input = $('input');
        if (bad && input.value.indexOf(bad) === 0) { input.value = input.value.slice(bad.length); updateLenCounter(); mirror(); }
      }, 400);
      if (res.reason !== 'empty') {
        var typed = '“' + root.WordChainScoring.norm(raw) + '” ';
        var why_not = res.reason === 'chain' ? typed + 'doesn’t start with “' + need.toUpperCase() + '”. Each word starts with the last letter of the one before.'
          : res.reason === 'duplicate' ? typed + 'is already in your chain. Each word counts once.'
          : res.reason === 'unknown' ? typed + 'isn’t in the word list.'
          : 'Words use letters only, A to Z.';
        feedback('wrong', 'Not this one', why_not);
      }
      if (res.reason === 'unknown' && !PRACTICE && root.ReviewQueue) {
        root.ReviewQueue.add(root.WordChainScoring.norm(raw), 'word-chain:' + need, 'word-chain');
      }
      return;
    }
    var scoreBefore = state.chain.length ? statsNow().score : 0;
    state.chain.push(res.word);
    state.used.add(res.word);
    persistChain();
    var b = root.WordChainScoring.wordBonus(res.word, commonLists);
    var why = ['+' + (res.word.length * (themed(res.word) ? 2 : 1) + b.total)];
    if (b.rarity) why.push('uncommon word');
    if (themed(res.word)) why.push('⭐ theme word, letters count double');
    say((state.chain.length >= 3 ? '🔥 ' : '') + 'chain ' + state.chain.length + (why.length ? ' · ' + why.join(' · ') : ''), 'ok');
    updateLiveStats();
    updateRequired();
    renderChain(true);
    // The score's shuriken leaves once the word's own throw has landed.
    if (root.KDNinja) {
      var words = document.querySelectorAll('#chain .chain-word');
      root.KDNinja.hit({ el: document.querySelector('#score .score-num'), from: words[words.length - 1], before: scoreBefore, after: statsNow().score, delay: themed(res.word) ? 110 : 260 });
    }
    replay($('needLetter'), 'jump');
    $('input').value = '';
    updateLenCounter();
    $('input').focus();
    feedback('right', 'That counts!', '“' + res.word + '” is in. Your next word starts with “' + requiredLetter().toUpperCase() + '”' + (themed(res.word) ? ', and this theme word counts double.' : '.'));
  }

  function updateLenCounter() {
    mirror();
    var el = $('lenCounter');
    var num = $('lenCounterNum');
    if (!el || !num) return;
    var len = String($('input').value || '').trim().length;
    if (!len) {
      el.hidden = true;
      el.className = 'len-counter';
      num.textContent = '0';
      return;
    }
    el.hidden = false;
    num.textContent = String(len);
    el.className = 'len-counter is-open';
  }

  function disarmFinish() {
    clearTimeout(armedTimer);
    if (armed) armed.textContent = PRACTICE ? (armed === $('kdFinish') ? 'End' : 'End practice') : 'Finish';
    armed = null;
  }

  // On a touch screen one stray tap must not end the round, so Finish needs a second tap.
  function askFinish(button) {
    var touch = root.matchMedia && root.matchMedia('(pointer: coarse)').matches;
    if (touch && armed !== button) {
      disarmFinish();
      armed = button;
      button.textContent = 'Tap again to finish';
      armedTimer = setTimeout(disarmFinish, 3000);
      return;
    }
    disarmFinish();
    endedByTimer = false;
    finish();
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
    disarmFinish();
    $('privateRoomDone').hidden = !!roomCode;
    setLive(false);
    $('input').disabled = true;
    $('enter').disabled = true;
    $('finish').hidden = true;
    $('reopen').hidden = false;
    if (ALLOW_REPLAY && !roomCode) $('again').hidden = false;
    if ($('privateRoom')) $('privateRoom').hidden = !!roomCode;
    if ($('privateRoomEnd')) $('privateRoomEnd').hidden = !!roomCode;
    if ($('againEnd')) $('againEnd').hidden = !!roomCode || !ALLOW_REPLAY;
  }

  function unlockPlay() {
    state.finished = false;
    endedByTimer = false;
    disarmFinish();
    $('privateRoomDone').hidden = true;
    setLive(true);
    $('input').disabled = false;
    $('enter').disabled = false;
    $('finish').hidden = false;
    $('reopen').hidden = true;
    $('again').hidden = true;
    if ($('privateRoom')) $('privateRoom').hidden = false;
    if ($('privateRoomEnd')) $('privateRoomEnd').hidden = false;
    if ($('againEnd')) $('againEnd').hidden = !ALLOW_REPLAY;
  }

  function fillEndCard(s) {
    var counts = root.WordChainScoring.lengthCounts(state.chain);
    var longest = state.chain.reduce(function (best, w) { return w.length > best.length ? w : best; }, '');
    $('finalTotal').textContent = String(s.score);
    $('endShort').textContent = String(counts.short);
    $('endMid').textContent = String(counts.mid);
    $('endBig').textContent = String(counts.long);
    $('endWords').textContent = String(state.chain.length);
    $('endLongest').textContent = longest ? longest.toLowerCase() : '—';
    $('endLongest').className = longest.length > 6 ? 'long' : '';
  }

  function showCurve(score, post) {
    var letter = String((state.daily && state.daily.letter) || 'a').toLowerCase();
    if (!/^[a-z]$/.test(letter)) letter = 'a';
    root.ScoreCurve.show({
      game: 'word-chain', date: state.daily.date, a: letter, b: 'word chain', score: score, post: post,
      proof: { chain: state.chain.slice() },
      onSaved: post ? function (ok) { $('saveNote').textContent = ok ? 'Score saved.' : 'Couldn’t save score.'; } : undefined,
    });
  }

  // The next game not yet played today; no button once all are done.
  function showNextGame() {
    var date = root.WordChainDaily.gameDate(new Date());
    var next = (root.KD_GAMES || []).filter(function (g) {
      return g.status === 'live' && g.id !== 'word-chain' && getJson(g.played_key, []).indexOf(date) < 0;
    })[0];
    $('nextGame').hidden = !next;
    if (next) $('nextGame').onclick = function () { root.location.href = '../' + next.path; };
  }

  function finish() {
    if (state.finished || !state.daily) return;
    state.finished = true;
    // A private room round doesn't use up the daily round.
    if (!roomCode) markFinished();
    lockPlay();
    say('');
    var s = statsNow();
    if (PRACTICE) {
      $('reopen').hidden = true;
      P.finished('Practice over', s.score + ' points · ' + s.wordCount + (s.wordCount === 1 ? ' word' : ' words') + '. Nothing was saved.');
      return;
    }
    $('endTitle').textContent = endedByTimer ? "Time's up!" : 'Chain complete';
    fillEndCard(s);
    if (roomCode) {
      $('saveNote').textContent = 'Private room round — score shared with the room.';
      if (root.WordChainRooms) root.WordChainRooms.finished(s.score, {});
    } else {
      markPlayed(s.score);
      $('saveNote').textContent = root.postScore ? 'Saving score…' : 'Score kept on this device.';
      showCurve(s.score, true);
    }
    if (roomCode) root.ScoreCurve.hide();
    showNextGame();
    $('end').hidden = false;
  }

  function reopenResults() {
    if (!state.daily) return;
    var s = statsNow();
    var saved = getJson(SCORES_KEY, {});
    if (typeof saved[state.daily.date] === 'number') {
      // Prefer live chain breakdown; only override final if chain empty after reopen.
      if (!s.wordCount) s.score = saved[state.daily.date];
    }
    $('endTitle').textContent = 'Results';
    fillEndCard(s);
    $('saveNote').textContent = '';
    if (!roomCode) showCurve(s.score, false);
    showNextGame();
    $('end').hidden = false;
  }

  function playAgain() {
    if (!ALLOW_REPLAY || !state.daily) return;
    $('end').hidden = true;
    clearPlayedToday();
    state.chain = [];
    state.used = new Set();
    state.started = true;
    unlockPlay();
    updateLiveStats();
    updateRequired();
    renderChain();
    say('');
    updateLenCounter();
    startTimer();
    syncViewport();
    $('input').focus();
  }

  function share() {
    var s = statsNow();
    var saved = getJson(SCORES_KEY, {});
    if (typeof saved[state.daily.date] === 'number' && saved[state.daily.date] > s.score) {
      s.score = saved[state.daily.date];
    }
    var text = root.WordChainScoring.shareText({
      chain: state.chain,
      dateLabel: new Date(state.daily.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      score: s.score,
      longest: s.longestWordLength,
      url: 'Can you beat me? ' + root.location.origin + '/word-chain/',
    });
    if (root.navigator && navigator.share) {
      navigator.share({ text: text }).catch(function () {});
    } else if (root.navigator && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        $('saveNote').textContent = 'Copied.';
      }, function () {});
    }
  }

  function beginPlay(absoluteDeadline) {
    if (!state.daily || state.finished) return;
    state.started = true;
    document.body.classList.remove('pre-start');
    $('startGate').hidden = true;
    $('playArea').hidden = false;
    unlockPlay();
    updateLiveStats();
    updateRequired();
    renderChain();
    untimed = false;
    startTimer(coerceDeadline(absoluteDeadline));
    if (!roomCode && !PRACTICE && root.KageStart) root.KageStart('word-chain', state.daily.date);
    syncViewport();
    $('input').focus();
  }

  function startRoom(code, puzzle, deadlineMs) {
    stopTimer();
    $('end').hidden = true;
    $('input').value = '';
    updateLenCounter();
    var date = (puzzle && puzzle.date) || root.WordChainDaily.gameDate(new Date());
    var letter = (puzzle && puzzle.letter) || root.WordChainDaily.letterForDate(date);
    state.daily = { date: date, letter: letter, theme: (puzzle && puzzle.theme) || '' };
    showTheme();
    state.chain = [];
    state.used = new Set();
    state.finished = false;
    roomCode = code;
    document.body.classList.remove('pre-start');
    $('loading').hidden = true;
    $('game').hidden = false;
    $('dailyLetter').textContent = letter.toUpperCase();
    beginPlay(deadlineMs);
    say('Private room — same letter and theme for everyone.');
  }

  function beginAfterDict(daily) {
    if (!playDict || !playDict.size) {
      $('loading').textContent = 'Could not load the word list.';
      return;
    }

    // Drop any previously saved chain words that are no longer in the play dictionary
    // (e.g. brand/IP tokens accepted before the dictionary filter).
    var saved = PRACTICE ? {} : getJson(CHAIN_KEY, {});
    if (Array.isArray(saved[daily.date]) && saved[daily.date].length) {
      state.chain = saved[daily.date].map(function (w) {
        return root.WordChainScoring.norm(w);
      }).filter(function (w) { return w && playDict.has(w); });
      state.chain.forEach(function (w) { state.used.add(w); });
      persistChain();
    }

    $('loading').hidden = true;
    $('game').hidden = false;
    $('dailyLetter').textContent = daily.letter.toUpperCase();
    $('timer').textContent = '1:00';
    showTheme();
    updateLiveStats();
    updateRequired();
    renderChain();

    if (PRACTICE) {
      state.started = false;
      document.body.classList.add('pre-start');
      $('startGate').hidden = false;
      $('playArea').hidden = true;
      return;
    }

    // A finished round stays finished after a reload: show its results, no new timer.
    if (!roomCode && isFinishedToday(daily.date)) {
      state.started = true;
      state.finished = true;
      $('startGate').hidden = true;
      $('playArea').hidden = false;
      lockPlay();
      say('Today’s chain is finished. Tap Results to see your score.');
      return;
    }

    // Gate: the letter and the timer appear when the player hits Play. A round already running resumes.
    var until = savedDeadline(daily.date);
    if (until !== null || state.chain.length) {
      state.started = true;
      $('startGate').hidden = true;
      $('playArea').hidden = false;
      if (until !== null && until <= Date.now()) {
        // Time ran out while the page was closed.
        endedByTimer = true;
        finish();
        return;
      }
      unlockPlay();
      say(ALLOW_REPLAY ? 'Resumed chain from this device. Finish or Play again.' : 'Your round is still running.');
      if (ALLOW_REPLAY) $('again').hidden = false;
      startTimer(until === null ? undefined : until);
      // In case the page closed before the first start reached the server (the first one still counts).
      if (!roomCode && root.KageStart) root.KageStart('word-chain', daily.date);
      syncViewport();
      $('input').focus();
    } else {
      state.started = false;
      document.body.classList.add('pre-start');
      $('startGate').hidden = false;
      $('playArea').hidden = true;
    }
  }

  function loadSchedule() {
    var day = root.WordChainDaily.gameDate(new Date());
    var url = '/api/archive?game=word-chain&day=' + encodeURIComponent(day);
    return fetch(url, { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('schedule ' + r.status);
        return r.json();
      })
      .then(function (j) {
        var rows = j.archiveRows || [];
        return { letters: root.WordChainDaily.parseSchedule(rows), themes: root.WordChainDaily.parseThemes(rows) };
      })
      .catch(function () { return { letters: Object.create(null), themes: Object.create(null) }; });
  }

  function loadList(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('list ' + r.status);
      return r.text();
    }).then(function (t) { return new Set(t.split('\n').filter(Boolean)); })
      .catch(function () { return null; });
  }

  var todays = null; // today's letter and theme, which rooms leave alone

  function start() {
    state.used = new Set();
    state.chain = [];
    roomCode = null;

    var remote = root.EntendreRemote;
    var approved = remote && remote.approved;
    if (!approved || !approved.size) {
      $('loading').textContent = 'Could not load the word list.';
      return;
    }
    if (!root.Words || typeof root.Words.isDictionaryWord !== 'function') {
      $('loading').textContent = 'Could not load the word list.';
      return;
    }

    // Load words.js after remote.js so wrapWords does not short-circuit WordNet for
    // every approved token (brands / names / IP). Intersection stays shared-DB gated.
    Promise.all([
      loadSchedule(),
      root.WordChainScoring.buildPlayDictionary(
        approved,
        remote.blocked,
        root.Words.isDictionaryWord
      ),
      loadList('../staircase/common.txt'),
      loadList('uncommon.txt'),
    ]).then(function (parts) {
      var schedule = parts[0].letters;
      playDict = parts[1];
      (root.WordChainExtra || []).forEach(function (w) {
        if (!(remote.blocked && remote.blocked.has(w))) playDict.add(w);
      });
      // Without the lists no rarity bonus is given, rather than a wrong one.
      commonLists = parts[2] && parts[3] ? { common: parts[2], familiar: parts[3] } : null;
      var daily = root.WordChainDaily.resolveDaily(null, schedule);
      daily.theme = parts[0].themes[daily.date] || root.WordChainDaily.themeForDate(daily.date);
      if (PRACTICE) {
        // Any letter and theme except today's.
        var round = root.WordChainDaily.randomRound();
        for (var i = 0; i < 20 && (round.letter === daily.letter || round.theme === daily.theme); i++) round = root.WordChainDaily.randomRound();
        daily = { date: daily.date, letter: round.letter, theme: round.theme };
      }
      state.daily = daily;
      todays = daily;
      beginAfterDict(daily);
    }, function () {
      $('loading').textContent = 'Could not load the word list.';
    });
  }

  $('enter').onclick = function () { tryWord($('input').value); };
  $('input').addEventListener('input', updateLenCounter);
  $('input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); tryWord($('input').value); }
  });
  $('finish').onclick = function () { askFinish($('finish')); };
  $('reopen').onclick = reopenResults;
  $('again').onclick = playAgain;
  $('againEnd').onclick = playAgain;
  $('closeEnd').onclick = function () { $('end').hidden = true; };
  $('homeEnd').onclick = function () { root.location.href = '../'; };
  $('share').onclick = share;
  $('privateRoomDone').onclick = function () { if (root.WordChainRooms) root.WordChainRooms.open('end'); };
  $('startBtn').onclick = function () { beginPlay(); };

  bindViewport();

  if (PRACTICE) {
    document.body.classList.add('kd-practice');
    P.bar(function () {
      if (state.finished || !state.started) P.daily();
      else { endedByTimer = false; finish(); }
    });
    $('startBtn').textContent = 'Start practice';
    $('privateRoom').style.display = 'none';
    $('finish').textContent = 'End practice';
    $('kdFinish').textContent = 'End';
    var kicker = document.querySelector('.letter-kicker');
    if (kicker) kicker.textContent = 'Practice letter';
  }

  $('kdMenu').onclick = function () { document.body.classList.toggle('kd-chrome'); };
  $('kdFinish').onclick = function () { askFinish($('kdFinish')); };
  if (root.KageKeys) root.KageKeys.mount($('playArea'), $('input'), function () { tryWord($('input').value); });

  var ready = root.EntendreReady || Promise.resolve();
  ready.then(function () {
    start();
  }, function () {
    $('loading').textContent = 'Could not load the word list.';
  }).then(function () {
    if (!root.PrivateRooms || PRACTICE) return;
    root.PrivateRooms.mount({
      gameId: 'word-chain',
      apiName: 'WordChainRooms',
      nickKey: 'word_chain_nick',
      roundMs: DURATION_MS,
      playAgain: true,
      gameDate: function () { return root.WordChainDaily.gameDate(new Date()); },
      getPuzzle: function () {
        // Every room game has its own letter and theme, so friends can play again and again.
        var round = root.WordChainDaily.randomRound();
        for (var i = 0; todays && i < 20 && (round.letter === todays.letter || round.theme === todays.theme); i++) round = root.WordChainDaily.randomRound();
        return { date: root.WordChainDaily.gameDate(new Date()), letter: round.letter, theme: round.theme };
      },
      startRound: function (code, puzzle, deadlineMs) {
        startRoom(code, puzzle, deadlineMs);
      },
      hideOverlays: function () {
        if ($('end')) $('end').hidden = true;
      },
      onCloseToStart: function (playedRound) {
        if (playedRound) { root.location.reload(); return; }
        if (!state.started && $('startGate')) $('startGate').hidden = false;
      }
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
