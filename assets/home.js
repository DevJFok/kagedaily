/* The homepage (task 002): game tabs, a swiped slideshow, game rows, your week, personal bests,
 * today's score and rank in the bottom bar, and the notification and friends sheets. */
(function (root) {
  'use strict';
  var TABS = [
    { id: 'trending', name: 'Trending', games: ['madehere', 'word-chain'] },
    { id: 'word', name: 'Word', games: ['staircase', 'word-chain'] },
    { id: 'trivia', name: 'Trivia', games: ['madehere', 'orderup'] },
    { id: 'all', name: 'All', games: ['staircase', 'word-chain', 'madehere', 'orderup'] }
  ];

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
  // Which way the rank moved. A smaller number is better; an unchanged rank keeps the last arrow.
  function rankMove(before, rank) {
    if (!before || !before.rank || !rank) return '';
    if (rank < before.rank) return 'up';
    if (rank > before.rank) return 'down';
    return before.move || '';
  }

  var api = { TABS: TABS, toMidnight: toMidnight, clock: clock, rankMove: rankMove };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  var doc = root.document;
  var TZ = 'America/New_York';
  var GAMES = root.KD_GAMES.filter(function (g) { return g.status === 'live'; }).map(function (g) {
    return { id: g.id, name: g.name, blurb: g.blurb, logo: g.logo, played: g.played_key, scores: g.scores_key, colour: g.colour, par: g.par, bestsFrom: g.bests_from || '' };
  });
  var tab = 'trending';
  var account = {}; // signed-in player's saved history, per game id: { 'YYYY-MM-DD': score }
  var accountLoaded = Promise.resolve();
  var loadRun = 0;
  var picked = null; // day tapped in the chart; null means today
  var railKey = '';
  var standing = null; // { date, rank, overall } from the server
  var standingAt = 0;
  var recapReady = false;

  function $(id) { return doc.getElementById(id); }
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function img(src) { var n = el('img'); n.src = src; n.alt = ''; return n; }
  function byId(id) { return GAMES.filter(function (g) { return g.id === id; })[0]; }
  function tabGames() {
    var t = TABS.filter(function (x) { return x.id === tab; })[0];
    return t.games.map(byId).filter(Boolean);
  }

  function nyDate(d) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
  function shift(day, n) {
    var d = new Date(day + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function weekday(day, style) { return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: style, timeZone: 'UTC' }); }
  function read(key, fallback) { try { return JSON.parse(root.localStorage.getItem(key)) || fallback; } catch (e) { return fallback; } }
  function write(key, value) { try { root.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ } }

  function scoreOn(g, day) {
    // The account's saved score wins over this browser's copy.
    var v = (account[g.id] || {})[day];
    if (typeof v !== 'number') v = read(g.scores, {})[day];
    if (typeof v !== 'number') return null;
    // An account's scores from before every game was out of 100.
    // On the changeover day this browser's copy (already converted) shows which scale the account's score is on.
    var local = read(g.scores, {})[day];
    if ((account[g.id] || {})[day] === v && (day < root.KDScale.SINCE
      || (day === root.KDScale.SINCE && local === root.KDScale.convert(g.id, v)))) v = root.KDScale.convert(g.id, v);
    return Math.round(v);
  }
  function playedList(g) { return read(g.played, []).concat(Object.keys(account[g.id] || {})); }
  function doneOn(g, day) { return playedList(g).indexOf(day) >= 0; }
  // Every game counts 0-100, so no game swamps the others.
  function points(g, v) { return v == null || !g.par ? v : Math.max(0, Math.min(100, Math.round(100 * v / g.par))); }
  function dayScore(day) {
    var sum = null;
    GAMES.forEach(function (g) { var v = points(g, scoreOn(g, day)); if (v != null) sum = (sum || 0) + v; });
    return sum;
  }
  function daysPlayed(g) { return [].concat.apply([], (g ? [g] : GAMES).map(playedList)); }
  function scoreHistory(g) {
    var out = {};
    daysPlayed(g).forEach(function (d) { var v = g ? points(g, scoreOn(g, d)) : dayScore(d); if (v != null && !(g && d < g.bestsFrom)) out[d] = v; });
    return out;
  }
  function fmt(v) { return v == null ? '—' : String(v); }

  /* ---- Tabs, slideshow, game rows ---- */

  function drawTabs() {
    var box = $('gtabs');
    if (!box.children.length) {
      TABS.forEach(function (t) {
        var b = el('button', '', t.name);
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('data-tab', t.id);
        b.onclick = function () { tab = t.id; picked = null; render(); box.scrollLeft = t.id === 'all' ? box.scrollWidth : 0; };
        box.appendChild(b);
      });
    }
    Array.prototype.forEach.call(box.children, function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === tab)); });
  }

  function doneText(g, today) { var v = scoreOn(g, today); return '✓ ' + (v == null ? 'Done' : points(g, v)); }

  function drawRail(games, today) {
    var rail = $('rail'), dots = $('dots');
    var key = tab + today + games.map(function (g) { return doneOn(g, today) ? doneText(g, today) : ''; }).join();
    if (key === railKey) return;
    var keep = railKey.indexOf(tab + today) === 0 ? rail.scrollLeft : 0;
    railKey = key;
    rail.textContent = '';
    dots.textContent = '';
    games.forEach(function (g, i) {
      var a = el('a', 'card');
      a.href = g.id + '/';
      a.setAttribute('data-game', g.id);
      var shot = img('assets/home/' + g.id + '.webp');
      a.appendChild(shot);
      var copy = el('div', 'copy'), words = el('div', 'words');
      words.appendChild(el('h2', '', g.name));
      words.appendChild(el('p', '', g.blurb));
      copy.appendChild(words);
      copy.appendChild(el('span', 'btn', doneOn(g, today) ? doneText(g, today) : 'Play'));
      a.appendChild(copy);
      rail.appendChild(a);
      dots.appendChild(el('i', i ? '' : 'on'));
    });
    // Trending ends on a slide for the next game: to look at only, so it is not a link.
    if (tab === 'trending') {
      var next = el('div', 'card coming');
      var art = el('div', 'coming-art');
      art.setAttribute('aria-hidden', 'true');
      next.appendChild(art);
      var text = el('div', 'copy'), about = el('div', 'words');
      about.appendChild(el('h2', '', 'Coming soon'));
      about.appendChild(el('p', '', 'A new game is on the way.'));
      text.appendChild(about);
      next.appendChild(text);
      rail.appendChild(next);
      dots.appendChild(el('i', ''));
    }
    rail.scrollLeft = keep;
    syncDots();
  }
  function cardStep() {
    var c = $('rail').querySelector('.card');
    return c ? c.offsetWidth + (parseFloat(root.getComputedStyle($('rail')).columnGap) || 16) : 0;
  }
  function syncDots() {
    var step = cardStep(), i = step ? Math.round($('rail').scrollLeft / step) : 0;
    Array.prototype.forEach.call($('dots').children, function (d, n) { d.classList.toggle('on', n === i); });
  }

  // On a computer the grid shows every game, so the page isn't half empty; on a phone, the tab's games.
  function wide() { return root.matchMedia('(min-width: 900px)').matches; }
  function drawBars(today) {
    var box = $('bars');
    box.textContent = '';
    (wide() ? TABS[3].games.map(byId).filter(Boolean) : tabGames()).forEach(function (g) {
      var a = el('a', 'game-bar');
      a.href = g.id + '/';
      a.setAttribute('data-game', g.id);
      a.appendChild(img(g.logo));
      var words = el('span', 'words');
      words.appendChild(el('strong', '', g.name));
      words.appendChild(el('span', '', g.blurb));
      a.appendChild(words);
      a.appendChild(doneOn(g, today) ? el('span', 'done', doneText(g, today)) : el('span', 'btn', 'Play'));
      box.appendChild(a);
    });
    $('soon').hidden = tab !== 'trending';
    var left = $('all-done');
    left.hidden = !GAMES.every(function (g) { return doneOn(g, today); });
    if (!left.hidden) left.textContent = 'All done for today. New puzzles in ' + clock(toMidnight(new Date()));
  }

  /* ---- Your week ---- */

  var FLAKE = '<svg viewBox="-10 -10 20 20" width="18" height="18" aria-hidden="true"><path d="M0-8V8M-7-4L7 4M-7 4L7-4M-2.5-7L0-4.5L2.5-7M-2.5 7L0 4.5L2.5 7" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>';

  function chart(days, sel) {
    var values = days.map(dayScore);
    var max = Math.max.apply(null, values.map(function (v) { return v || 0; }).concat(1));
    var today = days[days.length - 1];
    var first = daysPlayed().sort()[0];
    var best = -1; // the latest of the highest days
    values.forEach(function (v, i) { if (v && (best < 0 || v >= values[best])) best = i; });
    var wrap = el('div', 'chart');
    days.forEach(function (d, i) {
      var col = el('button', 'col' + (d === sel ? ' sel' : ''));
      col.type = 'button';
      col.setAttribute('aria-pressed', String(d === sel));
      col.setAttribute('aria-label', d + (values[i] == null ? ', no score' : ', score ' + values[i]));
      col.appendChild(el('span', 'val', values[i] == null ? '' : String(values[i])));
      var bar = el('span', 'bar');
      var done = GAMES.some(function (g) { return doneOn(g, d); });
      bar.style.height = (values[i] ? Math.max(5, Math.round(values[i] / max * 110)) : 5) + 'px';
      if (done) {
        bar.className = 'bar bar-on' + (i === best ? ' bar-best' : '');
        bar.style.height = Math.max(12, parseInt(bar.style.height, 10)) + 'px';
        if (i === best) {
          var star = el('span', 'val-star', '\u2605');
          star.setAttribute('aria-hidden', 'true');
          col.firstChild.insertBefore(star, col.firstChild.firstChild);
        }
      } else if (d < today && first && d > first) {
        // A day missed since the first one played. Days before anyone started stay blank.
        bar.className = 'bar bar-ice';
        bar.style.height = '64px';
        bar.innerHTML = FLAKE;
        col.setAttribute('aria-label', d + ', missed');
      }
      col.appendChild(bar);
      col.appendChild(el('span', 'lab', weekday(d, 'narrow')));
      col.onclick = function () { picked = d; render(); };
      wrap.appendChild(col);
    });
    return wrap;
  }

  // The scores of a past day that was tapped.
  function dayList(day) {
    var list = el('div', 'daylist');
    var played = GAMES.filter(function (g) { return doneOn(g, day); }).length;
    list.appendChild(el('p', 'daylist-title', weekday(day, 'long') + ' · ' + played + ' of ' + GAMES.length + ' played'));
    GAMES.forEach(function (g) {
      var row = el('div', 'dayrow'), sq = el('span', 'sq');
      sq.style.background = g.colour;
      row.appendChild(sq);
      row.appendChild(el('span', 'nm', g.name));
      var v = scoreOn(g, day);
      row.appendChild(el('b', '', v == null ? (doneOn(g, day) ? 'Done' : '—') : points(g, v) + ' / 100'));
      list.appendChild(row);
    });
    return list;
  }

  /* ---- Streak and bests ---- */

  function daysInARow(today) {
    var lists = GAMES.map(playedList);
    function any(day) { return lists.some(function (l) { return l.indexOf(day) >= 0; }); }
    var n = 0;
    for (var j = any(today) ? 0 : 1; any(shift(today, -j)); j++) n++;
    return { days: n, today: any(today) };
  }

  function streakPill(today) {
    var pill = $('streak-pill'), tab = $('tab-streak'), val = tab.querySelector('.streak-val');
    var run = daysInARow(today);
    pill.hidden = !run.days || !root.KDRewards;
    if (pill.hidden) {
      val.textContent = '—';
      tab.setAttribute('aria-label', 'No streak yet');
      tab.onclick = null;
      return;
    }
    pill.innerHTML = root.KDRewards.flame(run.days, 22);
    val.innerHTML = root.KDRewards.flame(run.days, 24);
    pill.setAttribute('aria-label', run.days + '-day streak');
    tab.setAttribute('aria-label', run.days + '-day streak');
    pill.onclick = tab.onclick = function () {
      var big = $('streak-big');
      big.innerHTML = root.KDRewards.flame(run.days, 110);
      big.appendChild(el('b', '', run.days + (run.days === 1 ? ' day' : ' days') + ' in a row'));
      $('streak-note').textContent = run.today ? 'Play any game tomorrow to keep it going.' : 'Play any game today to keep it going.';
      $('streak-kinds').innerHTML = [[3, '1+ days'], [7, '7+ days'], [30, '30+ days']].map(function (k) {
        return '<div>' + root.KDRewards.flame(k[0], 48) + root.KDRewards.colours(k[0]).name + '<br>' + k[1] + '</div>';
      }).join('');
      $('streak-screen').showModal();
    };
  }

  // Each of the tab's games: best score out of 100 and the first day it was reached.
  function bests(games, today) {
    var grid = $('bests-grid');
    grid.textContent = '';
    games.forEach(function (g) {
      var best = null, on = null;
      playedList(g).filter(function (d) { return d >= g.bestsFrom; }).sort().forEach(function (d) {
        var v = points(g, scoreOn(g, d));
        if (v != null && (best == null || v > best)) { best = v; on = d; }
      });
      var fresh = best != null && on === today && playedList(g).some(function (d) { return d < today; });
      var card = el('div', 'best' + (fresh ? ' best-new' : ''));
      card.setAttribute('data-game', g.id);
      card.appendChild(el('span', '', g.name));
      card.appendChild(el('b', '', fmt(best)));
      card.appendChild(el('small', '', best == null ? 'Not played yet' : fresh ? 'New best today' : on === today ? 'Today'
        : new Date(on + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })));
      grid.appendChild(card);
    });
  }

  /* ---- Today's score and rank ---- */

  function drawStanding(today) {
    var mine = standing && standing.date === today ? standing : null;
    var score = mine && mine.rank ? mine.overall : dayScore(today);
    var rank = mine && mine.rank ? mine.rank : null;
    var move = '';
    if (rank) {
      var before = read('kd_rank', null);
      move = rankMove(before && before.date === today ? before : null, rank);
      write('kd_rank', { date: today, rank: rank, move: move });
    }
    Array.prototype.forEach.call(doc.querySelectorAll('[data-today-score]'), function (n) { n.textContent = fmt(score); });
    Array.prototype.forEach.call(doc.querySelectorAll('[data-today-rank]'), function (n) {
      n.textContent = rank ? '#' + rank : '—';
      if (move) {
        var arrow = el('i', move, move === 'up' ? '▲' : '▼');
        arrow.setAttribute('aria-label', move === 'up' ? 'moved up' : 'moved down');
        n.appendChild(arrow);
      }
    });
  }

  function loadStanding(force) {
    var acct = root.EntendreAccount;
    if (!acct || !acct.ready || (!force && Date.now() - standingAt < 15000)) return;
    standingAt = Date.now();
    var today = nyDate(new Date()), run = loadRun;
    acct.ready().then(function () {
      var u = acct.session();
      if (!u) return null;
      return u.getIdToken().then(function (token) {
        return root.fetch('/api/leaderboard?date=' + today + '&view=overall&limit=1', { headers: { Authorization: 'Bearer ' + token } })
          .then(function (r) { return r.ok ? r.json() : null; });
      });
    }).then(function (body) {
      if (!body || run !== loadRun) return;
      standing = { date: today, rank: body.me ? body.me.rank : null, overall: body.me ? body.me.overall : null };
      drawStanding(today);
    }).catch(function () { /* the bar keeps this browser's own score */ });
  }

  /* ---- Sheets: notifications and friends ---- */

  var sheets = ['inbox', 'friends'];
  function openSheet(id) {
    sheets.forEach(function (s) { $(s).hidden = s !== id; });
    var menu = $('site-menu');
    if (menu) menu.hidden = true;
    $('tab-social').classList.toggle('on', id === 'friends');
    $('tab-play').classList.toggle('on', id !== 'friends');
    doc.body.style.overflow = id ? 'hidden' : '';
    if (id === 'inbox') drawInbox();
    if (id === 'friends' && root.KageFriends) root.KageFriends.show($('friends-body'));
  }

  function drawDot() {
    var waiting = root.KageFriends ? root.KageFriends.requests().length : 0;
    $('bell-dot').hidden = !(waiting || recapReady);
  }

  function drawInbox() {
    var box = $('inbox-body');
    box.textContent = '';
    if (root.KageFriends) root.KageFriends.inbox(box, function () { drawInbox(); drawDot(); });
    if (recapReady) {
      var b = el('button', 'note');
      b.type = 'button';
      b.id = 'note-recap';
      b.innerHTML = '<span class="mark">\u{1F3C6}</span><span class="words"><strong>Your rank and score are in</strong><span>See how you stacked up yesterday</span></span><span class="unread"></span>';
      b.onclick = function () { openSheet(''); root.KageYesterday.open(); };
      box.appendChild(b);
    }
    if (!box.children.length) box.appendChild(el('p', 'empty', 'Nothing new. Friend requests and yesterday’s results show up here.'));
  }

  /* ---- Drawing the page ---- */

  function render() {
    var today = nyDate(new Date());
    var days = [];
    for (var i = 6; i >= 0; i--) days.push(shift(today, -i));
    var games = tabGames();

    drawTabs();
    drawRail(games, today);
    drawBars(today);
    var scores = $('scores');
    scores.textContent = '';
    var sel = days.indexOf(picked) >= 0 ? picked : today;
    scores.appendChild(chart(days, sel));
    if (sel !== today) scores.appendChild(dayList(sel));
    streakPill(today);
    bests(games, today);
    drawStanding(today);
    $('recap-link').href = 'recaps/?tab=' + tab;
    $('guide-link').href = 'guides/#' + games[0].id;

    root.KageYesterday.update({
      today: today,
      games: GAMES,
      days: function (id) { return daysPlayed(byId(id)); },
      history: function (id) { return scoreHistory(byId(id)); },
      ready: function () { return accountLoaded; },
      notice: function (on) {
        recapReady = on;
        drawDot();
        if (!$('inbox').hidden) drawInbox();
      }
    });
  }

  function loadAccount() {
    var run = ++loadRun;
    account = {};
    standing = null;
    root.KageYesterday.forget();
    var acct = root.EntendreAccount;
    var user = acct && acct.current();
    $('guest').hidden = !!user;
    $('top-account').textContent = user ? 'You ▾' : 'Sign in';
    render();
    loadStanding(true);
    if (root.KageFriends) root.KageFriends.load().then(drawDot);
    if (!user) return;
    accountLoaded = Promise.all(GAMES.map(function (g) {
      return acct.loadScores(g.id).then(function (scores) {
        if (run !== loadRun || !scores) return;
        account[g.id] = scores;
        render();
      });
    }));
  }

  function start() {
    $('rail').addEventListener('scroll', syncDots, { passive: true });
    $('bell').onclick = function () { openSheet('inbox'); };
    $('tab-social').onclick = function () { openSheet('friends'); };
    $('top-social').onclick = function () { openSheet('friends'); };
    $('tab-play').onclick = function () { openSheet(''); root.scrollTo(0, 0); };
    Array.prototype.forEach.call(doc.querySelectorAll('[data-close]'), function (b) { b.onclick = function () { openSheet(''); }; });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') openSheet(''); });
    $('guest-signin').onclick = function () { $('auth-btn').click(); };
    // The menu is also where the account lives on a computer.
    $('top-account').onclick = function (e) {
      e.stopPropagation();
      if (!root.EntendreAccount || !root.EntendreAccount.current()) $('auth-btn').click();
      else $('site-menu-btn').click();
    };
    $('menu-close').onclick = function () { $('site-menu').hidden = true; $('site-menu-btn').setAttribute('aria-expanded', 'false'); };

    if (root.SiteChrome) root.SiteChrome.init({ onAuthChange: loadAccount });
    render();
    // Other pages send people here to open notifications, friends or the streak screen.
    var wanted = /[?&]open=(inbox|friends|streak)\b/.exec(root.location.search);
    if (wanted) {
      if (wanted[1] === 'streak') $('tab-streak').click(); else openSheet(wanted[1]);
      root.history.replaceState(null, '', root.location.pathname);
    }
    loadStanding(true);
    // Coming back from a game (back button or another tab) must show the new score and rank.
    function again() { render(); loadStanding(); }
    root.addEventListener('pageshow', again);
    root.addEventListener('focus', again);
    root.matchMedia('(min-width: 900px)').addEventListener('change', function () { railKey = ''; render(); });
    // Other players move you down while the page is open.
    root.setInterval(function () { if (!doc.hidden) loadStanding(); }, 60000);
  }

  start();
})(typeof window !== 'undefined' ? window : globalThis);
