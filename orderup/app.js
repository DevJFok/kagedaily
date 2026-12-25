/* OrderUp: drag each new block to its place, highest value at the top. The server judges every placement. */
(function (root) {
  'use strict';
  var API = '/api/orderup';
  var PAUSE_MS = 2000;
  function $(id) { return document.getElementById(id); }
  var state = null;   // what the server last told us
  var uid = '';
  var busy = false;
  var loadRun = 0;
  var resultTimer = 0;   // the result popup waits so the player can see the last block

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
        if (!data || (!data.stack && !data.error)) throw new Error('bad reply ' + res.status);
        data.status = res.status;
        return data;
      });
    });
  }

  function message(text) { $('status').textContent = text || ''; }

  function load() {
    var run = ++loadRun;
    $('retry').hidden = true;
    call('GET').then(function (data) {
      if (run !== loadRun) return;
      if (!data.stack) throw new Error(data.status + ' ' + data.error);
      state = data;
      remember();
      render();
      message('');
    }).catch(function (err) {
      if (run !== loadRun) return;
      $('title').textContent = 'OrderUp';
      // The reason is shown to make a report from a phone useful (remove once OrderUp has settled).
      message('Couldn’t load today’s ranking. (' + ((err && (err.code || err.message)) || 'unknown') + ')');
      $('retry').hidden = false;
    });
  }

  // The homepage reads these to mark the game as played.
  function remember() {
    if (!state.day_over) return;
    var played = read('orderup_played', []);
    if (played.indexOf(state.date) < 0) write('orderup_played', played.concat(state.date));
    var scores = read('orderup_scores', {});
    scores[state.date] = state.day_score;
    write('orderup_scores', scores);
  }

  var motion = !(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function play(node, frames, opts) { if (motion && node && node.animate) node.animate(frames, opts); }

  function number(display) { return parseFloat(String(display).replace(/[^0-9.]/g, '')); }

  // Bar length shows the gaps: the smallest value on screen is short, the largest fills the block.
  function setBars() {
    var nodes = [].slice.call($('stack').querySelectorAll('[data-value]'));
    var values = nodes.map(function (n) { return +n.getAttribute('data-value'); });
    var min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    nodes.forEach(function (n, i) {
      n.style.setProperty('--pct', (max > min ? 22 + 78 * (values[i] - min) / (max - min) : 70).toFixed(1) + '%');
    });
  }

  function confetti(x, y, count) {
    if (!motion || !document.body.animate) return;
    var colours = ['#ffd23f', '#ff5d73', '#2ec5ff', '#4cd964', '#c86bff'];
    var host = $('result').open ? $('result') : document.body;
    for (var i = 0; i < count; i++) {
      var bit = el('i', 'confetti');
      bit.style.left = x + 'px';
      bit.style.top = y + 'px';
      bit.style.background = colours[i % colours.length];
      host.appendChild(bit);
      var dx = (Math.random() - 0.5) * 300, up = -60 - Math.random() * 140, spin = Math.random() * 720 - 360;
      bit.animate([
        { transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: 'translate(' + dx * 0.6 + 'px,' + up + 'px) rotate(' + spin / 2 + 'deg)', opacity: 1, offset: 0.4 },
        { transform: 'translate(' + dx + 'px,' + (up + 260) + 'px) rotate(' + spin + 'deg)', opacity: 0 }
      ], { duration: 900 + Math.random() * 400, easing: 'cubic-bezier(.2,.6,.6,1)', fill: 'forwards' });
      setTimeout(bit.remove.bind(bit), 1400);
    }
  }

  // The new block lands with a squash, flashes green, bursts confetti and shows what it was worth.
  function celebrate(name, gained) {
    var node = [].filter.call($('stack').children, function (n) { return n.getAttribute('data-name') === name; })[0];
    if (!node) return;
    node.classList.add('fresh');
    play(node, [
      { transform: 'scale(1.08, 0.7)' }, { transform: 'scale(0.96, 1.12)' },
      { transform: 'scale(1.03, 0.95)' }, { transform: 'scale(1)' }
    ], { duration: 520, easing: 'ease-out' });
    var box = node.getBoundingClientRect();
    confetti(box.left + box.width / 2, box.top + box.height / 2, 28);
    var pop = el('span', 'pop', '+' + gained + '!');
    node.appendChild(pop);
    setTimeout(function () { pop.remove(); node.classList.remove('fresh'); }, 1100);
    play($('fire'), [{ transform: 'scale(1)' }, { transform: 'scale(1.18) rotate(-4deg)' }, { transform: 'scale(1)' }], { duration: 420 });
  }

  // Runs a change to the stack, then slides every block that moved from its old spot to its new one.
  function slide(change) {
    var nodes = [].slice.call($('stack').children);
    var before = nodes.map(function (n) { return n.offsetTop; });
    change();
    nodes.forEach(function (n, i) {
      var d = before[i] - n.offsetTop;
      if (d && n.id !== 'active') play(n, [{ transform: 'translateY(' + d + 'px)' }, { transform: 'none' }], { duration: 190, easing: 'cubic-bezier(.3,1.5,.6,1)' });
    });
  }

  function blockNode(b, cls) {
    var li = el('li', 'block ' + cls);
    li.setAttribute('data-name', b.name);
    if (b.display) {
      li.setAttribute('data-value', number(b.display));
      li.appendChild(el('i', 'bar'));
    }
    li.appendChild(el('span', 'name', b.name));
    if (b.display) li.appendChild(el('span', 'value', b.display));
    return li;
  }

  function activeNode(name) {
    var li = el('li', 'block active');
    li.id = 'active';
    var grip = el('span', 'grip', '↕');
    grip.setAttribute('aria-hidden', 'true');
    li.appendChild(grip);
    li.appendChild(el('span', 'name', name));
    var arrows = el('span', 'arrows');
    [['up', '▲', -1, 'Move up'], ['down', '▼', 1, 'Move down']].forEach(function (a) {
      var btn = el('button', a[0], a[1]);
      btn.type = 'button';
      btn.setAttribute('aria-label', a[3]);
      btn.onclick = function () { step(a[2]); };
      arrows.appendChild(btn);
    });
    li.appendChild(arrows);
    li.tabIndex = 0;
    li.setAttribute('aria-label', 'New block: ' + name + '. Use arrow keys to move it.');
    li.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        step(e.key === 'ArrowUp' ? -1 : 1);
        li.focus();
      }
    });
    li.addEventListener('pointerdown', startDrag);
    return li;
  }

  function render(missedAt) {
    $('title').textContent = state.title;
    $('kicker').textContent = 'OrderUp · topic ' + (state.round + 1) + ' of ' + state.topics + ' · highest to lowest';
    $('stats').hidden = false;
    $('placedCount').textContent = state.placed + '/' + state.total;
    $('points').textContent = state.day_score;
    $('combo').textContent = '🔥 ' + state.placed;
    $('nextWorth').textContent = state.over ? 'combo' : 'next +' + (state.placed + 1);
    $('meta').textContent = 'data: ' + state.as_of;
    var label = String(state.value_label || 'value').toLowerCase();
    $('topLabel').textContent = '▲ Highest ' + label;
    $('bottomLabel').textContent = '▼ Lowest ' + label;
    var list = $('stack');
    list.innerHTML = '';
    state.stack.forEach(function (b) {
      // The free starting block stays beige: the player did not place it.
      list.appendChild(blockNode(b, b.given ? 'given' : 'placed'));
    });
    if (state.missed) {
      var wrong = blockNode(state.missed, 'wrong');
      list.insertBefore(wrong, list.children[missedAt == null ? list.children.length : missedAt] || null);
    }
    if (state.next) list.appendChild(activeNode(state.next.name));
    $('board').hidden = false;
    $('dock').hidden = false;
    $('placeBtn').hidden = state.over;
    $('placeBtn').disabled = false;
    $('resultsBtn').hidden = !state.over;
    $('resultsBtn').textContent = state.day_over ? 'See result' : 'Next topic';
    setBars();
    arrowState();
  }

  function activeIndex() { return Array.prototype.indexOf.call($('stack').children, $('active')); }

  function arrowState() {
    var a = $('active');
    if (!a) return;
    a.querySelector('.up').disabled = !a.previousElementSibling;
    a.querySelector('.down').disabled = !a.nextElementSibling;
  }

  // Moving the neighbour (not the dragged block) keeps the pointer on the block.
  function step(dir) {
    var a = $('active');
    if (!a || busy) return;
    var list = $('stack');
    slide(function () {
      if (dir < 0 && a.previousElementSibling) list.insertBefore(a.previousElementSibling, a.nextElementSibling);
      if (dir > 0 && a.nextElementSibling) list.insertBefore(a.nextElementSibling, a);
    });
    arrowState();
    a.scrollIntoView({ block: 'nearest' });
  }

  function startDrag(e) {
    if (busy || e.button > 0 || (e.target.closest && e.target.closest('button'))) return;
    var a = e.currentTarget, list = $('stack');
    e.preventDefault();
    if (a.getAnimations) a.getAnimations().forEach(function (x) { x.cancel(); });
    var grab = e.clientY - a.getBoundingClientRect().top;
    var y = e.clientY, frame = 0;
    a.classList.add('dragging');

    function place() {
      // Where the block's top should be, measured inside the list.
      var want = y - grab - list.getBoundingClientRect().top;
      var mid = want + a.offsetHeight / 2;
      var p, n;
      while ((p = a.previousElementSibling) && mid < p.offsetTop + p.offsetHeight / 2) slide(function () { list.insertBefore(p, a.nextElementSibling); });
      while ((n = a.nextElementSibling) && mid > n.offsetTop + n.offsetHeight / 2) slide(function () { list.insertBefore(n, a); });
      var max = list.offsetHeight - a.offsetHeight;
      a.style.transform = 'translateY(' + (Math.max(0, Math.min(max, want)) - a.offsetTop) + 'px)' + (motion ? ' rotate(2.5deg) scale(1.03)' : '');
    }
    // Scroll the page when the finger is near the top or bottom edge, so tall stacks can be reached.
    function tick() {
      var edge = 110, h = root.innerHeight;
      var dy = y < edge ? -Math.ceil((edge - y) / 8) : y > h - edge ? Math.ceil((y - (h - edge)) / 8) : 0;
      if (dy) { root.scrollBy(0, dy); place(); }
      frame = root.requestAnimationFrame(tick);
    }
    function move(ev) { if (ev.pointerId === e.pointerId) { y = ev.clientY; place(); } }
    function end(ev) {
      if (ev.pointerId !== e.pointerId) return;
      root.cancelAnimationFrame(frame);
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerup', end);
      root.removeEventListener('pointercancel', end);
      a.classList.remove('dragging');
      var from = a.style.transform;
      a.style.transform = '';
      play(a, [{ transform: from }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.3,1.5,.6,1)' });
      arrowState();
    }
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    frame = root.requestAnimationFrame(tick);
  }

  function submit() {
    if (busy || !state || state.over) return;
    var index = activeIndex();
    busy = true;
    $('placeBtn').disabled = true;
    message('Checking…');
    var handle = '';
    try { handle = root.EntendreAccount.localHandle() || ''; } catch (e) { handle = ''; }
    call('POST', { date: state.date, round: state.round, step: state.placed + 1, index: index, display_name: handle }).then(function (data) {
      busy = false;
      if (!data.stack) {
        if (data.error === 'new day') { message('A new ranking is up.'); load(); return; }
        throw new Error(data.error);
      }
      var placedName = state.next && state.next.name;
      var gained = data.score - state.score;
      // Another tab or device moved on: show where the run is now.
      if (data.status === 409) { state = data; render(); message(''); return; }
      state = data;
      remember();
      render(data.correct === false ? index : null);
      if (data.day_over && window.KageGuest) {
        var player = window.EntendreAccount.session && window.EntendreAccount.session();
        if (player && player.isAnonymous) window.KageGuest.announce(handle);
      }
      if (data.correct) celebrate(placedName, gained);
      if (data.correct === false) {
        message('Not quite. ' + data.missed.name + ': ' + data.missed.display);
        var wrong = document.querySelector('.block.wrong');
        wrong.scrollIntoView({ block: 'center' });
        play(wrong, [0, -14, 12, -10, 8, -5, 0].map(function (x) { return { transform: 'translateX(' + x + 'px)' }; }), { duration: 550 });
        play($('board'), [{ transform: 'translateY(0)' }, { transform: 'translateY(6px)' }, { transform: 'translateY(0)' }], { duration: 220 });
        resultTimer = setTimeout(showResult, PAUSE_MS);
      } else if (data.over) {
        message(data.correct ? 'All ' + data.total + ' placed!' : '');
        resultTimer = setTimeout(showResult, PAUSE_MS);
      } else if (data.correct) {
        message('Correct. Next block is at the bottom.');
        $('active').scrollIntoView({ block: 'nearest' });
        play($('active'), [{ transform: 'translateY(70px) scale(0.8)', opacity: 0 }, { transform: 'translateY(-8px) scale(1.04)', opacity: 1 }, { transform: 'none' }], { duration: 420, delay: 250, fill: 'backwards', easing: 'ease-out' });
      } else {
        message('');
      }
    }).catch(function () {
      busy = false;
      $('placeBtn').disabled = false;
      message('Couldn’t check that. Try again.');
    });
  }

  function nextTopic() {
    clearTimeout(resultTimer);
    $('result').close();
    message('Loading the next topic…');
    $('board').hidden = true;
    $('dock').hidden = true;
    load();
    root.scrollTo(0, 0);
  }

  function showResult() {
    clearTimeout(resultTimer);
    if (!state || !state.over) return;
    var box = $('result');
    var done = state.day_over;
    $('result-title').textContent = done ? 'Today’s OrderUp' : state.won ? 'Perfect stack!' : 'Topic over';
    $('resultCount').textContent = done ? state.day_score + (state.day_score === 1 ? ' point' : ' points') : state.placed + ' / ' + state.total;
    $('resultScore').textContent = done ? '' : '+' + state.score + ' points · ' + state.day_score + ' so far';
    var list = $('resultTopics');
    list.textContent = '';
    if (done) state.rounds.forEach(function (r) { list.appendChild(el('li', '', r.title + ': ' + r.placed + '/' + state.total + ' · ' + r.score)); });
    $('resultNote').textContent = done ? 'Three new rankings arrive at midnight New York time.' : 'Topic ' + (state.round + 2) + ' of ' + state.topics + ' is next.';
    $('nextTopicBtn').hidden = done;
    $('shareBtn').hidden = !done;
    $('scoreCurve').hidden = true;
    if (!box.open) {
      box.showModal();
      play(box, [{ transform: 'scale(0.7)', opacity: 0 }, { transform: 'scale(1.04)', opacity: 1 }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' });
      if (state.won) [0, 350, 700].forEach(function (t) { setTimeout(function () { confetti(root.innerWidth / 2, root.innerHeight / 3, 45); }, t); });
    }
    if (done && root.ScoreCurve) root.ScoreCurve.show({ game: 'orderup', date: state.date, a: 'orderup', b: 'daily', score: state.day_score });
  }

  function shareText() {
    var day = new Date(state.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    var lines = state.rounds.map(function (r) {
      return new Array(r.placed + 1).join('🟩') + (r.won ? '' : '🟥') + ' ' + r.placed + '/' + state.total;
    });
    return ['OrderUp · ' + day + ' · ' + state.day_score + (state.day_score === 1 ? ' point' : ' points')].concat(lines, root.location.origin + '/orderup/').join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        $('shareBtn').textContent = 'Copied';
        setTimeout(function () { $('shareBtn').textContent = 'Share result'; }, 1200);
      }).catch(function () { root.prompt('Copy your result', text); });
    } else {
      root.prompt('Copy your result', text);
    }
  }

  $('shareBtn').onclick = function () {
    var text = shareText();
    if (navigator.share) {
      navigator.share({ text: text }).catch(function (err) { if (!err || err.name !== 'AbortError') copyText(text); });
      return;
    }
    copyText(text);
  };
  $('placeBtn').onclick = submit;
  $('resultsBtn').onclick = function () { if (state.day_over) showResult(); else nextTopic(); };
  $('nextTopicBtn').onclick = nextTopic;
  $('retry').onclick = load;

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
