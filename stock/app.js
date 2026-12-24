/* Stock game (Call the Close): guess where each stock closed. The server keeps the answer until the guess is locked. */
(function (root) {
  'use strict';
  var API = '/api/stock';
  var SVG = 'http://www.w3.org/2000/svg';
  function $(id) { return document.getElementById(id); }
  var state = null;    // what the server last told us
  var shown = 0;       // the round on screen
  var guess = null;    // the unlocked guess for the current round
  var moved = false;   // the player has set a guess
  var domain = null;   // [low, high] prices on the chart while guessing
  var view = null;     // the chart's current geometry
  var uid = '';
  var busy = false;
  var loadRun = 0;
  var drawing = 0;     // reveal animation frame

  var motion = !(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function read(key, fallback) {
    try { return JSON.parse(root.localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function write(key, v) { try { root.localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }

  // App Check starts after the page loads, so the first request can be a moment early: retry a 401.
  function call(method, body, tries) {
    var acct = root.EntendreAccount;
    return acct.ensurePlayer().then(function (user) {
      if (!user) throw new Error('no player');
      uid = user.uid;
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
        data.status = res.status;
        return data;
      });
    });
  }

  function money(v) { return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(v) { return (v > 0 ? '+' : '') + v.toFixed(1) + '%'; }
  function day(iso) { return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); }
  function span(days) {
    if (days < 15) return 'about ' + Math.max(1, Math.round(days / 5)) + ' week' + (days >= 8 ? 's' : '');
    if (days < 40) return 'about 1 month';
    if (days < 230) return 'about ' + Math.round(days / 21) + ' months';
    if (days < 380) return 'about 1 year';
    return 'about ' + (days / 252).toFixed(1).replace(/\.0$/, '') + ' years';
  }
  function message(text) { $('status').textContent = text || ''; }

  function load() {
    var run = ++loadRun;
    $('retry').hidden = true;
    call('GET').then(function (data) {
      if (run !== loadRun) return;
      if (!data.rounds) throw new Error(data.status + ' ' + data.error);
      state = data;
      message('');
      remember();
      show(data.round);
    }).catch(function (err) {
      if (run !== loadRun) return;
      message('Couldn’t load today’s stocks. (' + ((err && (err.code || err.message)) || 'unknown') + ')');
      $('retry').hidden = false;
    });
  }

  // The homepage reads these to mark the game as played.
  function remember() {
    if (!state.day_over) return;
    var played = read('stock_played', []);
    if (played.indexOf(state.date) < 0) write('stock_played', played.concat(state.date));
    var scores = read('stock_scores', {});
    scores[state.date] = state.day_score;
    write('stock_scores', scores);
  }

  function roundsBar() {
    var box = $('rounds');
    box.textContent = '';
    state.rounds.forEach(function (r, i) {
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.appendChild(document.createTextNode('Round ' + (i + 1)));
      var v = document.createElement('b');
      v.textContent = r.done ? String(r.score) : '/' + r.max;
      b.appendChild(v);
      b.disabled = !r.ticker;
      if (i === shown) b.setAttribute('aria-current', 'true');
      b.onclick = function () { if (!busy) show(i); };
      li.appendChild(b);
      box.appendChild(li);
    });
    box.hidden = false;
  }

  function show(i) {
    cancelAnimationFrame(drawing);
    shown = i;
    var r = state.rounds[i];
    $('game').hidden = false;
    $('sample').hidden = !state.sample;
    $('title').textContent = r.name;
    var tag = document.createElement('small');
    tag.textContent = r.ticker;
    $('title').appendChild(tag);
    $('start').textContent = 'Closed at ' + money(r.start_close) + ' on ' + day(r.start_date) + '. Where did it close on ' + day(r.end_date) + ' (' + span(r.trading_days) + ' later)?';
    if (!r.done) {
      guess = r.start_close;
      moved = false;
      domain = [r.start_close * r.range[0], r.start_close * r.range[1]];
    }
    roundsBar();
    controls();
    draw(false);
  }

  function controls() {
    var r = state.rounds[shown];
    $('adjust').hidden = r.done;
    $('submit').hidden = r.done;
    $('submit').disabled = !moved;
    $('submit').textContent = moved ? 'Lock in guess' : 'Drag the line to set your guess';
    $('outcome').hidden = !r.done;
    var lastDone = state.day_over;
    var hasNext = r.done && (lastDone || shown < state.round);
    $('next').hidden = !hasNext;
    $('next').textContent = lastDone ? 'See result' : 'Next stock';
    $('chart').classList.toggle('done', r.done);
  }

  function readout(value, start, prefix) {
    var change = ((value - start) / start) * 100;
    $('price').textContent = money(value);
    $('change').textContent = (prefix || '') + pct(change);
    $('change').className = change > 0.05 ? 'pos' : change < -0.05 ? 'neg' : '';
  }

  function node(name, attrs, parent) {
    var n = document.createElementNS(SVG, name);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(n);
    return n;
  }
  function label(svg, x, y, text, anchor, cls) {
    var n = node('text', { x: x, y: y, 'text-anchor': anchor || 'start', class: cls || 'axis' }, svg);
    n.textContent = text;
    return n;
  }

  // Prices up the side, time across: the old close on the left, the latest trading day on the right.
  function draw(animate) {
    var r = state.rounds[shown];
    var svg = $('chart');
    var box = svg.getBoundingClientRect();
    var w = Math.max(280, box.width);
    var h = Math.max(220, box.height);
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.textContent = '';
    var lo, hi;
    if (r.done) {
      var all = r.closes.concat(r.guess);
      var min = Math.min.apply(null, all);
      var max = Math.max.apply(null, all);
      var pad = Math.max((max - min) * 0.12, max * 0.02);
      lo = Math.max(0, min - pad);
      hi = max + pad;
    } else {
      lo = domain[0];
      hi = domain[1];
    }
    var x0 = 12, x1 = w - 56, y0 = 12, y1 = h - 22;
    var y = function (v) { return y1 - ((v - lo) / (hi - lo)) * (y1 - y0); };
    view = { w: w, h: h, x0: x0, x1: x1, y0: y0, y1: y1, lo: lo, hi: hi, y: y };
    for (var i = 0; i <= 4; i++) {
      var v = lo + ((hi - lo) * i) / 4;
      node('line', { x1: 0, x2: x1, y1: y(v), y2: y(v), class: 'grid' }, svg);
      label(svg, w - 6, y(v) + 4, '$' + (v >= 100 ? Math.round(v) : v.toFixed(v >= 10 ? 1 : 2)), 'end');
    }
    label(svg, x0, h - 6, day(r.start_date));
    label(svg, x1, h - 6, day(r.end_date), 'end');
    node('line', { x1: x0, x2: x1, y1: y(r.start_close), y2: y(r.start_close), class: 'startline' }, svg);
    node('circle', { cx: x0, cy: y(r.start_close), r: 5, class: 'dot' }, svg);
    if (r.done) reveal(svg, r, animate);
    else drawGuess(svg, r);
  }

  function drawGuess(svg, r) {
    var gy = view.y(guess);
    node('line', { x1: view.x0 + (view.x1 - view.x0) * 0.35, x2: view.x1, y1: gy, y2: gy, class: 'guessline' }, svg);
    node('circle', { cx: view.x1, cy: gy, r: 13, class: 'handle' }, svg);
    node('path', { d: 'M' + (view.x1 - 5) + ' ' + (gy - 3) + 'l5 -5 5 5 M' + (view.x1 - 5) + ' ' + (gy + 3) + 'l5 5 5 -5', class: 'handle-mark' }, svg);
    readout(guess, r.start_close);
  }

  function reveal(svg, r, animate) {
    var last = r.closes.length - 1;
    var x = function (i) { return view.x0 + ((view.x1 - view.x0) * i) / last; };
    node('line', { x1: view.x0, x2: view.x1, y1: view.y(r.guess), y2: view.y(r.guess), class: 'guessline' }, svg);
    var d = r.closes.map(function (c, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + view.y(c).toFixed(1); }).join('');
    var path = node('path', { d: d, class: 'path' }, svg);
    var tip = node('circle', { cx: x(0), cy: view.y(r.closes[0]), r: 4.5, class: 'dot' }, svg);
    view.x = x;
    view.ready = false;

    function finish() {
      path.removeAttribute('stroke-dasharray');
      path.removeAttribute('stroke-dashoffset');
      tip.setAttribute('cx', x(last));
      tip.setAttribute('cy', view.y(r.actual));
      view.ready = true;
      view.tip = tip;
      view.scrub = node('line', { x1: x(last), x2: x(last), y1: view.y0, y2: view.y1, class: 'scrub' }, svg);
      view.text = label(svg, view.x0 + 4, view.y0 + 12, 'Slide along the chart to see any day', 'start', 'tip');
      view.scrub.style.display = 'none';
      outcome(r);
      busy = false;
    }

    readout(r.actual, r.start_close);
    if (!animate || !motion) { finish(); return; }
    busy = true;
    $('outcome').textContent = '';
    $('next').hidden = true;
    var length = path.getTotalLength();
    path.setAttribute('stroke-dasharray', length);
    path.setAttribute('stroke-dashoffset', length);
    var from = null;
    function frame(now) {
      if (from === null) from = now;
      var t = Math.min(1, (now - from) / 1800);
      var done = length * t;
      path.setAttribute('stroke-dashoffset', length - done);
      var p = path.getPointAtLength(done);
      tip.setAttribute('cx', p.x);
      tip.setAttribute('cy', p.y);
      var i = Math.min(last, Math.max(0, Math.round(((p.x - view.x0) / (view.x1 - view.x0)) * last)));
      readout(r.closes[i], r.start_close);
      if (t < 1) drawing = requestAnimationFrame(frame);
      else { readout(r.actual, r.start_close); finish(); controls(); $('outcome').hidden = false; }
    }
    drawing = requestAnimationFrame(frame);
  }

  function outcome(r) {
    var p = $('outcome');
    p.textContent = '';
    function line(a, b, c) {
      p.appendChild(document.createTextNode(a));
      var s = document.createElement('b');
      s.textContent = b;
      p.appendChild(s);
      p.appendChild(document.createTextNode(c || ''));
      p.appendChild(document.createElement('br'));
    }
    line('It closed at ', money(r.actual), ' (' + pct(r.change_pct) + ' since ' + day(r.start_date) + ').');
    line('Your guess: ', money(r.guess), ', off by ' + r.error_pct.toFixed(1) + '%.');
    line('', '+' + r.score, ' of ' + r.max + ' points');
    // A link to MadeHere when it has this company's products.
    if (r.makes && r.makes.length) {
      p.appendChild(document.createTextNode(r.name + ' makes the ' + r.makes[0] + '. '));
      var a = document.createElement('a');
      a.href = '../madehere/';
      a.textContent = 'Play MadeHere';
      p.appendChild(a);
    }
  }

  // Set the guess from a finger position, or slide along the revealed path.
  function point(e) {
    if (!state || !view) return;
    var r = state.rounds[shown];
    var box = $('chart').getBoundingClientRect();
    var px = ((e.clientX - box.left) / box.width) * view.w;
    var py = ((e.clientY - box.top) / box.height) * view.h;
    if (!r.done) {
      if (busy) return;
      var v = view.lo + ((view.y1 - Math.min(view.y1, Math.max(view.y0, py))) / (view.y1 - view.y0)) * (view.hi - view.lo);
      setGuess(v);
      return;
    }
    if (!view.ready) return;
    var last = r.closes.length - 1;
    var i = Math.round(Math.min(1, Math.max(0, (px - view.x0) / (view.x1 - view.x0))) * last);
    var x = view.x(i);
    view.scrub.style.display = '';
    view.scrub.setAttribute('x1', x);
    view.scrub.setAttribute('x2', x);
    view.tip.setAttribute('cx', x);
    view.tip.setAttribute('cy', view.y(r.closes[i]));
    view.text.textContent = day(r.dates[i]) + ' · ' + money(r.closes[i]);
    readout(r.closes[i], r.start_close);
  }

  function setGuess(v) {
    guess = Math.max(0.01, Math.round(v * 100) / 100);
    moved = true;
    if (guess > domain[1]) domain[1] = guess * 1.05;
    if (guess < domain[0]) domain[0] = Math.max(0, guess * 0.95);
    controls();
    draw(false);
  }

  function widen() {
    var size = domain[1] - domain[0];
    domain = [Math.max(0, domain[0] - size * 0.3), domain[1] + size * 0.6];
    draw(false);
  }

  function submit() {
    if (busy || !moved || !state || state.rounds[shown].done) return;
    busy = true;
    $('submit').disabled = true;
    message('');
    var index = shown;
    var handle = '';
    try { handle = root.EntendreAccount.localHandle() || ''; } catch (e) { handle = ''; }
    call('POST', { date: state.date, round: index, guess: guess, display_name: handle }).then(function (data) {
      if (data.status === 409) { busy = false; load(); return; }
      if (!data.rounds) throw new Error(data.status + ' ' + data.error);
      state = data;
      remember();
      var player = root.EntendreAccount.current && root.EntendreAccount.current();
      if (state.day_over && player && player.isAnonymous && root.KageGuest) root.KageGuest.announce(handle);
      roundsBar();
      controls();
      $('next').hidden = true;
      $('outcome').hidden = false;
      draw(true);
      if (!motion) controls();
    }).catch(function (err) {
      busy = false;
      $('submit').disabled = false;
      message('Couldn’t send your guess. Try again. (' + ((err && (err.code || err.message)) || 'unknown') + ')');
    });
  }

  function mark(error) { return error <= 3 ? '🟩' : error <= 10 ? '🟨' : error <= 25 ? '🟧' : '🟥'; }

  function showResult() {
    $('total').textContent = state.day_score + ' / ' + state.max_score;
    var list = $('lines');
    list.textContent = '';
    state.rounds.forEach(function (r) {
      var li = document.createElement('li');
      var a = document.createElement('span');
      a.textContent = mark(r.error_pct) + ' ' + r.ticker + ' · off ' + r.error_pct.toFixed(1) + '%';
      var b = document.createElement('span');
      b.textContent = r.score + ' / ' + r.max;
      li.appendChild(a);
      li.appendChild(b);
      list.appendChild(li);
    });
    if (!$('result').open) $('result').showModal();
    if (root.ScoreCurve) root.ScoreCurve.show({ game: 'stock', date: state.date, a: 'stock', b: 'daily', score: state.day_score });
  }

  // No company names in the share, so it spoils nothing.
  function shareText() {
    var lines = state.rounds.map(function (r, i) { return (i + 1) + ' ' + mark(r.error_pct) + ' off ' + r.error_pct.toFixed(1) + '%'; });
    var head = 'Call the Close · ' + day(state.date) + ' · ' + state.day_score + '/' + state.max_score;
    return [head].concat(lines, root.location.origin + '/stock/').join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        $('share').textContent = 'Copied';
        setTimeout(function () { $('share').textContent = 'Share result'; }, 1200);
      }).catch(function () { root.prompt('Copy your result', text); });
    } else {
      root.prompt('Copy your result', text);
    }
  }

  var chart = $('chart');
  var dragging = false;
  chart.addEventListener('pointerdown', function (e) {
    dragging = true;
    try { chart.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
    point(e);
    e.preventDefault();
  });
  chart.addEventListener('pointermove', function (e) {
    if (dragging || (e.pointerType === 'mouse' && state && state.rounds[shown].done)) point(e);
  });
  ['pointerup', 'pointercancel'].forEach(function (name) { chart.addEventListener(name, function () { dragging = false; }); });

  $('down').onclick = function () { setGuess(guess - state.rounds[shown].start_close * 0.005); };
  $('up').onclick = function () { setGuess(guess + state.rounds[shown].start_close * 0.005); };
  $('widen').onclick = widen;
  $('submit').onclick = submit;
  $('next').onclick = function () { if (state.day_over) showResult(); else show(state.round); };
  $('retry').onclick = load;
  $('share').onclick = function () {
    var text = shareText();
    if (navigator.share) {
      navigator.share({ text: text }).catch(function (err) { if (!err || err.name !== 'AbortError') copyText(text); });
      return;
    }
    copyText(text);
  };
  root.addEventListener('resize', function () { if (state && !busy) draw(false); });

  // Each account has its own run, so reload when the player signs in or out.
  if (root.SiteChrome) {
    root.SiteChrome.init({
      onAuthChange: function () {
        var user = root.EntendreAccount.current && root.EntendreAccount.current();
        if (user && uid && user.uid !== uid) { uid = user.uid; load(); }
      }
    });
  }
  load();
})(window);
