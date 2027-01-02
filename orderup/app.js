/* OrderUp: drag each new block to its place, highest value at the top. The server judges every placement.
 * A day is three rounds of four guesses (state.rules 'rounds'). Days saved before that still play by lives. */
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
  var firstVisit = !read('orderup_seen', 0) && !read('orderup_played', []).length;
  // Practice: past rankings, nothing saved or counted. See assets/practice.js.
  var P = root.KagePractice;
  var PRACTICE = !!(P && P.active) && !/[?&]room=/.test(root.location.search);
  // Private room: one topic for everyone, no round timer, judged by the server like the daily game. Results show
  // once everyone has finished, or after ten minutes with the points so far.
  var ROOM_MS = 600000;
  var ROOM_KEYS = ['topic', 'seed', 'rounds'];
  var room = null;    // the server's room run, plus { deadline, done } while a room game is on
  var ROUND_POPUP_MS = 1000;
  var CARD_MS = 2000;  // the card before rounds two and three
  var announced = {}; // round popups already shown, so none comes back
  var gaining = false;  // a life is on its way back: its heart stays dark until it lands
  var lifeTimers = [];
  var lifeNodes = [];
  var roomTimer = 0;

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
  function call(method, body, tries, query) {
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
      return root.fetch(API + (query || (PRACTICE && method === 'GET' ? '?practice=1' : '')), init);
    }).then(function (res) {
      if (res.status === 401 && (tries || 0) < 6) return wait(700).then(function () { return call(method, body, (tries || 0) + 1, query); });
      return res.json().then(function (data) {
        if (!data || (!data.stack && !data.topic && !data.error)) throw new Error('bad reply ' + res.status);
        data.status = res.status;
        return data;
      });
    });
  }

  function message(text) { $('status').textContent = text || ''; }

  function load() {
    var run = ++loadRun;
    $('retry').hidden = true;
    var held = PRACTICE && state && state.practice; // the next topic of the same practice game
    var inRoom = room && !room.done;
    (inRoom ? call('POST', { room: roomRun() }) : held ? call('POST', { practice: held }) : call('GET')).then(function (data) {
      if (run !== loadRun) return;
      if (PRACTICE && data.status === 404) {
        $('title').textContent = 'OrderUp practice';
        message('No past rankings to practise yet. Try again tomorrow.');
        return;
      }
      if (!data.stack) throw new Error(data.status + ' ' + data.error);
      state = data;
      remember();
      settleLife();
      clearRoundPopup();
      busy = false;
      render();
      message('');
      announceRound(); // practice starts with no start card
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
    if (PRACTICE || room || !state.day_over) return;
    var played = read('orderup_played', []);
    if (played.indexOf(state.date) < 0) write('orderup_played', played.concat(state.date));
    var scores = read('orderup_scores', {});
    scores[state.date] = state.day_score;
    write('orderup_scores', scores);
  }

  var motion = !(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function play(node, frames, opts) { if (motion && node && node.animate) node.animate(frames, opts); }

  // Blocks are coloured by where they sit, coral at the top to green at the bottom.
  var SHADES = ['#ff8a7a', '#ffa766', '#ffc857', '#ffe066', '#c9e96b', '#86dca8'];
  function paint() {
    var nodes = [].slice.call($('stack').querySelectorAll('.block:not(.active):not(.wrong)'));
    nodes.forEach(function (n, i) {
      n.style.setProperty('--c', SHADES[nodes.length > 1 ? Math.round(i * (SHADES.length - 1) / (nodes.length - 1)) : 0]);
    });
  }

  function iconNode(icon) {
    var box = el('span', 'icon');
    box.setAttribute('aria-hidden', 'true');
    var flag = /^flag:([a-z]{2})$/.exec(icon || '');
    if (flag) {
      var img = el('img');
      img.src = 'flags/' + flag[1] + '.svg';
      img.alt = '';
      img.draggable = false;
      box.appendChild(img);
    } else box.textContent = icon || '';
    return box;
  }

  function confetti(x, y, count) {
    if (!motion || !document.body.animate) return;
    var colours = ['#ffd447', '#ff8a7a', '#4db8e8', '#86dca8', '#17233b'];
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

  var behavior = motion ? 'smooth' : 'auto';

  // Scrolls so the block sits near the middle of the screen.
  function centre(node) {
    if (!node) return;
    var box = node.getBoundingClientRect();
    root.scrollBy({ top: box.top + box.height / 2 - root.innerHeight / 2, behavior: behavior });
  }

  // The part of the screen a block can be seen in: below the sticky bar, above the bottom button.
  function visibleBand() {
    var bar = $('topicbar').getBoundingClientRect();
    var button = ($('placeBtn').hidden ? $('resultsBtn') : $('placeBtn')).getBoundingClientRect();
    return { top: Math.max(0, bar.bottom) + 4, bottom: (button.height ? button.top : root.innerHeight) - 8 };
  }

  // Source name and data date, shown once a topic has ended.
  function sourceName(url) {
    if (!/^https?:\/\//.test(url || '')) return '';
    return /wikipedia\.org/.test(url) ? 'Wikipedia' : url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
  }
  function sourceLine(url, asOf) {
    var parts = [sourceName(url), asOf].filter(Boolean);
    return parts.length ? 'Sources: ' + parts.join(', ') : '';
  }

  function sourceInto(host, lead, url, asOf) {
    host.appendChild(document.createTextNode(lead));
    if (/^https?:\/\//.test(url || '')) {
      var link = el('a', '', sourceName(url));
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      host.appendChild(link);
    }
    host.appendChild(document.createTextNode(' · data: ' + asOf));
  }

  // The first live game this browser has not finished today.
  function nextGame(date) {
    return (root.KD_GAMES || []).filter(function (g) {
      return g.status === 'live' && g.id !== 'orderup' && read(g.played_key, []).indexOf(date) < 0;
    })[0];
  }

  // Runs a change to the stack, then slides every block that moved from its old spot to its new one.
  function slide(change, ms) {
    var nodes = [].slice.call($('stack').children);
    var before = nodes.map(function (n) { return n.offsetTop; });
    change();
    nodes.forEach(function (n, i) {
      var d = before[i] - n.offsetTop;
      if (d && n.id !== 'active') play(n, [{ transform: 'translateY(' + d + 'px)' }, { transform: 'none' }], { duration: ms || 190, easing: 'cubic-bezier(.3,1.5,.6,1)' });
    });
  }

  function kindOf(b) { return b.given ? 'given' : b.miss ? 'missed' : 'placed'; }

  function blockNode(b, cls) {
    var li = el('li', 'block ' + cls);
    li.setAttribute('data-name', b.name);
    li.appendChild(iconNode(b.icon));
    li.appendChild(el('span', 'name', b.name));
    if (b.display) li.appendChild(el('span', 'value', b.display));
    return li;
  }

  function activeNode(name, icon) {
    var li = el('li', 'block active');
    li.id = 'active';
    li.appendChild(iconNode(icon));
    var label = el('span', 'name', name);
    li.appendChild(label);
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

  // The slim title bar appears only once the big title has scrolled away.
  if (root.IntersectionObserver) {
    new root.IntersectionObserver(function (seen) {
      $('topicbar').classList.toggle('stuck', !seen[0].isIntersecting && seen[0].boundingClientRect.top < 0);
    }).observe($('title'));
  } else $('topicbar').classList.add('stuck');

  // 8-bit hearts: red for a life left, dark for one lost.
  var HEART = ['0110110', '1221111', '1211111', '1111111', '0111110', '0011100', '0001000'];
  function heart(full) {
    var line = '', fill = '';
    HEART.forEach(function (row, y) {
      for (var x = 0; x < row.length; x++) {
        if (row[x] === '0') continue;
        line += '<rect x="' + (x * 2 - 1) + '" y="' + (y * 2 - 1) + '" width="4" height="4"/>';
        fill += '<rect x="' + (x * 2) + '" y="' + (y * 2) + '" width="2" height="2" fill="' + (!full ? '#2a3350' : row[x] === '2' ? '#ff9c86' : '#e5484d') + '"/>';
      }
    });
    return '<svg width="16" height="16" viewBox="-1 -1 16 16" shape-rendering="crispEdges" aria-hidden="true"><g fill="' + (full ? '#f4efe6' : '#6b7391') + '">' + line + '</g>' + fill + '</svg>';
  }

  // Days saved under older rules: with lives (hearts and a popup every five blocks), or before that with neither.
  function hasLives() { return !!state && typeof state.lives === 'number'; }
  function isRounds() { return !!state && state.rules === 'rounds'; }

  // Under the title: a group of four bars for each round, with what each guess is worth. Green right, red wrong.
  function roundBars() {
    var box = $('roundBars');
    box.hidden = !isRounds();
    box.innerHTML = '';
    if (!isRounds()) return;
    var said = [];
    state.rounds.forEach(function (r, i) {
      var group = el('span', 'ou-group' + (i === state.round && !state.day_over ? ' now' : ''));
      r.marks.forEach(function (mark, k) {
        var cell = el('span', 'ou-guess' + (mark === true ? ' right' : mark === false ? ' wrong' : ''));
        cell.appendChild(el('i'));
        cell.appendChild(el('small', '', String(r.points[k])));
        group.appendChild(cell);
      });
      box.appendChild(group);
      said.push('Round ' + (i + 1) + ': ' + r.marks.filter(function (m) { return m === true; }).length + ' right of ' + r.marks.filter(function (m) { return m !== null; }).length);
    });
    box.setAttribute('aria-label', said.join(', '));
  }

  function hearts() {
    var box = $('hearts');
    box.hidden = !hasLives();
    if (!hasLives()) return;
    var out = '';
    for (var i = 0; i < state.max_lives; i++) out += heart(i < state.lives - (gaining ? 1 : 0));
    box.innerHTML = out;
    box.setAttribute('aria-label', state.lives + ' of ' + state.max_lives + ' lives');
  }

  function segments(filled, spark) {
    [].forEach.call($('segs').children, function (seg, i) {
      seg.classList.toggle('on', i < filled);
      seg.classList.toggle('spark', !!spark && i === filled - 1);
    });
  }

  // The row under the title: the streak toward a life back, not shown with all lives.
  var drawnStreak = 0;
  function streakBar() {
    $('streakRow').hidden = !hasLives();
    if (!hasLives()) return;
    if (gaining) return; // the life-back animation is drawing the bar
    var streak = state.streak || 0;
    var near = streak === 2;
    $('streak').classList.toggle('off', state.lives === state.max_lives || state.over);
    $('streak').classList.toggle('near', near);
    $('streakLabel').textContent = near ? '1 more for a life' : 'Streak';
    segments(streak, streak > drawnStreak);
    drawnStreak = streak;
  }

  // Ends the life-back animation where it would have finished. The next placement calls this.
  function settleLife() {
    lifeTimers.forEach(clearTimeout);
    lifeTimers = [];
    lifeNodes.forEach(function (n) { n.remove(); });
    lifeNodes = [];
    $('lifeUp').hidden = true;
    if (!gaining) return;
    gaining = false;
    hearts();
    streakBar();
  }

  function later(fn, ms) { lifeTimers.push(setTimeout(fn, ms)); }

  // Three in a row: the full bar goes up in smoke, a heart flies to the empty one, then the bar starts again.
  // gaining is already set, so render() has left the heart dark.
  function lifeGained() {
    var N = root.KDNinja;
    var still = !N || N.still;
    var bar = $('segs');
    $('streak').classList.remove('off', 'near');
    $('streakLabel').textContent = 'Streak';
    segments(3, !still);
    drawnStreak = 0;
    function land() {
      gaining = false;
      hearts();
      var back = $('hearts').children[state.lives - 1];
      if (back && !still) back.classList.add('pop');
      $('lifeUp').hidden = false;
      segments(0);
      $('streakLabel').textContent = 'Life back';
      later(function () {
        $('lifeUp').hidden = true;
        streakBar();
      }, 1100);
    }
    if (still) { land(); return; }
    later(function () {
      segments(0);
      [0.15, 0.5, 0.85].forEach(function (x) { N.puff(bar, bar.offsetWidth * x, bar.offsetHeight / 2); });
    }, 300);
    later(function () {
      var to = $('hearts').children[state.lives - 1];
      if (!to) { land(); return; }
      var from = bar.getBoundingClientRect(), end = to.getBoundingClientRect();
      var fly = el('span', 'ou-fly');
      fly.innerHTML = heart(true);
      fly.style.left = end.left + 'px';
      fly.style.top = end.top + 'px';
      document.body.appendChild(fly);
      lifeNodes.push(fly);
      var dx = from.left + from.width / 2 - end.left, dy = from.top - end.top;
      play(fly, [
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(1.6)' },
        { transform: 'translate(' + dx / 2 + 'px,' + (dy / 2 - 28) + 'px) scale(1.5)' },
        { transform: 'none' },
      ], { duration: 450, easing: 'ease-in', fill: 'both' });
      later(function () { fly.remove(); land(); }, 450);
    }, 650);
  }

  function clearRoundPopup() {
    var old = document.querySelector('.ou-round');
    if (old) old.remove();
  }

  // The card before rounds two and three names the topic. Older lives days say
  // "Round 2 · 4 points each" before blocks 1, 6, 11 and 16. It closes by itself and blocks play while it is up.
  function announceRound(after) {
    var rounds = isRounds();
    if ((!hasLives() && !rounds) || state.over || !state.next || (rounds ? state.round_no === 1 || state.placed !== 0 : state.placed % 5 !== 0) || !$('startGate').hidden) return;
    var key = [loadRun, state.date, state.round, state.placed].join(':');
    if (announced[key]) return;
    announced[key] = true;
    var game = loadRun;
    var lines = rounds
      ? [shownTitle(state.title)]
      : ['Round ' + state.round_no, state.points_each + ' points each'];
    busy = true;
    function show() {
      if (game !== loadRun || (room && room.done)) return;
      // Behind a how-to or a practice tip it would run out unseen.
      if (document.querySelector('dialog[open]')) { setTimeout(show, 200); return; }
      var cover = el('div', 'ou-round');
      cover.setAttribute('role', 'status');
      var card = el('div', 'ou-round-card' + (rounds ? ' ou-round-topic' : ''));
      lines.forEach(function (line, i) { card.appendChild(el(i === 0 ? 'b' : 'span', '', line)); });
      cover.appendChild(card);
      document.body.appendChild(cover);
      var shut = false;
      function close() {
        if (shut) return;
        shut = true;
        clearTimeout(timer);
        if (game !== loadRun || !cover.isConnected) { cover.remove(); return; }
        busy = false;
        var N = root.KDNinja;
        if (!N || N.still) { cover.remove(); return; }
        var box = card.getBoundingClientRect();
        card.remove();
        cover.classList.add('gone');
        [0.2, 0.5, 0.8].forEach(function (x) {
          N.puff(cover, box.left + box.width * x, box.top + box.height / 2);
        });
        setTimeout(function () { cover.remove(); }, 500);
      }
      var x = el('button', 'ou-round-x', '×');
      x.type = 'button';
      x.setAttribute('aria-label', 'Close');
      x.addEventListener('click', close);
      card.appendChild(x);
      var timer = setTimeout(close, rounds ? CARD_MS : ROUND_POPUP_MS);
    }
    setTimeout(show, after || 0);
  }

  // "Biggest" could mean people or land. Days already set still carry the old wording.
  function shownTitle(title) {
    return String(title || '').replace(/^(?:Biggest|Largest) (US )?cities/, 'Most populated $1cities');
  }
  function whatIsRanked(valueLabel) {
    if (!/^population/i.test(valueLabel || '')) return '';
    return 'Ranked by number of people' + (/city limits/i.test(valueLabel) ? ' inside city limits' : '') + ', not land area';
  }

  function render() {
    document.body.classList.toggle('kd-round', !state.day_over && $('startGate').hidden);
    $('startBtn').textContent = state.day_over ? 'See result' : 'Play today';
    $('title').textContent = shownTitle(state.title);
    $('whatLine').textContent = whatIsRanked(state.value_label);
    $('whatLine').hidden = !$('whatLine').textContent;
    var mode = PRACTICE ? 'OrderUp practice · ' : room ? 'OrderUp room · ' : 'OrderUp · ';
    // With lives, only the round popup names the round.
    $('kicker').textContent = isRounds() ? mode + 'round ' + state.round_no + ' of ' + state.topics
      : hasLives()
      ? mode.replace(' · ', '')
      : mode + 'topic ' + (state.round + 1) + ' of ' + state.topics + ' · highest to lowest';
    hearts();
    streakBar();
    roundBars();
    $('stats').hidden = isRounds();
    $('placedCount').textContent = state.placed + ' of ' + state.total;
    $('placedFill').style.transform = 'scaleX(' + (state.total ? state.placed / state.total : 0) + ')';
    $('points').textContent = state.day_score;
    $('combo').textContent = '+' + (hasLives() ? state.points_each : state.placed < 10 ? 2 : 3);
    $('fire').hidden = !!state.over || isRounds();
    $('placeBtn').textContent = isRounds() ? 'Place it +' + state.points_each : 'Place it';
    // Where the figures come from, under the title. No link during play: the source page shows the answers.
    $('srcLine').textContent = sourceLine(state.source_url, state.as_of);
    $('srcLine').hidden = !$('srcLine').textContent;
    $('meta').textContent = '';
    if (state.over) sourceInto($('meta'), 'Source: ', state.source_url, state.as_of);
    $('barTitle').textContent = shownTitle(state.title);
    // The bar that stays on screen carries the lives too, once the hearts have scrolled away.
    $('barCount').textContent = state.placed + '/' + state.total + (hasLives() ? ' · ♥ ' + state.lives : '');
    var label = String(state.value_label || 'value').toLowerCase();
    $('topLabel').textContent = 'Highest ' + label;
    $('bottomLabel').textContent = 'Lowest ' + label;
    var list = $('stack');
    list.innerHTML = '';
    // Blocks get smaller as the stack grows. This only changes between turns.
    list.className = 'stack' + (state.placed >= 15 ? ' size-small' : state.placed >= 8 ? ' size-mid' : '');
    state.stack.forEach(function (b) {
      // The free starting block stays beige: the player did not place it.
      list.appendChild(blockNode(b, kindOf(b)));
    });
    if (state.missed) {
      var wrong = blockNode(state.missed, 'wrong');
      var at = state.missed.correct_index;
      list.insertBefore(wrong, list.children[at == null ? list.children.length : at] || null);
    }
    if (state.next) list.appendChild(activeNode(state.next.name, state.next.icon));
    $('board').hidden = false;
    $('dock').hidden = false;
    $('hint').hidden = !(firstVisit && state.next);
    if (!$('hint').hidden) write('orderup_seen', 1);
    $('placeBtn').hidden = state.over;
    $('placeBtn').disabled = false;
    $('resultsBtn').hidden = !state.over;
    $('resultsBtn').textContent = state.day_over ? 'See result' : isRounds() ? 'Next round' : 'Next topic';
    arrowState();
    keepInView();
  }

  // On a short screen a long topic title can push the new block under the bottom button: bring it up.
  function keepInView() {
    root.requestAnimationFrame(function () {
      var a = $('active'), button = $('placeBtn');
      if (!a || button.hidden || !$('startGate').hidden) return;
      var over = a.getBoundingClientRect().bottom + 12 - button.getBoundingClientRect().top;
      if (over > 0) root.scrollBy(0, over);
    });
  }

  function activeIndex() { return Array.prototype.indexOf.call($('stack').children, $('active')); }

  function arrowState() {
    paint();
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
    centre(a);
  }

  function startDrag(e) {
    if (busy || e.button > 0 || (e.target.closest && e.target.closest('button'))) return;
    var a = e.currentTarget, list = $('stack');
    e.preventDefault();
    if (a.getAnimations) a.getAnimations().forEach(function (x) { x.cancel(); });
    var grab = e.clientY - a.getBoundingClientRect().top;
    var startY = e.clientY, y = e.clientY, frame = 0;
    var armed = { up: false, down: false };
    var zone = 90;
    a.classList.add('dragging');

    function place() {
      // Where the block's top should be: under the finger, but never behind the bar or the button.
      var band = visibleBand();
      var top = Math.max(band.top, Math.min(band.bottom - a.offsetHeight, y - grab));
      var want = top - list.getBoundingClientRect().top;
      // Judged by the block's leading edge: it is taller than the others, so its middle can never get above the top one.
      var bottom = want + a.offsetHeight;
      var p, n;
      while ((p = a.previousElementSibling) && want < p.offsetTop + p.offsetHeight / 2) slide(function () { list.insertBefore(p, a.nextElementSibling); });
      while ((n = a.nextElementSibling) && bottom > n.offsetTop + n.offsetHeight / 2) slide(function () { list.insertBefore(n, a); });
      var max = list.offsetHeight - a.offsetHeight;
      a.style.transform = 'translateY(' + (Math.max(0, Math.min(max, want)) - a.offsetTop) + 'px)' + (motion ? ' rotate(2.5deg) scale(1.03)' : '');
    }
    // Scroll near the top and bottom edges, faster the closer the finger is. An edge only counts once the
    // finger has been away from it or has moved toward it, so picking the block up does not scroll.
    function speed(depth) { return Math.ceil(Math.pow(Math.min(1, depth / zone), 1.6) * 22); }
    function tick() {
      var band = visibleBand();
      var nearTop = band.top + zone - y, nearBottom = y - (band.bottom - zone);
      if (nearTop <= 0 || y < startY - 12) armed.up = true;
      if (nearBottom <= 0 || y > startY + 12) armed.down = true;
      var dy = nearTop > 0 && armed.up ? -speed(nearTop) : nearBottom > 0 && armed.down ? speed(nearBottom) : 0;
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
      var band = visibleBand(), box = a.getBoundingClientRect();
      if (box.top < band.top || box.bottom > band.bottom) centre(a);
      play(a, [{ transform: from }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.3,1.5,.6,1)' });
      arrowState();
    }
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    frame = root.requestAnimationFrame(tick);
  }

  // A wrong block turns red where the player put it, waits, then moves to where it belongs.
  // gate: waits for the player before the block moves (practice); otherwise a short pause.
  function showMiss(data, block, index, gate) {
    var list = $('stack');
    var old = $('active');
    if (old) old.remove();
    var before = data.stack.filter(function (b) { return b.name !== block.name; });
    var have = [].map.call(list.children, function (n) { return n.getAttribute('data-name'); });
    // Show the values for blocks that had none before the first placement.
    before.forEach(function (b) {
      var at = have.indexOf(b.name);
      if (at >= 0 && b.display) list.replaceChild(blockNode(b, kindOf(b)), list.children[at]);
    });
    var wrong = blockNode(block, 'wrong');
    list.insertBefore(wrong, list.children[index] || null);
    paint();
    hearts(); // the life goes the moment the block turns red
    streakBar(); // and the streak empties
    roundBars();
    $('hint').hidden = true;
    message('Not quite. ' + block.name + ': ' + block.display);
    centre(wrong);
    play(wrong, [0, -14, 12, -10, 8, -5, 0].map(function (x) { return { transform: 'translateX(' + x + 'px)' }; }), { duration: 550 });
    return (gate ? gate() : wait(PAUSE_MS)).then(function () {
      var to = block.correct_index;
      if (to == null || !wrong.isConnected) return wait(0);
      slide(function () {
        list.removeChild(wrong);
        list.insertBefore(wrong, list.children[to] || null);
      }, 600);
      centre(wrong);
      return wait(600 + PAUSE_MS);
    });
  }

  function praise(name) {
    if (!PRACTICE || !P.first('orderup', 'right')) return false;
    P.popup({ title: 'That’s the spot!', text: name + ' is in the right place. Each guess in a round is worth more than the one before: 5, 7, 9, then 12.' });
    return true;
  }

  // A practice miss: carry on (the block slides to its place), start over, or go and play today's.
  function askToCarryOn(block) {
    return new Promise(function (resolve) {
      var higher = state.value_label ? String(state.value_label).toLowerCase() : 'value';
      P.popup({ title: 'Wrong spot', text: block.name + ' is ' + block.display + ', so it goes elsewhere in the order by ' + higher + '. A miss scores nothing, and you carry on.', actions: [
        { label: 'Continue playing', primary: true, run: resolve },
        { label: 'Reset practice', run: P.reset },
        { label: 'Play daily', run: P.daily },
      ] });
    });
  }

  function nextBlockArrives() {
    var a = $('active');
    if (!a) return;
    centre(a);
    play(a, [{ transform: 'translateY(70px) scale(0.8)', opacity: 0 }, { transform: 'translateY(-8px) scale(1.04)', opacity: 1 }, { transform: 'none' }], { duration: 420, delay: 250, fill: 'backwards', easing: 'ease-out' });
  }

  function submit() {
    if (busy || !state || state.over) return;
    var index = activeIndex();
    settleLife(); // never waits on the life-back animation
    busy = true;
    $('placeBtn').disabled = true;
    message('Checking…');
    var handle = '';
    try { handle = root.EntendreAccount.localHandle() || ''; } catch (e) { handle = ''; }
    var move = { date: state.date, round: state.round, step: state.placed + 1, index: index, display_name: handle };
    if (PRACTICE) move.practice = state.practice;
    if (room) move = { room: roomRun(), round: state.round, step: move.step, index: index };
    var game = loadRun;
    call('POST', move).then(function (data) {
      if (game !== loadRun) return; // the room moved on to another game
      if (room && room.done) return; // time ran out while this was being checked
      if (room && data.room) {
        ROOM_KEYS.forEach(function (k) { room[k] = data.room[k]; });
        if (root.OrderUpRooms && root.OrderUpRooms.progress) root.OrderUpRooms.progress(data.day_score);
      }
      if (!data.stack) {
        busy = false;
        if (data.error === 'new day') { message('A new ranking is up.'); load(); return; }
        throw new Error(data.error);
      }
      var placedName = state.next && state.next.name;
      var gained = data.score - state.score;
      // Another tab or device moved on: show where the run is now.
      if (data.status === 409) { busy = false; state = data; render(); message(''); return; }
      state = data;
      remember();
      firstVisit = false;
      if (!PRACTICE && !room && data.day_over && window.KageGuest) {
        var player = window.EntendreAccount.session && window.EntendreAccount.session();
        if (player && player.isAnonymous) window.KageGuest.announce(handle);
      }
      var missed = data.correct === false ? data.slip || data.missed : null;
      if (missed) {
        var run = loadRun;
        $('placeBtn').disabled = true;
        var gate = PRACTICE ? function () { return askToCarryOn(missed); } : null;
        return showMiss(data, missed, index, gate).then(function () {
          busy = false;
          if (run !== loadRun) return;
          render();
          if (data.over) {
            message('');
            if (data.day_over || !isRounds()) showResult();
            return;
          }
          message(hasLives() ? 'That cost a life. Keep going.' : 'No points for that one. Keep going.');
          nextBlockArrives();
          announceRound(700);
        });
      }
      busy = false;
      gaining = !!data.life;
      render();
      if (data.life) lifeGained();
      if (data.correct) { celebrate(placedName, gained); praise(placedName); }
      if (data.correct && root.KDNinja) {
        var placedBlock = [].filter.call($('stack').children, function (n) { return n.getAttribute('data-name') === placedName; })[0];
        root.KDNinja.hit({ el: $('points'), from: placedBlock, before: state.day_score - gained, after: state.day_score });
      }
      if (data.over && isRounds() && !data.day_over) {
        message('Round ' + data.round_no + ' done.');
      } else if (data.over) {
        message(data.correct ? 'All ' + data.total + ' placed!' : '');
        resultTimer = setTimeout(showResult, PAUSE_MS);
      } else if (data.correct) {
        message('Correct. Next block is at the bottom.');
        nextBlockArrives();
        announceRound(data.life ? 2000 : 1300); // after the block, the score and any life have landed
      } else {
        message('');
      }
    }).catch(function () {
      if (game !== loadRun || (room && room.done)) return;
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
    if (room) { finishRoom(); return; }
    if (!state || !state.over) return;
    var rounds = isRounds();
    var right = rounds ? state.rounds.reduce(function (sum, r) { return sum + r.correct; }, 0) : state.correct_count;
    var guesses = rounds ? state.total * state.topics : state.total;
    if (PRACTICE && state.day_over) {
      P.finished('Practice over', 'You scored ' + state.day_score + ' of 100 in practice, with ' + right + ' of ' + guesses + ' right. Nothing was saved.');
      return;
    }
    var box = $('result');
    var done = state.day_over;
    // The server saved the score before it sent this, so the board is up to date.
    if (done && !room && !PRACTICE && root.KDPodium) root.KDPodium.check('orderup', state.date);
    var lives = hasLives();
    var clean = lives ? state.correct_count === state.total : state.won && !state.rounds[state.round].forgiven;
    $('result-title').textContent = rounds
      ? (state.day_score === 100 ? 'Perfect stack!' : 'Stack complete!')
      : lives
      ? (clean ? 'Perfect stack!' : state.won ? 'Stack complete!' : 'Out of lives')
      : done ? 'Today’s OrderUp' : clean ? 'Perfect stack!' : state.won ? 'Stack complete!' : 'Topic over';
    var placed = lives ? state.correct_count : done ? state.rounds.reduce(function (sum, r) { return sum + r.placed; }, 0) : state.placed;
    $('resultCountLabel').textContent = lives || rounds ? 'correct' : 'placed';
    $('resultScore').textContent = String(done ? state.day_score : state.score);
    $('resultCount').textContent = rounds ? right + '/' + guesses : placed + '/' + (done ? state.total * state.topics : state.total);
    resultRows();
    if (done && root.KDNight) {
      var run = 0, most = 0;
      (state.rounds || []).forEach(function (r) {
        (r.marks || []).forEach(function (m) { run = m ? run + 1 : 0; most = Math.max(most, run); });
      });
      root.KDNight.show({
        date: state.date, score: state.day_score, headline: guesses + ' guesses',
        previousBest: root.KDNight.bestBefore(read('orderup_scores', {}), state.date),
        rows: [['Correct in a row', most], ['Accuracy', Math.round(100 * right / (guesses || 1)) + '%'], ['Streak', root.KDPopups.streak(read('orderup_played', []), state.date)]],
      });
    }
    $('resultThird').textContent = String(done ? root.KDPopups.streak(read('orderup_played', []), state.date) : state.day_score);
    $('resultThirdLabel').textContent = done ? 'streak' : 'today';
    $('resultFunFact').hidden = !state.fact;
    var photo = state.fact_photo;
    $('resultFactFigure').hidden = !photo;
    if (photo) {
      $('resultFactPhoto').src = photo.src;
      $('resultFactCredit').textContent = 'Photo: ' + photo.credit;
      $('resultFactCredit').href = photo.page;
      (root.KD_CREDITS = root.KD_CREDITS || {})[state.title ? shownTitle(state.title) : 'Fun fact photo'] = { credit: photo.credit, source: photo.page, licenceUrl: photo.licenceUrl };
    }
    $('resultFact').textContent = state.fact ? 'Fun fact: ' + state.fact : '';
    var list = $('resultTopics');
    list.textContent = '';
    if (done) state.rounds.forEach(function (r) {
      var li = el('li', '', shownTitle(r.title) + ': ' + r.correct + '/' + state.total + ' · ' + r.score);
      li.appendChild(el('br'));
      sourceInto(li, 'Source: ', r.source_url, r.as_of);
      list.appendChild(li);
    });
    $('resultSource').textContent = '';
    if (!done) sourceInto($('resultSource'), 'Source: ', state.source_url, state.as_of);
    var next = done ? nextGame(state.date) : null;
    $('nextGameBtn').hidden = !next;
    if (next) {
      $('nextGameBtn').href = '../' + next.path;
    }
    $('resultNote').textContent = done ? 'New rankings arrive at midnight New York time.' : 'Topic ' + (state.round + 2) + ' of ' + state.topics + ' is next.';
    $('nextTopicBtn').hidden = done;
    $('shareBtn').hidden = !done;
    $('scoreCurve').hidden = true;
    if (!box.open) {
      box.showModal();
      play(box, [{ transform: 'scale(0.7)', opacity: 0 }, { transform: 'scale(1.04)', opacity: 1 }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' });
      if (rounds ? state.day_score >= 70 : state.won) [0, 350, 700].forEach(function (t) { setTimeout(function () { confetti(root.innerWidth / 2, root.innerHeight / 3, 45); }, t); });
    }
    if (done && root.ScoreCurve) root.ScoreCurve.show({ game: 'orderup', date: state.date, a: 'orderup', b: 'daily', score: state.day_score, post: false });
  }

  // One row of four squares for each round, with the points it made.
  function resultRows() {
    var box = $('resultRows');
    box.hidden = !isRounds();
    box.innerHTML = '';
    if (!isRounds()) return;
    state.rounds.forEach(function (r, i) {
      var row = el('p', 'ou-row');
      row.appendChild(el('span', 'ou-row-name', 'Round ' + (i + 1)));
      r.marks.forEach(function (mark) { row.appendChild(el('i', mark ? 'right' : 'wrong', mark ? '✓' : '✕')); });
      row.appendChild(el('b', '', '+' + r.score));
      row.setAttribute('aria-label', 'Round ' + (i + 1) + ': ' + r.correct + ' of 4 right, ' + r.score + ' points');
      box.appendChild(row);
    });
  }

  function roomRun() {
    var out = {};
    ROOM_KEYS.forEach(function (k) { out[k] = room[k]; });
    return out;
  }

  function finishRoom() {
    if (!room || room.done) return;
    room.done = true;
    document.body.classList.remove('kd-round');
    clearInterval(roomTimer);
    clearTimeout(resultTimer);
    clearRoundPopup();
    busy = true;
    $('dock').hidden = true;
    var total = state && (isRounds() ? state.day_score : state.score);
    if (root.OrderUpRooms) root.OrderUpRooms.finished(total || 0, {});
  }

  function startRoom(puzzle, deadline) {
    var game = ++loadRun;
    clearInterval(roomTimer);
    clearTimeout(resultTimer);
    clearRoundPopup();
    settleLife();
    drawnStreak = 0;
    room = { topic: puzzle.topic, seed: puzzle.seed, rounds: [], deadline: deadline || Date.now() + ROOM_MS, done: false };
    state = null;
    busy = true;
    firstVisit = false;
    $('startGate').hidden = true;
    $('board').hidden = true;
    $('dock').hidden = true;
    $('title').textContent = 'Loading the room’s ranking…';
    message('');
    roomTimer = setInterval(function () { if (Date.now() >= room.deadline) finishRoom(); }, 500);
    call('POST', { room: roomRun() }).then(function (data) {
      if (game !== loadRun || room.done) return;
      if (!data.stack) throw new Error(data.error);
      state = data;
      busy = false;
      render();
      root.scrollTo(0, 0);
      announceRound();
    }).catch(function () {
      if (game === loadRun) message('Couldn’t load the room’s ranking.');
    });
  }

  function shareText() {
    var day = new Date(state.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    var link = 'Can you beat me? ' + root.location.origin + '/orderup/';
    if (isRounds()) {
      var rows = state.rounds.map(function (r) { return r.marks.map(function (m) { return m ? '🟩' : '🟥'; }).join(''); });
      return ['OrderUp · ' + day + ' · ' + state.day_score + '/100'].concat(rows, link).join('\n');
    }
    if (hasLives()) {
      var got = Math.floor(state.correct_count / 4);
      return ['OrderUp · ' + day + ' · ' + state.day_score + '/100',
        new Array(got + 1).join('🟩') + new Array(5 - got + 1).join('⬜') + ' ' + state.correct_count + '/' + state.total + ' correct', link].join('\n');
    }
    // Five squares a topic: one green for every 4 blocks placed.
    var lines = state.rounds.map(function (r) {
      var green = Math.floor(r.placed / 4);
      return new Array(green + 1).join('🟩') + new Array(Math.floor(state.total / 4) - green + 1).join('⬜') + ' ' + r.placed + '/' + state.total;
    });
    var best = state.topics * state.total * (state.total + 1) / 2;
    return ['OrderUp · ' + day + ' · ' + state.day_score + '/' + best].concat(lines, link).join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        root.KDNight.label($('shareBtn'), 'Copied');
        setTimeout(function () { root.KDNight.label($('shareBtn'), 'Share'); }, 1200);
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
  $('resultClose').onclick = function () { $('result').close(); };
  $('startBtn').onclick = function () {
    $('startGate').hidden = true;
    if (state && state.day_over) showResult(); else { document.body.classList.add('kd-round'); announceRound(); keepInView(); }
  };

  // Each account has its own run, so reload when the player signs in or out.
  if (root.SiteChrome) {
    root.SiteChrome.init({
      onAuthChange: function () {
        var user = root.EntendreAccount.current && root.EntendreAccount.current();
        if (user && uid && user.uid !== uid) { uid = user.uid; load(); }
      }
    });
  }
  if (root.PrivateRooms && !PRACTICE) {
    root.PrivateRooms.mount({
      gameId: 'orderup',
      apiName: 'OrderUpRooms',
      nickKey: 'orderup_nick',
      roundMs: ROOM_MS,
      playAgain: true,
      getPuzzle: function () {
        return call('GET', null, 0, '?room=new').then(function (data) {
          if (!data.topic) throw new Error('No room ranking is ready yet.');
          return { topic: data.topic, seed: data.seed };
        });
      },
      startRound: function (code, puzzle, deadline) { startRoom(puzzle, deadline); },
      hideOverlays: function () {
        clearTimeout(resultTimer);
        if ($('result').open) $('result').close();
      },
      onCloseToStart: function (playedRound) {
        if (playedRound) { root.location.reload(); return; }
        $('startGate').hidden = false;
      }
    });
  }
  if (PRACTICE) {
    document.body.classList.add('kd-practice');
    firstVisit = false;
    P.bar(function () {
      if (!state || state.day_over || !state.placed) P.daily();
      else P.finished('Practice over', 'You scored ' + state.day_score + ' of 100 in practice. Nothing was saved.');
    });
    $('startGate').hidden = true;
  }
  load();
})(window);
