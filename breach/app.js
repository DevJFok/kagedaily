/* Breach: crack a fictional person's code from clues, then defend one of your own against the Breach bot. The server
   checks every guess and scores. */
(function (root) {
  'use strict';
  var API = '/api/breach';
  var REPLAY_MS = 3400;
  var LABEL = { word: 'Word', number: 'Number', symbol: 'Symbol' };
  function $(id) { return document.getElementById(id); }
  var state = null;   // what the server last told us
  var picks = [];     // chip tokens in the order the player tapped them
  var typed = [];     // this visit's guesses, only to label the rows. Never saved anywhere.
  var busy = false;
  var timers = [];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function read(key, fallback) {
    try { return JSON.parse(root.localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function write(key, v) { try { root.localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  function message(text) { $('status').textContent = text || ''; }

  // App Check starts after the page loads, so the first request can be a moment early: retry a 401.
  function call(method, body, tries) {
    var acct = root.EntendreAccount;
    return acct.ensurePlayer().then(function (user) {
      if (!user) throw new Error('no player');
      return user.getIdToken();
    }).then(function (token) {
      var init = { method: method, headers: { Authorization: 'Bearer ' + token } };
      if (body) {
        init.headers['Content-Type'] = 'text/plain;charset=utf-8';
        init.body = JSON.stringify(body);
      }
      return root.fetch(API, init);
    }).then(function (res) {
      if (res.status === 401 && (tries || 0) < 6) return wait(700).then(function () { return call(method, body, (tries || 0) + 1); });
      return res.json().then(function (data) {
        if (!data || (!data.phase && !data.error)) throw new Error('bad reply ' + res.status);
        data.status = res.status;
        return data;
      });
    });
  }

  // The same shape the server accepts: one word, two digits and one symbol. Anything else is never sent.
  function guessShape(text) {
    var s = String(text || '').trim().toUpperCase();
    var parts = s.match(/[A-Z]+|[0-9]+|[!-\/:-@[-`{-~]/g) || [];
    if (s.length > state.crack.length || parts.join('') !== s || parts.length !== 3) return null;
    var words = parts.filter(function (p) { return /^[A-Z]+$/.test(p); });
    var numbers = parts.filter(function (p) { return /^[0-9]{2}$/.test(p); });
    return words.length === 1 && numbers.length === 1 ? s : null;
  }

  function chipOf(token) {
    var trays = state.defend.trays;
    for (var t = 0; t < trays.length; t++) {
      for (var c = 0; c < trays[t].chips.length; c++) {
        if (trays[t].chips[c].token === token) return { type: trays[t].type, text: trays[t].chips[c].text, take: trays[t].take };
      }
    }
    return null;
  }
  var codeText = function (code) {
    return code.map(function (token) { return chipOf(token).text; }).join(' ');
  };
  var num = function (n) { return n.toLocaleString('en-US'); };

  // The homepage reads these to mark the game as played.
  function remember() {
    if (state.phase !== 'done') return;
    var played = read('breach_played', []);
    if (played.indexOf(state.date) < 0) write('breach_played', played.concat(state.date));
    var scores = read('breach_scores', {});
    scores[state.date] = state.total;
    write('breach_scores', scores);
  }

  var NUMBER_MARK = { right: ['✓ number', 'yes'], higher: ['▲ number higher', 'no'], lower: ['▼ number lower', 'no'] };
  function markRow(m, i) {
    var li = el('li');
    li.appendChild(el('b', '', typed[i] || 'Guess ' + (i + 1)));
    var yes = function (ok, label) { return [(ok ? '✓ ' : '✗ ') + label, ok ? 'yes' : 'no']; };
    [yes(m.word, 'word'), NUMBER_MARK[m.number], yes(m.symbol, 'symbol'), yes(m.order, 'order')].forEach(function (mark) {
      li.appendChild(el('span', 'mark ' + mark[1], mark[0]));
    });
    return li;
  }

  function renderGuesses(host) {
    host.textContent = '';
    state.crack.guesses.forEach(function (m, i) { host.appendChild(markRow(m, i)); });
  }

  function renderCrack() {
    var c = state.crack;
    $('kicker').textContent = 'Round 1 of 2 · Crack · guess ' + (c.guesses.length + 1) + ' of ' + c.max;
    $('title').textContent = 'Crack the code: ' + c.target;
    var clues = $('clues');
    clues.textContent = '';
    c.clues.forEach(function (line) { clues.appendChild(el('li', '', line)); });
    $('policy').textContent = 'Policy: ' + c.policy + ', in any order.';
    renderGuesses($('marks'));
    $('guessBtn').disabled = busy;
  }

  function renderDefend() {
    var d = state.defend;
    var c = state.crack;
    $('kicker').textContent = 'Round 2 of 2 · Defend · ' + num(d.codes) + ' codes';
    $('title').textContent = 'Now defend one. ' + d.theme;
    $('crackLine').textContent = c.cracked ? 'You cracked it on guess ' + c.guesses.length + ': +' + c.points : 'Not cracked this time.';
    var trays = $('trays');
    trays.textContent = '';
    d.trays.forEach(function (tray) {
      var box = el('div', 'tray ' + tray.type);
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', LABEL[tray.type] + (tray.take > 1 ? ', pick ' + tray.take : ''));
      tray.chips.forEach(function (chip) {
        var b = el('button', 'chip', chip.text);
        b.type = 'button';
        b.dataset.token = chip.token;
        b.onclick = function () { if (!busy) add(chip.token); };
        box.appendChild(b);
      });
      trays.appendChild(box);
    });
    showPicks();
  }

  // A tap adds the chip to the next slot. When that kind of chip is already used up, it replaces the last one of its kind.
  function add(token) {
    var chip = chipOf(token);
    var same = picks.filter(function (p) { return chipOf(p).type === chip.type; });
    if (same.length < chip.take) picks.push(token);
    else picks[picks.lastIndexOf(same[same.length - 1])] = token;
    showPicks();
  }

  function showPicks() {
    var slots = $('slots');
    slots.textContent = '';
    for (var i = 0; i < state.defend.slots; i++) {
      var token = picks[i];
      var full = token != null;
      var chip = full ? chipOf(token) : null;
      var slot = el('button', 'slot' + (full ? ' full ' + chip.type : ''), full ? chip.text : String(i + 1));
      slot.type = 'button';
      slot.disabled = !full;
      slot.setAttribute('aria-label', full ? 'Remove ' + chip.text : 'Empty slot ' + (i + 1));
      slot.onclick = (function (at) { return function () { if (!busy) { picks.splice(at, 1); showPicks(); } }; })(i);
      slots.appendChild(slot);
    }
    $('trays').querySelectorAll('.chip').forEach(function (b) {
      b.setAttribute('aria-pressed', picks.indexOf(Number(b.dataset.token)) >= 0 ? 'true' : 'false');
    });
    ready();
  }

  function ready() {
    $('lockBtn').disabled = busy || picks.length < state.defend.slots;
  }

  function renderDone() {
    var c = state.crack;
    var r = state.defend.result;
    $('kicker').textContent = 'Breach · ' + state.date;
    $('title').textContent = 'Run complete. ' + c.target;
    $('total').textContent = state.total + '/400';
    var rows = $('rows');
    rows.textContent = '';
    var one = el('li', '', 'Round 1 · crack');
    one.appendChild(el('b', '', c.cracked ? 'Cracked on guess ' + c.guesses.length : 'Not cracked'));
    one.appendChild(document.createTextNode(c.points + ' pts'));
    rows.appendChild(one);
    var two = el('li', '', 'Round 2 · defend');
    two.appendChild(el('b', '', codeText(r.code)));
    two.appendChild(document.createTextNode('Breached on guess #' + num(r.rank) + ' of ' + num(r.total) + ' · ' + r.points + ' pts'));
    r.reasons.forEach(function (line) { two.appendChild(el('p', 'meta', line)); });
    rows.appendChild(two);
    renderGuesses($('doneMarks'));
    var next = (root.KD_GAMES || []).filter(function (g) {
      return g.status === 'live' && g.id !== 'breach' && read(g.played_key, []).indexOf(state.date) < 0;
    })[0];
    $('nextGameBtn').hidden = !next;
    if (next) {
      $('nextGameBtn').href = '../' + next.path;
      $('nextGameBtn').textContent = 'Next game: ' + next.name;
    }
  }

  function render() {
    $('crack').hidden = state.phase !== 'crack';
    $('play').hidden = state.phase !== 'defend';
    $('done').hidden = state.phase !== 'done';
    if (state.phase === 'crack') renderCrack();
    else if (state.phase === 'defend') renderDefend();
    else renderDone();
  }

  function renderReport() {
    var report = state.report;
    $('report').hidden = !report;
    if (!report) return;
    var body = $('reportBody');
    body.textContent = '';
    body.appendChild(el('p', 'meta', report.date + ' · ' + report.target + ' · code was ' + report.answer));
    body.appendChild(el('h3', '', 'Most predictable codes · ' + report.theme));
    var list = el('ol');
    report.top.forEach(function (chips) { list.appendChild(el('li', '', chips.join(' '))); });
    body.appendChild(list);
    var mine = report.mine;
    body.appendChild(el('p', 'meta', (mine ? 'You: #' + num(mine.rank) + ' of ' + num(mine.total) : 'You did not finish')
      + ' · ' + report.players + (report.players === 1 ? ' player' : ' players')));
  }

  // The bot's guesses scroll past while the counter climbs to the player's code.
  function replay(frames) {
    var box = $('replay');
    var result = state.defend.result;
    var still = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var list = $('guesses');
    list.textContent = '';
    $('verdict').textContent = '';
    $('points').textContent = '';
    $('tip').textContent = '';
    $('counter').textContent = '#0';
    $('replayBtn').textContent = 'Skip';
    var done = false;
    function show(frame, hit) {
      $('counter').textContent = '#' + num(frame.n);
      list.appendChild(el('li', hit ? 'hit' : '', codeText(frame.code)));
      while (list.children.length > 4) list.removeChild(list.firstChild);
    }
    function finish() {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      timers = [];
      list.textContent = '';
      show(frames[frames.length - 1], true);
      $('verdict').textContent = 'BREACHED on guess #' + num(result.rank) + ' of ' + num(result.total);
      $('points').textContent = '+' + result.points + ' points';
      $('tip').textContent = result.reasons.join(' ');
      $('replayBtn').textContent = 'See result';
    }
    $('replayBtn').onclick = function () {
      if (!done) { finish(); return; }
      box.close();
      render();
      root.scrollTo(0, 0);
    };
    box.oncancel = function (e) { e.preventDefault(); $('replayBtn').onclick(); };
    box.showModal();
    if (still || frames.length < 2) { finish(); return; }
    var step = REPLAY_MS / frames.length;
    frames.slice(0, -1).forEach(function (f, i) { timers.push(setTimeout(function () { show(f, false); }, i * step)); });
    timers.push(setTimeout(finish, REPLAY_MS));
  }

  function handle() {
    try { return root.EntendreAccount.localHandle() || ''; } catch (e) { return ''; }
  }

  // Sends one guess or one locked code and takes the server's new state. `after` runs when it was accepted.
  function send(body, working, after) {
    if (busy) return;
    busy = true;
    if (state.phase === 'defend') ready(); else $('guessBtn').disabled = true;
    message(working);
    body.date = state.date;
    body.display_name = handle();
    call('POST', body).then(function (data) {
      busy = false;
      if (!data.phase) {
        if (data.error === 'new day') { load(); return; }
        throw new Error(data.error);
      }
      data.report = state.report;
      state = data;
      remember();
      message('');
      // Another tab or device had already moved this run on: show where it is now.
      if (data.status === 409) { render(); return; }
      after(data);
    }).catch(function () {
      busy = false;
      if (state.phase === 'defend') ready(); else $('guessBtn').disabled = false;
      message('Couldn’t send that. Try again.');
    });
  }

  function guess(e) {
    e.preventDefault();
    if (busy) return;
    var text = guessShape($('guess').value);
    if (!text) { message('Use one word, a 2-digit number and one symbol, like TIGER42!'); return; }
    var number = state.crack.guesses.length;
    send({ guess: text, number: number }, 'Checking…', function () {
      typed[number] = text;
      $('guess').value = '';
      render();
      if (state.phase === 'crack') $('guess').focus();
      else root.scrollTo(0, 0);
    });
  }

  function lock() {
    if (busy || $('lockBtn').disabled) return;
    send({ code: picks.slice() }, 'Locking…', function (data) {
      picks = [];
      if (!data.replay) { render(); return; }
      if (root.KageGuest) {
        var player = root.EntendreAccount.session && root.EntendreAccount.session();
        if (player && player.isAnonymous) root.KageGuest.announce(handle());
      }
      replay(data.replay);
    });
  }

  function load() {
    $('retry').hidden = true;
    message('');
    call('GET').then(function (data) {
      if (data.error === 'no puzzle today') {
        $('title').textContent = 'No target today yet.';
        message('Check back soon.');
        return;
      }
      if (!data.phase) throw new Error(data.status + ' ' + data.error);
      state = data;
      picks = [];
      remember();
      render();
      renderReport();
    }).catch(function (err) {
      $('title').textContent = 'Breach';
      message('Couldn’t load today’s target. (' + ((err && (err.code || err.message)) || 'unknown') + ')');
      $('retry').hidden = false;
    });
  }

  // One row of squares per guess: word, number, symbol, order. No answers.
  function shareText() {
    var day = new Date(state.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    var rows = state.crack.guesses.map(function (m) {
      return [m.word, m.number === 'right', m.symbol, m.order].map(function (ok) { return ok ? '🟩' : '⬛'; }).join('');
    });
    return ['Breach ' + day].concat(rows, 'Total ' + state.total + '/400', root.location.origin + '/breach/').join('\n');
  }

  function share() {
    var text = shareText();
    var copy = function () {
      return root.navigator.clipboard.writeText(text).then(function () { $('shareMsg').textContent = 'Copied.'; }, function () { $('shareMsg').textContent = text; });
    };
    if (root.navigator.share && /Mobi|Android|iPhone|iPad/.test(root.navigator.userAgent)) root.navigator.share({ text: text }).catch(copy);
    else copy();
  }

  $('guessForm').onsubmit = guess;
  $('lockBtn').onclick = lock;
  $('retry').onclick = load;
  $('shareBtn').onclick = share;
  load();
})(window);
