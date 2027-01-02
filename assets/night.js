/* The Night Dojo look for the games and reading pages: one nav bar, the sign-in banner, the finish ticket
 * and the preview behind a start popup. The homepage has its own markup and only shares the colors. */
(function (root) {
  'use strict';
  var doc = root.document;
  var body = doc.body;
  var LINKS = [["/", "<svg viewBox=\"0 0 32 32\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.3\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M5 15 16 5l11 10M8 13v14h16V13\"/></svg>", "Home"], ["/staircase/", "<svg viewBox=\"0 0 32 32\" fill=\"currentColor\" aria-hidden=\"true\"><path d=\"M3 27h8v-5h6v-5h6V12h6V7h-4v5h-6v5h-6v5H3z\"/></svg>", "Staircase"], ["/word-chain/", "<svg viewBox=\"0 0 32 32\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.3\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"9\" cy=\"16\" r=\"5\"/><circle cx=\"16\" cy=\"16\" r=\"5\"/><circle cx=\"23\" cy=\"16\" r=\"5\"/></svg>", "Word Chain"], ["/madehere/", "<svg viewBox=\"0 0 32 32\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.3\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"16\" cy=\"16\" r=\"11\"/><path d=\"M5 16h22M16 5c-7 7-7 15 0 22 7-7 7-15 0-22\"/></svg>", "MadeHere"], ["/orderup/", "<svg viewBox=\"0 0 32 32\" fill=\"currentColor\" aria-hidden=\"true\"><rect x=\"4\" y=\"6\" width=\"24\" height=\"5\" rx=\"1.5\"/><rect x=\"7\" y=\"14\" width=\"18\" height=\"5\" rx=\"1.5\"/><rect x=\"10\" y=\"22\" width=\"12\" height=\"5\" rx=\"1.5\"/></svg>", "OrderUp"], ["/leaderboard", "<svg viewBox=\"0 0 32 32\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.3\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M7 26V16M16 26V6M25 26V20\"/></svg>", "Leaderboard"]];
  var BELL = "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M6 9a6 6 0 1 1 12 0c0 7 3 7 3 7H3s3 0 3-7M10 19a2 2 0 0 0 4 0\"/></svg>";
  var game = (root.location.pathname.split('/')[1] || '').replace(/\.html$/, '');
  var NAMES = { staircase: 'Staircase', 'word-chain': 'Word Chain', madehere: 'MadeHere', orderup: 'OrderUp' };
  var isGame = !!NAMES[game];

  function $(id) { return doc.getElementById(id); }
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function shown(n) { return !!n && !n.hidden && n.getClientRects().length > 0; }

  /* ---- nav: burger, logo and name, bell ---- */
  function nav() {
    var bar = doc.querySelector('.site-chrome');
    var menu = $('site-menu'), burger = $('site-menu-btn'), brand = bar && bar.querySelector('.site-chrome-brand');
    if (!bar || !menu || !burger || !brand) return;
    bar.classList.add('nd-nav');
    if (bar.parentNode !== body) body.insertBefore(bar, body.firstChild);
    brand.innerHTML = '<img src="/assets/icon-96.png" alt="" width="34" height="34"><span>Kage Daily</span>';
    var bell = el('a', 'nd-bell');
    bell.href = '/?open=inbox';
    bell.setAttribute('aria-label', 'Notifications');
    bell.innerHTML = BELL;
    bar.appendChild(bell);
    var howto = menu.querySelector('.site-menu-howto');
    menu.textContent = '';
    var top = el('div', 'nd-menu-top');
    var x = el('button', 'nd-x', '\u00d7');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close menu');
    x.onclick = function () { menu.hidden = true; burger.setAttribute('aria-expanded', 'false'); };
    top.appendChild(x);
    menu.appendChild(top);
    var here = root.location.pathname.replace(/\.html$/, '');
    LINKS.forEach(function (l) {
      var a = el('a');
      a.href = l[0];
      a.innerHTML = l[1];
      a.appendChild(doc.createTextNode(l[2]));
      if (l[0] === here) a.setAttribute('aria-current', 'page');
      menu.appendChild(a);
    });
    if (howto) menu.appendChild(howto);
    var account = el('div', 'nd-account');
    var status = $('auth-status'), button = $('auth-btn');
    if (status) account.appendChild(status);
    if (button) account.appendChild(button);
    var name = el('a', '', 'Change name');
    name.href = '/leaderboard';
    account.appendChild(name);
    menu.appendChild(account);
    body.appendChild(menu); // outside the bar, so it covers the screen
    var err = $('auth-error');
    if (err) menu.appendChild(err);
  }

  /* ---- sign-in banner: shown to guests whenever no round is being played ---- */
  var POPUPS = '#startGate, #startScreen, #start, #end, #result, #roomChoice, #roomForm, #lobby, #roomResults, dialog.kd-pop';
  var guest = true, banner;
  function idle() {
    if (!isGame) return true;
    return Array.prototype.some.call(doc.querySelectorAll(POPUPS), function (n) {
      return n.tagName === 'DIALOG' ? n.open : shown(n);
    });
  }
  function paint() {
    var on = guest && idle();
    // A modal popup covers the page, so the banner goes inside it.
    var modal = doc.querySelector('dialog.nd-finish[open]');
    var home = modal || body;
    if (banner.parentNode !== home) home.insertBefore(banner, home.firstChild);
    if (banner.hidden === on) banner.hidden = !on;
    body.classList.toggle('nd-guest', on);
    if (isGame) preview();
  }
  function banners() {
    banner = el('div', 'nd-guest-bar');
    banner.hidden = true;
    banner.appendChild(el('span', '', 'Sign in to save your scores.'));
    var b = el('button', '', 'Sign in \u203a');
    b.type = 'button';
    b.onclick = function (e) { e.stopPropagation(); var a = $('auth-btn'); if (a) a.click(); };
    banner.appendChild(b);
    body.insertBefore(banner, body.firstChild);
    var acct = root.EntendreAccount;
    function read() { guest = !(acct && acct.current && acct.current()); paint(); }
    if (acct && acct.onChange) { if (acct.init()) acct.onChange(read); }
    read();
    var queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      root.requestAnimationFrame(function () { queued = false; paint(); });
    }).observe(body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'open', 'style', 'class'] });
  }

  /* ---- a still picture of the board behind the start popup; it holds no theme and no letter ---- */
  var still = null;
  function preview() {
    var gate = game === 'staircase' ? $('startScreen') : game === 'word-chain' ? $('startGate') : null;
    var on = shown(gate) && !shown($('game') && $('game').querySelector('#stairs, #playArea'));
    if (!on) { if (still) { still.remove(); still = null; } return; }
    if (still) return;
    still = el('div', 'nd-still');
    still.setAttribute('aria-hidden', 'true');
    var html = '<div class="nd-still-score"><small>\u2606 Score</small><b>0</b></div>';
    var clock = '<div class="nd-still-clock"><i></i><b>1:00</b></div>';
    if (game === 'staircase') {
      var rows = '';
      for (var len = 3; len <= 12; len++) rows += '<p>' + new Array(len + 1).join('<s></s>') + '</p>';
      html += '<div class="nd-still-banner"><small>Today\u2019s theme</small><b class="nd-blur">Theme</b></div>' + clock + '<div class="nd-still-stairs">' + rows + '</div>';
    } else {
      html += clock + '<p class="nd-still-cap"><span class="nd-blur">Theme</span> words score double</p><p class="nd-still-next">First word starts with</p><div class="wc-slot"><span><i class="nd-blur">A</i></span></div>';
    }
    still.innerHTML = html;
    gate.parentNode.insertBefore(still, gate);
  }

  /* ---- finish ticket: the results card laid out as a ticket, with the buttons under it ---- */
  var ICON = {
    about: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v6M12 7.5v.1',
    share: 'M12 14.5V3.5M7.8 7.4 12 3.3l4.2 4.1M4.5 13v5a2.5 2.5 0 0 0 2.5 2.5h10a2.5 2.5 0 0 0 2.5-2.5v-5',
    next: 'M5 12h14M13 6l6 6-6 6',
    practice: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4',
    room: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c.5-3 3-4.5 6-4.5s5.5 1.5 6 4.5M16 5.5a3 3 0 0 1 0 5.5M17.5 14.8c2 .6 3.2 2 3.5 4.2',
    home: 'M4 11l8-7 8 7M6.5 9.5V20h11V9.5'
  };
  var LOGOS = { staircase: '/assets/staircase-logo.png', 'word-chain': '/assets/word-chain-logo.svg', madehere: '/assets/madehere-logo.svg', orderup: '/orderup/logo.svg' };
  var ticket = null;

  function round(button, icon, label) {
    button.classList.add('nd-round');
    button.innerHTML = '<i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICON[icon] + '"/></svg></i><span></span>';
    button.lastChild.textContent = label;
    button.setAttribute('data-label', label);
  }

  function build() {
    var end = $('end') || $('result');
    var actions = end && end.querySelector('.kd-actions');
    if (!actions) return;
    var isDialog = end.tagName === 'DIALOG';
    var card = isDialog ? el('div') : end.querySelector('.card');
    if (isDialog) { while (end.firstChild) card.appendChild(end.firstChild); end.appendChild(card); }
    card.classList.add('nd-ticket');
    end.classList.add('nd-finish');

    var head = el('div', 'nd-t-head');
    head.innerHTML = '<span></span><em>Kage Daily</em>';
    head.firstChild.textContent = NAMES[game];
    var main = el('div', 'nd-t-main');
    main.innerHTML = '<img alt="" width="52" height="52">';
    main.firstChild.src = LOGOS[game];
    var title = el('div', 'nd-t-title');
    var h2 = card.querySelector('h2');
    var headline = el('p', 'nd-t-headline');
    title.appendChild(headline);
    title.appendChild(h2);
    main.appendChild(title);
    var strip = el('div', 'nd-t-strip');
    var two = el('div', 'nd-t-two');
    two.innerHTML = '<div class="nd-t-score"><small>Score</small><b>0</b></div><div><small>Rank</small><b>\u2014</b></div>';
    var best = el('p', 'nd-t-best');
    best.hidden = true;
    var rows = el('dl', 'nd-t-rows');
    var first = card.firstChild;
    [head, main, strip, two, best].forEach(function (n) { card.insertBefore(n, first); });
    var curve = $('scoreCurve');
    (curve && curve.parentNode === card ? curve : best).insertAdjacentElement('afterend', rows);

    // The results and the details share one space, so opening one never makes the ticket taller.
    var pane = el('div', 'nd-t-body'), face = el('div', 'nd-t-face'), more = el('div', 'nd-t-more');
    best.insertAdjacentElement('afterend', pane);
    pane.appendChild(face);
    pane.appendChild(more);
    if (curve && curve.parentNode === card) face.appendChild(curve);
    face.appendChild(rows);
    var fact = card.querySelector('.ou-funfact'), details = card.querySelector('.kd-details'), flip = null;
    if (fact || details) {
      if (fact) more.appendChild(fact);
      if (details) { more.appendChild(details); details.open = true; }
      flip = el('button', 'nd-t-switch');
      flip.type = 'button';
      flip.addEventListener('click', function () {
        if (details) details.open = true;
        detail(!card.classList.contains('nd-detail'));
      });
      card.appendChild(flip);
    }

    var area = el('div', 'nd-t-area');
    card.parentNode.insertBefore(area, card);
    area.appendChild(card);
    var foot = el('div', 'nd-t-foot');
    area.insertAdjacentElement('afterend', foot);
    foot.appendChild(actions);
    var close = $('closeEnd') || $('resultClose');
    if (!close) { close = el('button'); close.type = 'button'; close.onclick = function () { end.hidden = true; }; }
    close.className = 'nd-t-close';
    close.textContent = 'Close';
    close.removeAttribute('aria-label');
    foot.appendChild(close);

    var map = [['#share, #shareBtn', 'share', 'Share'], ['#nextGame, #nextGameBtn', 'next', 'Next game'],
      ['[data-practice]', 'practice', 'Practice'], ['#privateRoomEnd', 'room', 'Room'], ['#homeEnd, a.btn:not([id])', 'home', 'Home']];
    map.forEach(function (m) {
      var b = actions.querySelector(m[0]);
      if (b) { round(b, m[1], m[2]); actions.appendChild(b); }
    });
    var peek = function () { marks(actions); };
    actions.addEventListener('scroll', peek);
    if (doc.querySelector('.kd-about')) {
      var about = el('button');
      about.type = 'button';
      round(about, 'about', 'About');
      about.addEventListener('click', openAbout);
      var home = actions.querySelector('#homeEnd, a.btn:not([id])');
      actions.insertBefore(about, home && home.parentNode === actions ? home : null);
    }
    ticket = { actions: actions, strip: strip, two: two, best: best, rows: rows, headline: headline, h2: h2, card: card, area: area, flip: flip, fact: fact };
    detail(false);
    watch(end);
  }

  function detail(on) {
    if (!ticket || !ticket.flip) return;
    ticket.card.classList.toggle('nd-detail', on);
    fit();
  }
  // The fun fact arrives after the ticket opens, so the link is named each time the ticket is measured.
  function name() {
    if (!ticket.flip) return;
    var text = ticket.card.classList.contains('nd-detail') ? 'Back to results' : ticket.fact && !ticket.fact.hidden ? 'Details and fun fact' : 'Details';
    if (ticket.flip.textContent !== text) ticket.flip.textContent = text;
  }

  /* Makes the ticket fit the screen: first the tighter layout, then scaled down. */
  function fit() {
    if (!ticket) return;
    name();
    marks(ticket.actions);
    var card = ticket.card, area = ticket.area;
    card.style.zoom = '';
    card.classList.remove('nd-tight');
    var pad = root.getComputedStyle(area);
    var room = area.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom);
    if (room <= 0) return;
    if (card.offsetHeight > room) card.classList.add('nd-tight');
    if (card.offsetHeight > room) card.style.zoom = String(Math.floor(1000 * room / card.offsetHeight) / 1000);
  }
  // The curve, rank and photo arrive after the ticket opens.
  function watch(end) {
    var waiting = false;
    function soon() {
      if (waiting) return;
      waiting = true;
      root.requestAnimationFrame(function () { waiting = false; fit(); });
    }
    new root.MutationObserver(soon).observe(end, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'open'] });
    end.addEventListener('load', soon, true);
    root.addEventListener('resize', soon);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(soon);
  }

  // Buttons that run off the side of the row are blurred a little, as the homepage's next card is.
  function marks(row) {
    var box = row.getBoundingClientRect();
    Array.prototype.forEach.call(row.children, function (b) {
      var r = b.getBoundingClientRect();
      b.classList.toggle('nd-cut', r.width > 0 && (r.right > box.right + 6 || r.left < box.left - 6));
    });
    row.classList.toggle('nd-more', row.scrollLeft + row.clientWidth < row.scrollWidth - 4);
  }

  /* About: a bottom sheet with the page's About text and a credit for each photo the player has been shown.
     Games list those in KD_CREDITS as they show them, so nothing is named before it is on screen. */
  var sheet = null;
  function openAbout() {
    var about = doc.querySelector('.kd-about');
    if (!about) return;
    if (!sheet) {
      sheet = el('dialog', 'nd-about');
      sheet.setAttribute('aria-labelledby', 'nd-about-title');
      sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.close(); });
      body.appendChild(sheet);
    }
    sheet.textContent = '';
    var title = el('h2', '', 'About this game');
    title.id = 'nd-about-title';
    title.tabIndex = -1;
    sheet.appendChild(title);
    Array.prototype.forEach.call(about.children, function (node) {
      if (node.tagName !== 'H2') sheet.appendChild(node.cloneNode(true));
    });
    var credits = root.KD_CREDITS || {};
    var names = Object.keys(credits);
    if (names.length) {
      sheet.appendChild(el('h3', '', 'Photo credits (resized)'));
      var list = el('ul');
      names.forEach(function (name) { list.appendChild(creditRow(name, credits[name])); });
      sheet.appendChild(list);
    }
    var got = el('button', 'nd-got', 'Got it');
    got.type = 'button';
    got.addEventListener('click', function () { sheet.close(); });
    sheet.appendChild(got);
    sheet.showModal();
    sheet.scrollTop = 0;
    title.focus({ preventScroll: true });
  }
  // A credit reads "author · licence · resized"; the heading already says resized.
  function creditRow(name, c) {
    var li = el('li');
    li.appendChild(el('b', '', name));
    var parts = String(c.credit || '').split(' \u00b7 ').filter(function (x) { return x && x !== 'resized'; });
    var licence = parts.length > 1 ? parts.pop() : '';
    [[parts.join(' \u00b7 '), c.source], [licence, c.licenceUrl]].forEach(function (pair) {
      if (!pair[0]) return;
      li.appendChild(doc.createTextNode(' \u00b7 '));
      if (!/^https:\/\//.test(pair[1] || '')) { li.appendChild(doc.createTextNode(pair[0])); return; }
      var a = el('a', '', pair[0]);
      a.href = pair[1];
      a.target = '_blank';
      a.rel = 'noopener';
      li.appendChild(a);
    });
    // A licence with no page of its own still needs the way back to the photo.
    if (c.source && !li.querySelector('a[href="' + c.source + '"]')) {
      li.appendChild(doc.createTextNode(' \u00b7 '));
      var src = el('a', '', 'Source');
      src.href = c.source; src.target = '_blank'; src.rel = 'noopener';
      li.appendChild(src);
    }
    return li;
  }
  // Every start popup gets the same way to reach it.
  function startAbout() {
    if (!doc.querySelector('.kd-about')) return;
    Array.prototype.forEach.call(doc.querySelectorAll('.kd-start .kd-buttons'), function (box) {
      var b = el('button', 'btn', 'About this game');
      b.type = 'button';
      b.addEventListener('click', openAbout);
      box.insertBefore(b, box.querySelector('a.btn'));
    });
  }

  // Changes a button's words and keeps its icon.
  function label(button, text) {
    if (!button) return;
    var span = button.querySelector('span');
    if (span) span.textContent = text;
    else button.textContent = text;
  }

  /* data: { date, score, headline, rows: [[label, value]], previousBest } */
  function show(data) {
    if (!ticket) return;
    var day = new Date(data.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    var bit = 'Kage Daily \u00b7 ' + NAMES[game] + ' \u00b7 ' + day;
    ticket.strip.textContent = bit + ' \u00b7 ' + bit + ' \u00b7 ' + bit;
    ticket.headline.textContent = data.headline;
    ticket.two.querySelector('.nd-t-score b').textContent = String(data.score);
    var beat = data.previousBest > 0 && data.score > data.previousBest;
    ticket.best.hidden = !beat;
    ticket.best.textContent = beat ? 'New personal best, up from ' + data.previousBest : '';
    ticket.rows.textContent = '';
    (data.rows || []).forEach(function (r) {
      var row = el('div');
      row.appendChild(el('dt', '', r[0]));
      row.appendChild(el('dd', '', String(r[1])));
      ticket.rows.appendChild(row);
    });
    detail(false);
  }

  function ordinal(n) {
    var tens = n % 100, one = n % 10;
    return n + (tens > 10 && tens < 14 ? 'th' : one === 1 ? 'st' : one === 2 ? 'nd' : one === 3 ? 'rd' : 'th');
  }
  /* Place among today's players, from the same numbers the curve is drawn with. */
  function place(stats) {
    if (!stats) return '\u2014';
    if (!stats.n) return '1st';
    return ordinal(1 + stats.n - Math.round((stats.beat || 0) * stats.n));
  }
  function rank(stats) { if (ticket) ticket.two.lastChild.lastChild.textContent = place(stats); }

  // The highest score on an earlier day, from what this browser keeps.
  function bestBefore(scores, date) {
    return Object.keys(scores || {}).reduce(function (top, day) {
      return day < date ? Math.max(top, Number(scores[day]) || 0) : top;
    }, 0);
  }

  /* ---- reading pages: the homepage's bottom bar and footer links ---- */
  var PLAY = "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M8.2 8.6h7.6c2.4 0 4 2.2 3.5 4.5l-.5 2.8c-.3 1.6-1.9 2.4-3.3 1.6l-1.6-1H10l-1.6 1c-1.4.8-3 0-3.3-1.6l-.5-2.8c-.5-2.3 1.1-4.5 3.6-4.5ZM8.2 12.5h2.4M9.4 11.3v2.4M15.2 12.2v.1M16.8 13.7v.1\"/></svg>", SOCIAL = "<svg viewBox=\"0 0 24 24\" fill=\"currentColor\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"7.2\" r=\"2.4\"/><circle cx=\"5.7\" cy=\"8.4\" r=\"1.9\"/><circle cx=\"18.3\" cy=\"8.4\" r=\"1.9\"/><path d=\"M7.6 17.2c.2-2.6 2-4.1 4.4-4.1s4.2 1.5 4.4 4.1c0 .5-.4.9-.9.9H8.5c-.5 0-.9-.4-.9-.9ZM2.4 16.6c.2-2 1.4-3.2 3.1-3.2.6 0 1 .2 1.4.5-.7.8-1.1 2-1.2 3.2H3.2c-.5 0-.9-.2-.8-.5ZM21.6 16.6c-.2-2-1.4-3.2-3.1-3.2-.6 0-1 .2-1.4.5.7.8 1.1 2 1.2 3.2h2.5c.5 0 .9-.2.8-.5Z\"/></svg>";
  function chrome() {
    var foot = doc.querySelector('footer');
    if (!foot) { foot = el('footer'); body.appendChild(foot); }
    foot.className = 'nd-foot';
    foot.innerHTML = '<a href="/about#how-to-play">How to play</a><a href="/contact">Contact</a><a href="/feedback">Feedback</a><a href="/about">About</a><a href="/privacy">Privacy</a>';
    var bar = el('nav', 'nd-tabs');
    bar.setAttribute('aria-label', 'Primary');
    bar.innerHTML = '<a href="/">' + PLAY + '<span>Play</span></a><a href="/?open=streak"><b data-nd-streak>\u2014</b><span>Streak</span></a>'
      + '<div><b data-nd-score>\u2014</b><span>Today</span></div><div><b data-nd-rank>\u2014</b><span>Rank</span></div>'
      + '<a href="/?open=friends">' + SOCIAL + '<span>Social</span></a>';
    body.appendChild(bar);
    fromThisBrowser();
    standing();
  }
  // Streak and today's total as the homepage counts them, so the bar agrees with it.
  function fromThisBrowser() {
    var ids = ['staircase', 'word_chain', 'madehere', 'orderup'];
    function read(key, fallback) { try { return JSON.parse(root.localStorage.getItem(key)) || fallback; } catch (e) { return fallback; } }
    var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
    function back(n) { var d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); }
    var played = [], total = null;
    ids.forEach(function (id) {
      played = played.concat(read(id + '_played', []));
      var v = read(id + '_scores', {})[today];
      if (typeof v === 'number') total = (total || 0) + Math.round(v);
    });
    var run = 0;
    for (var j = played.indexOf(today) >= 0 ? 0 : 1; played.indexOf(back(j)) >= 0; j++) run++;
    if (run) doc.querySelector('[data-nd-streak]').textContent = String(run);
    if (total != null) doc.querySelector('[data-nd-score]').textContent = String(total);
  }
  // Today's total and place, from the leaderboard.
  function standing() {
    var acct = root.EntendreAccount;
    if (!acct || !acct.ready) return;
    var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
    acct.ready().then(function () {
      var u = acct.session();
      if (!u) return null;
      return u.getIdToken().then(function (token) {
        return root.fetch('/api/leaderboard?date=' + today + '&view=overall&limit=1', { headers: { Authorization: 'Bearer ' + token } })
          .then(function (r) { return r.ok ? r.json() : null; });
      });
    }).then(function (res) {
      if (!res || !res.me) return;
      doc.querySelector('[data-nd-score]').textContent = String(res.me.overall);
      doc.querySelector('[data-nd-rank]').textContent = '#' + res.me.rank;
    }).catch(function () { /* the bar stays blank */ });
  }

  var api = { label: label, show: show, rank: rank, place: place, bestBefore: bestBefore };
  root.KDNight = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  body.classList.add('nd');
  nav();
  if (isGame) { build(); startAbout(); }
  else chrome();
  banners();
})(typeof window !== 'undefined' ? window : globalThis);
