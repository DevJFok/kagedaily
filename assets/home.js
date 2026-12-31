/* The top of the home page: a slideshow of the games still to play today (plus a leaderboard slide once one is done),
 * a bar for each finished game, and a waiting character when nothing is left. */
(function (root) {
  'use strict';
  var TURN_MS = 5000;

  // Slides for the day: unfinished games, then the leaderboard once something has been played.
  function slides(games, isDone) {
    var open = games.filter(function (g) { return !isDone(g); });
    if (open.length && open.length < games.length) return open.concat({ id: 'board' });
    return open;
  }

  // Seconds until midnight in New York.
  function toMidnight(now) {
    var t = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .format(now).split(':').map(Number);
    return 86400 - (t[0] * 3600 + t[1] * 60 + t[2]);
  }
  function clock(secs) {
    function two(n) { return (n < 10 ? '0' : '') + n; }
    return two(Math.floor(secs / 3600)) + ':' + two(Math.floor(secs / 60) % 60) + ':' + two(secs % 60);
  }

  // Shown as rows under the slideshow, played or not.
  var TRENDING = ['madehere', 'word-chain'];

  var api = { TRENDING: TRENDING, slides: slides, toMidnight: toMidnight, clock: clock };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  var doc = root.document;
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function img(cls, src) {
    var n = el('img', cls);
    n.src = src;
    n.alt = '';
    return n;
  }

  var WAITER = '<svg viewBox="0 0 320 190" role="img" aria-label="A round green character on a bench, tapping a foot and checking a watch">'
    + '<rect x="56" y="140" width="190" height="10" rx="5" fill="#8a6a45"/><rect x="72" y="150" width="9" height="26" fill="#6b5033"/><rect x="222" y="150" width="9" height="26" fill="#6b5033"/>'
    + '<path d="M118 140C112 70 138 50 160 50C188 50 208 74 202 140Z" fill="#7dbe96"/>'
    + '<g class="look"><g class="blink"><circle cx="146" cy="88" r="6" fill="#10202c"/><circle cx="176" cy="88" r="6" fill="#10202c"/></g><path d="M150 108h22" stroke="#10202c" stroke-width="4" stroke-linecap="round"/></g>'
    + '<path d="M126 112q-24 6-10 24" stroke="#5fa37a" stroke-width="10" fill="none" stroke-linecap="round"/>'
    + '<circle cx="112" cy="128" r="9" fill="#f4efe6" stroke="#10202c" stroke-width="3"/><path d="M112 128v-5M112 128h4" stroke="#10202c" stroke-width="2"/>'
    + '<path d="M144 142v34h-14" stroke="#5fa37a" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<g class="foot-tap"><path d="M176 150L182 174L204 176" stroke="#5fa37a" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';

  var SHOTS = { staircase: 1, 'word-chain': 1, madehere: 1, orderup: 1 };

  function gameSlide(g) {
    var card = el('div', 'slide theme-' + g.id);
    var shot = el('div', 'slide-shot');
    shot.appendChild(SHOTS[g.id] ? img('', 'assets/home/' + g.id + '.webp') : img('slide-big', g.logo));
    card.appendChild(shot);
    var foot = el('div', 'slide-foot theme-' + g.id);
    var head = el('div', 'slide-head');
    head.appendChild(img('slide-logo', g.logo));
    var words = el('div');
    words.appendChild(el('h3', '', g.name));
    words.appendChild(el('p', '', g.blurb));
    head.appendChild(words);
    foot.appendChild(head);
    var play = el('a', 'pill', 'Play');
    play.href = g.id + '/';
    play.setAttribute('aria-label', 'Play ' + g.name);
    foot.appendChild(play);
    card.appendChild(foot);
    return card;
  }

  // The names are made up and the same every day; scores and the player's place stay hidden.
  function boardSlide() {
    var card = el('div', 'slide slide-board');
    card.appendChild(el('h3', '', 'Where did you land?'));
    [['1', '\u{1F451} InkPilot'], ['2', 'MossHopper'], ['?', 'You']].forEach(function (r) {
      var row = el('div', 'peek' + (r[1] === 'You' ? ' peek-you' : ''));
      var rank = el('span', 'peek-rank');
      rank.appendChild(el('span', r[0] === '?' ? 'blurred' : '', r[0]));
      row.appendChild(rank);
      row.appendChild(el('span', 'peek-name', r[1]));
      var score = el('span', 'peek-score');
      score.setAttribute('aria-label', 'score hidden');
      row.appendChild(score);
      card.appendChild(row);
    });
    var go = el('a', 'pill', 'Check the leaderboard');
    go.href = 'leaderboard.html';
    card.appendChild(go);
    return card;
  }

  var at = 0, timer = null, countdown = null, key = '';

  /* opts: { games, isDone(g), score(g) as text, today } */
  function render(opts) {
    var hero = doc.getElementById('hero');
    var bars = doc.getElementById('played');
    var items = slides(opts.games, opts.isDone);
    var done = opts.games.filter(opts.isDone);

    function bar(g, trending) {
      var played = opts.isDone(g);
      var row = el('a', 'bar-done theme-' + g.id);
      row.href = g.id + '/';
      row.appendChild(img('', g.logo));
      var words = el('span', 'bar-words');
      words.appendChild(el('strong', '', g.name));
      words.appendChild(el('span', '', g.blurb));
      row.appendChild(words);
      row.appendChild(el('span', played ? 'bar-score' : 'bar-score bar-play', played ? '✓ ' + opts.score(g) : 'Play'));
      return row;
    }

    bars.textContent = '';
    var cleared = done.filter(function (g) { return TRENDING.indexOf(g.id) < 0; });
    if (cleared.length) bars.appendChild(el('h2', 'label trending-title', 'Done today'));
    cleared.forEach(function (g) { bars.appendChild(bar(g, false)); });
    var hot = TRENDING.map(function (id) { return opts.games.filter(function (g) { return g.id === id; })[0]; }).filter(Boolean);
    if (hot.length) {
      bars.appendChild(el('h2', 'label trending-title', 'Trending today \u{1F525}'));
      hot.forEach(function (g) { bars.appendChild(bar(g, true)); });
    }

    // Redraw the top only when what it shows has changed, so coming back to the tab doesn't jump.
    var next = opts.today + ':' + items.map(function (i) { return i.id; }).join();
    if (next === key) return;
    key = next;
    at = 0;
    clearInterval(timer);
    clearInterval(countdown);
    hero.textContent = '';

    if (!items.length) {
      var wait = el('div', 'waiter');
      var art = el('div', 'waiter-art');
      art.innerHTML = WAITER;
      wait.appendChild(art);
      wait.appendChild(el('h2', '', 'You cleared all of today’s games. Fresh puzzles in'));
      var left = el('p', 'countdown', clock(toMidnight(new Date())));
      wait.appendChild(left);
      var go = el('a', 'pill', 'Check the leaderboard');
      go.href = 'leaderboard.html';
      wait.appendChild(go);
      hero.appendChild(wait);
      var before = toMidnight(new Date());
      countdown = setInterval(function () {
        var secs = toMidnight(new Date());
        left.textContent = clock(secs);
        if (secs > before) opts.newDay();
        before = secs;
      }, 1000);
      return;
    }

    var stage = el('div', 'slides');
    var cards = items.map(function (g) { return g.id === 'board' ? boardSlide() : gameSlide(g); });
    cards.forEach(function (c) { stage.appendChild(c); });
    if (items.length > 1) {
      [['prev', '\u2039', -1, 'Previous game'], ['next', '\u203A', 1, 'Next game']].forEach(function (a) {
        var b = el('button', 'slide-arrow ' + a[0], a[1]);
        b.type = 'button';
        b.setAttribute('aria-label', a[3]);
        // A tap on an arrow is not a swipe, and should not leave the slideshow paused by focus.
        b.addEventListener('click', function () { show(at + a[2]); start(); b.blur(); });
        stage.appendChild(b);
      });
    }
    hero.appendChild(stage);

    var dots = el('div', 'dots');
    var buttons = items.map(function (g, i) {
      var b = el('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Show ' + (g.name || 'leaderboard'));
      b.appendChild(el('span'));
      b.onclick = function () { show(i); start(); };
      dots.appendChild(b);
      return b;
    });
    if (items.length > 1) hero.appendChild(dots);

    function show(i) {
      at = (i + items.length) % items.length;
      cards.forEach(function (c, n) { c.hidden = n !== at; });
      buttons.forEach(function (b, n) { b.setAttribute('aria-current', String(n === at)); });
    }
    var still = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function start() {
      clearInterval(timer);
      if (still || items.length < 2) return;
      // Don't turn under someone's finger or keyboard focus.
      timer = setInterval(function () {
        if (!doc.hidden && !held && !stage.contains(doc.activeElement)) show(at + 1);
      }, TURN_MS);
    }
    var held = false, x = null, y = null;
    stage.addEventListener('touchstart', function (e) { held = true; x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true });
    stage.addEventListener('touchcancel', function () { held = false; x = null; }, { passive: true });
    stage.addEventListener('touchend', function (e) {
      held = false;
      if (x === null) return;
      var dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
      x = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) { show(at + (dx < 0 ? 1 : -1)); start(); }
    }, { passive: true });
    show(0);
    start();
  }

  root.KageHome = { render: render };
})(typeof window !== 'undefined' ? window : globalThis);
