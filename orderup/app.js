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
        if (!data || (!data.stack && !data.error)) throw new Error('bad reply');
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
      if (!data.stack) throw new Error(data.error);
      state = data;
      remember();
      render();
      message('');
    }).catch(function () {
      if (run !== loadRun) return;
      $('title').textContent = 'OrderUp';
      message('Couldn’t load today’s ranking.');
      $('retry').hidden = false;
    });
  }

  // The homepage reads these to mark the game as played.
  function remember() {
    if (!state.over) return;
    var played = read('orderup_played', []);
    if (played.indexOf(state.date) < 0) write('orderup_played', played.concat(state.date));
    var scores = read('orderup_scores', {});
    scores[state.date] = state.score;
    write('orderup_scores', scores);
  }

  function blockNode(b, cls) {
    var li = el('li', 'block ' + cls);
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
    $('meta').textContent = state.placed + ' / ' + state.total + ' placed · ' + state.score + ' points · data: ' + state.as_of;
    var label = String(state.value_label || 'value').toLowerCase();
    $('topLabel').textContent = '▲ Highest ' + label;
    $('bottomLabel').textContent = '▼ Lowest ' + label;
    var list = $('stack');
    list.innerHTML = '';
    state.stack.forEach(function (b) {
      // The free starting block stays beige: the player did not place it.
      list.appendChild(blockNode(b, b.given ? '' : 'placed'));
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
    if (dir < 0 && a.previousElementSibling) list.insertBefore(a.previousElementSibling, a.nextElementSibling);
    if (dir > 0 && a.nextElementSibling) list.insertBefore(a.nextElementSibling, a);
    arrowState();
    a.scrollIntoView({ block: 'nearest' });
  }

  function startDrag(e) {
    if (busy || e.button > 0 || (e.target.closest && e.target.closest('button'))) return;
    var a = e.currentTarget, list = $('stack');
    e.preventDefault();
    var grab = e.clientY - a.getBoundingClientRect().top;
    var y = e.clientY, frame = 0;
    a.classList.add('dragging');

    function place() {
      // Where the block's top should be, measured inside the list.
      var want = y - grab - list.getBoundingClientRect().top;
      var mid = want + a.offsetHeight / 2;
      var p, n;
      while ((p = a.previousElementSibling) && mid < p.offsetTop + p.offsetHeight / 2) list.insertBefore(p, a.nextElementSibling);
      while ((n = a.nextElementSibling) && mid > n.offsetTop + n.offsetHeight / 2) list.insertBefore(n, a);
      var max = list.offsetHeight - a.offsetHeight;
      a.style.transform = 'translateY(' + (Math.max(0, Math.min(max, want)) - a.offsetTop) + 'px)';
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
      a.style.transform = '';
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
    call('POST', { date: state.date, step: state.placed + 1, index: index, display_name: handle }).then(function (data) {
      busy = false;
      if (!data.stack) {
        if (data.error === 'new day') { message('A new ranking is up.'); load(); return; }
        throw new Error(data.error);
      }
      state = data;
      remember();
      render(data.correct === false ? index : null);
      if (data.correct === false) {
        message('Not quite. ' + data.missed.name + ': ' + data.missed.display);
        document.querySelector('.block.wrong').scrollIntoView({ block: 'center' });
        setTimeout(showResult, PAUSE_MS);
      } else if (data.over) {
        message(data.correct ? 'All ' + data.total + ' placed!' : '');
        setTimeout(showResult, PAUSE_MS);
      } else if (data.correct) {
        message('Correct. Next block is at the bottom.');
        $('active').scrollIntoView({ block: 'nearest' });
      } else {
        message('');
      }
    }).catch(function () {
      busy = false;
      $('placeBtn').disabled = false;
      message('Couldn’t check that. Try again.');
    });
  }

  function showResult() {
    var box = $('result');
    $('result-title').textContent = state.won ? 'Perfect stack!' : 'Game over';
    $('resultCount').textContent = state.placed + ' / ' + state.total;
    $('resultScore').textContent = state.score + ' points';
    $('resultNote').textContent = state.title + ' · a new ranking arrives at midnight New York time.';
    if (!box.open) box.showModal();
    if (root.ScoreCurve) root.ScoreCurve.show({ game: 'orderup', date: state.date, a: 'orderup', b: 'daily', score: state.score });
  }

  function shareText() {
    var day = new Date(state.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    var bar = new Array(state.placed + 1).join('🟩') + (state.won ? '' : '🟥');
    return ['OrderUp · ' + day + ' · ' + state.title, bar, state.placed + '/' + state.total + ' · ' + state.score + ' points',
      root.location.origin + '/orderup/'].join('\n');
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
  $('resultsBtn').onclick = showResult;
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
