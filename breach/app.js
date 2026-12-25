/* Breach: tap chips to build a code, lock it, and see how soon the Breach bot would guess it. The server scores. */
(function (root) {
  'use strict';
  var API = '/api/breach';
  var REPLAY_MS = 3400;
  var LABEL = { word: 'Word', emoji: 'Emoji', number: 'Number', symbol: 'Symbol' };
  function $(id) { return document.getElementById(id); }
  var state = null;   // what the server last told us
  var picks = [];     // chip index per slot for the round being played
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

  var codeText = function (round, code) {
    return code.map(function (chip, i) { return state.rounds[round].slots[i].chips[chip]; }).join(' ');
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
    var slots = $('slots');
    slots.textContent = '';
    round.slots.forEach(function (slot, i) {
      var full = picks[i] != null;
      slots.appendChild(el('div', 'slot ' + slot.type + (full ? ' full' : ''), full ? slot.chips[picks[i]] : LABEL[slot.type]));
    });
    var trays = $('trays');
    trays.textContent = '';
    round.slots.forEach(function (slot, i) {
      var tray = el('div', 'tray ' + slot.type);
      tray.setAttribute('role', 'group');
      tray.setAttribute('aria-label', LABEL[slot.type]);
      slot.chips.forEach(function (chip, c) {
        var b = el('button', 'chip', chip);
        b.type = 'button';
        b.setAttribute('aria-pressed', picks[i] === c ? 'true' : 'false');
        b.onclick = function () {
          if (busy) return;
          picks[i] = c;
          b.parentNode.querySelectorAll('.chip').forEach(function (x, k) { x.setAttribute('aria-pressed', k === c ? 'true' : 'false'); });
          var box = slots.children[i];
          box.textContent = chip;
          box.classList.add('full');
          ready();
        };
        tray.appendChild(b);
      });
      trays.appendChild(tray);
    });
    $('lockBtn').textContent = hack ? 'Lock guess' : 'Lock code';
    ready();
  }

  function ready() {
    var need = state.rounds[state.round].slots.length;
    var have = picks.filter(function (p) { return p != null; }).length;
    $('lockBtn').disabled = busy || have < need;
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
