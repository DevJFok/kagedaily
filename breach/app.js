/* Breach: tap chips to build a code, lock it, and see how soon the Breach bot would guess it. The server scores. */
(function (root) {
  'use strict';
  var API = '/api/breach';
  var REPLAY_MS = 3400;
  var LABEL = { word: 'Word', number: 'Number', symbol: 'Symbol' };
  function $(id) { return document.getElementById(id); }
  var state = null;   // what the server last told us
  var picks = [];     // chip tokens in the order the player tapped them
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
        if (!data || (!data.rounds && !data.error)) throw new Error('bad reply ' + res.status);
        data.status = res.status;
        return data;
      });
    });
  }

  function chipOf(round, token) {
    var tray = state.rounds[round].trays.filter(function (t) { return token >= t.first && token < t.first + t.chips.length; })[0];
    return { type: tray.type, text: tray.chips[token - tray.first], take: tray.take };
  }
  var codeText = function (round, code) {
    return code.map(function (token) { return chipOf(round, token).text; }).join(' ');
  };

  // The homepage reads these to mark the game as played.
  function remember() {
    if (!state.over) return;
    var played = read('breach_played', []);
    if (played.indexOf(state.date) < 0) write('breach_played', played.concat(state.date));
    var scores = read('breach_scores', {});
    scores[state.date] = state.total;
    write('breach_scores', scores);
  }

  function renderPlay() {
    var round = state.rounds[state.round];
    var hack = round.kind === 'hack';
    $('kicker').textContent = 'Round ' + (state.round + 1) + ' of ' + state.rounds.length + ' · ' + (hack ? 'Hack' : 'Defend') + ' · ' + round.codes.toLocaleString('en-US') + ' codes';
    $('title').textContent = (hack ? 'Guess the most popular code. ' : '') + round.theme;
    var trays = $('trays');
    trays.textContent = '';
    round.trays.forEach(function (tray) {
      var box = el('div', 'tray ' + tray.type);
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', LABEL[tray.type] + (tray.take > 1 ? ', pick ' + tray.take : ''));
      tray.chips.forEach(function (chip, c) {
        var b = el('button', 'chip', chip);
        b.type = 'button';
        b.dataset.token = tray.first + c;
        b.onclick = function () { if (!busy) add(tray.first + c); };
        box.appendChild(b);
      });
      trays.appendChild(box);
    });
    $('lockBtn').textContent = hack ? 'Lock guess' : 'Lock code';
    showPicks();
  }

  // A tap adds the chip to the next slot. When that kind of chip is already used up, it replaces the last one of its kind.
  function add(token) {
    var round = state.round;
    var chip = chipOf(round, token);
    var same = picks.filter(function (p) { return chipOf(round, p).type === chip.type; });
    if (same.length < chip.take) picks.push(token);
    else picks[picks.lastIndexOf(same[same.length - 1])] = token;
    showPicks();
  }

  function showPicks() {
    var round = state.rounds[state.round];
    var slots = $('slots');
    slots.textContent = '';
    for (var i = 0; i < round.slots; i++) {
      var token = picks[i];
      var full = token != null;
      var chip = full ? chipOf(state.round, token) : null;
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
    $('lockBtn').disabled = busy || picks.length < state.rounds[state.round].slots;
  }

  function summary(i) {
    var r = state.results[i];
    var at = '#' + r.rank.toLocaleString('en-US') + ' of ' + r.total.toLocaleString('en-US');
    return state.rounds[i].kind === 'hack' ? 'Your guess was ' + at + ' · ' + r.points + ' pts' : 'Breached on guess ' + at + ' · ' + r.points + ' pts';
  }

  function renderDone() {
    $('kicker').textContent = 'Breach · ' + state.date;
    $('title').textContent = 'Run complete. ' + state.rounds[0].theme;
    $('total').textContent = state.total + '/' + state.rounds.length * 100;
    var rows = $('rows');
    rows.textContent = '';
    state.results.forEach(function (r, i) {
      var li = el('li', '', 'Round ' + (i + 1));
      li.appendChild(el('b', '', codeText(i, r.code)));
      li.appendChild(document.createTextNode(summary(i)));
      rows.appendChild(li);
    });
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
    $('play').hidden = state.over;
    $('done').hidden = !state.over;
    if (state.over) renderDone(); else renderPlay();
  }

  function renderReport() {
    var report = state.report;
    $('report').hidden = !report;
    if (!report) return;
    var body = $('reportBody');
    body.textContent = '';
    body.appendChild(el('p', 'meta', report.date + ' · ' + report.theme));
    report.rounds.forEach(function (r, i) {
      var hack = state.rounds[i].kind === 'hack';
      body.appendChild(el('h3', '', 'Round ' + (i + 1) + (hack ? ' · hack' : '') + ' · top 5'));
      var list = el('ol');
      r.top.forEach(function (chips) { list.appendChild(el('li', '', chips.join(' '))); });
      body.appendChild(list);
      var mine = report.mine[i];
      body.appendChild(el('p', 'meta', (mine ? 'You: #' + mine.rank.toLocaleString('en-US') + ' of ' + mine.total.toLocaleString('en-US') : 'You did not play this round')
        + ' · ' + r.players + (r.players === 1 ? ' player' : ' players')));
    });
  }

  // The bot's guesses scroll past while the counter climbs to the player's code.
  function replay(round, frames) {
    var box = $('replay');
    var result = state.results[round];
    var hack = state.rounds[round].kind === 'hack';
    var still = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var list = $('guesses');
    list.textContent = '';
    $('verdict').textContent = '';
    $('points').textContent = '';
    $('tip').textContent = '';
    $('counter').textContent = '#0';
    $('replayBtn').textContent = 'Skip';
    var done = false;
    function add(frame, hit) {
      $('counter').textContent = '#' + frame.n.toLocaleString('en-US');
      list.appendChild(el('li', hit ? 'hit' : '', codeText(round, frame.code)));
      while (list.children.length > 4) list.removeChild(list.firstChild);
    }
    function finish() {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      timers = [];
      list.textContent = '';
      add(frames[frames.length - 1], true);
      var of = ' of ' + result.total.toLocaleString('en-US');
      $('verdict').textContent = hack ? 'Your guess was #' + result.rank.toLocaleString('en-US') + of : 'BREACHED on guess #' + result.rank.toLocaleString('en-US') + of;
      $('points').textContent = '+' + result.points + ' points';
      $('tip').textContent = state.rounds[round].tip;
      $('replayBtn').textContent = state.over ? 'See result' : 'Next round';
    }
    $('replayBtn').onclick = function () {
      if (!done) { finish(); return; }
      box.close();
      render();
      root.scrollTo(0, 0);
    };
    box.oncancel = function (e) { e.preventDefault(); $('replayBtn').onclick(); };
    box.showModal();
    // The hack round is a reveal, not an attack on your code.
    if (hack || still || frames.length < 2) { finish(); return; }
    var step = REPLAY_MS / frames.length;
    frames.slice(0, -1).forEach(function (f, i) { timers.push(setTimeout(function () { add(f, false); }, i * step)); });
    timers.push(setTimeout(finish, REPLAY_MS));
  }

  function lock() {
    if (busy || $('lockBtn').disabled) return;
    busy = true;
    ready();
    message('Locking…');
    var round = state.round;
    var handle = '';
    try { handle = root.EntendreAccount.localHandle() || ''; } catch (e) { handle = ''; }
    call('POST', { date: state.date, round: round, code: picks.slice(), display_name: handle }).then(function (data) {
      busy = false;
      if (!data.rounds) {
        if (data.error === 'new day') { load(); return; }
        throw new Error(data.error);
      }
      data.report = state.report;
      state = data;
      picks = [];
      remember();
      message('');
      // Another tab or device had already locked this round: show where the run is now.
      if (data.status === 409 || !data.replay) { render(); return; }
      if (data.over && root.KageGuest) {
        var player = root.EntendreAccount.session && root.EntendreAccount.session();
        if (player && player.isAnonymous) root.KageGuest.announce(handle);
      }
      replay(round, data.replay);
    }).catch(function () {
      busy = false;
      ready();
      message('Couldn’t lock that. Try again.');
    });
  }

  function load() {
    $('retry').hidden = true;
    message('');
    call('GET').then(function (data) {
      if (!data.rounds) throw new Error(data.status + ' ' + data.error);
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

  function share() {
    var r = state.results;
    var day = new Date(state.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    var text = 'Breach ' + day + ' · survived ' + r.slice(0, 3).map(function (x) { return '#' + x.rank; }).join(' / ')
      + ' · hack ' + r[3].points + ' pts · total ' + state.total + '/400 · ' + root.location.origin + '/breach/';
    var copy = function () {
      return root.navigator.clipboard.writeText(text).then(function () { $('shareMsg').textContent = 'Copied.'; }, function () { $('shareMsg').textContent = text; });
    };
    if (root.navigator.share && /Mobi|Android|iPhone|iPad/.test(root.navigator.userAgent)) root.navigator.share({ text: text }).catch(copy);
    else copy();
  }

  $('lockBtn').onclick = lock;
  $('retry').onclick = load;
  $('shareBtn').onclick = share;
  load();
})(window);
