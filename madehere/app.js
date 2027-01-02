(function (root) {
  'use strict';

  var PLAYED_KEY = 'madehere_played';
  var SCORES_KEY = 'madehere_scores';
  var STREAK_KEY = 'madehere_streak';
  var HIGH_KEY = 'madehere_high';
  var STATE_KEY = 'madehere_state';

  var dailyApi = root.MadeHereDaily;
  var scoring = root.MadeHereScoring;

  // Pins already sent belong to the guest account, so signing in waits until the round is done.
  root.KageSignInBlock = function () {
    var midRound = state && state.mode === 'daily' && !state.done && !roomCode && state.results && state.results.length > 0;
    return midRound ? 'Finish this round first, then sign in.' : '';
  };

  function $(id) { return document.getElementById(id); }
  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
    catch (e) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore quota */ }
  }

  var globe = null;
  var catalog = [];
  var remoteSchedule = Object.create(null);
  var scheduleReady = null;
  var serverDay = null;
  var state = null;
  var roomCode = null;

  function today() { return dailyApi.gameDate(new Date()); }

  function siteUrl() {
    return location.origin + '/madehere/';
  }

  function productsFromIds(ids) {
    if (!ids || !ids.length || !catalog.length) return null;
    var byId = {};
    catalog.forEach(function (p) { byId[p.id] = p; });
    var out = [];
    ids.forEach(function (id) { if (byId[id]) out.push(byId[id]); });
    return out.length ? out : null;
  }

  // Practice: see assets/practice.js.
  var P = root.KagePractice;
  var PRACTICE = !!(P && P.active) && !/[?&]room=/.test(root.location.search);

  function show(id, on) { $(id).hidden = !on; }

  function setHud() {
    if (!state) return;
    var product = state.products[state.round];
    $('modeLabel').textContent = state.mode === 'practice' ? 'Practice' : 'Daily';
    $('productEmoji').textContent = product.emoji || '';
    $('productName').textContent = product.name;
    $('prompt').textContent = 'Pin where it is made';
    $('roundLabel').textContent = 'Round ' + (state.round + 1) + ' of ' + state.products.length;
    var bars = $('roundBar').children;
    for (var i = 0; i < bars.length; i++) bars[i].className = i < state.round ? 'done' : i === state.round ? 'now' : '';
    $('scoreLabel').textContent = String(state.total);
  }

  function persist() {
    if (!state || state.mode !== 'daily' || roomCode) return;
    writeJson(STATE_KEY, {
      date: state.date,
      productIds: state.productIds || [],
      round: state.round,
      total: state.total,
      results: state.results,
      done: !!state.done,
    });
  }

  // Practice never draws this week's daily products, so it cannot be used to look up the answers.
  function notToday(list, date) {
    list = list.filter(function (p) { return !p.held; });
    var taken = dailyProducts(date).map(function (p) { return p.id; });
    for (var i = 1; i < 8; i++) {
      var d = new Date(date + 'T12:00:00Z');
      d.setUTCDate(d.getUTCDate() + i);
      (dailyApi.resolveDaily(catalog, d.toISOString().slice(0, 10), remoteSchedule).products || []).forEach(function (p) { taken.push(p.id); });
    }
    var left = list.filter(function (p) { return taken.indexOf(p.id) < 0; });
    // A small catalog falls back to leaving out only today's.
    var today5 = dailyProducts(date).map(function (p) { return p.id; });
    return left.length >= dailyApi.ROUNDS ? left : list.filter(function (p) { return today5.indexOf(p.id) < 0; });
  }

  function startMode(mode, opts) {
    opts = opts || {};
    if (!opts.room) roomCode = null;
    var date = opts.date || today();
    var products = opts.products || (mode === 'practice'
      ? dailyApi.pickPractice(notToday(catalog, date), dailyApi.ROUNDS, Date.now())
      : dailyProducts(date));
    var productIds = products.map(function (p) { return p.id; });
    var saved = mode === 'daily' && !roomCode ? readJson(STATE_KEY, null) : null;
    // A round saved on the old scale is converted once, so totals never mix scales.
    if (saved && saved.total > 200) { // from before scores were capped at 200
      saved.total = scoring.toCurrentScale(saved.total);
      (saved.results || []).forEach(function (r) { r.score = Math.round(r.score * scoring.MAX_ROUND / 5240); });
    }
    var savedIds = saved && saved.productIds ? saved.productIds.join(',') : '';
    state = {
      mode: mode,
      date: date,
      products: products,
      productIds: productIds,
      round: 0,
      total: 0,
      results: [],
      done: false,
      pin: null,
    };
    if (saved && saved.date === date && savedIds === productIds.join(',') && saved.results && saved.results.length && !saved.done) {
      state.round = saved.round;
      state.total = saved.total;
      state.results = saved.results;
      // A round that was already locked in is not played again after a reload.
      if (state.results.length > state.round) {
        state.round = state.results.length;
        if (state.round >= state.products.length) {
          state.round = state.products.length - 1;
          show('start', false);
          finish();
          return;
        }
      }
    } else if (saved && saved.date === date && saved.done) {
      state.results = saved.results || [];
      state.total = saved.total || 0;
      state.done = true;
      show('start', false);
      finish();
      return;
    }
    document.body.classList.add('kd-round');
    show('start', false);
    show('end', false);
    show('reveal', false);
    globe.clearRound();
    globe.setLocked(false);
    $('lockBtn').hidden = false;
    $('lockBtn').disabled = true;
    $('nextBtn').hidden = true;
    $('clearPin').hidden = true;
    setHud();
  }

  function onPin(pin) {
    if (!state || state.done) return;
    // The server times a daily round from its first pin.
    if (state.mode === 'daily' && !roomCode && root.KageStart) root.KageStart('madehere', state.date);
    state.pin = pin;
    $('lockBtn').disabled = false;
    $('clearPin').hidden = false;
  }

  // The answer is on the server: send the pin, get the places and the fact back.
  function askAnswer(product, pin) {
    var mode = roomCode ? 'room' : state.mode === 'practice' ? 'practice' : 'daily';
    var body = JSON.stringify({ id: product.id, lat: pin.lat, lon: pin.lon, date: state.date, mode: mode });
    var account = root.EntendreAccount;
    var token = mode === 'daily' && account && account.ensurePlayer
      ? account.ensurePlayer().then(function (u) { return u.getIdToken(); })
      : Promise.resolve(null);
    return token.then(function (t) {
      var headers = { 'Content-Type': 'application/json' };
      if (t) headers.Authorization = 'Bearer ' + t;
      return fetch('/api/madehere-products', { method: 'POST', headers: headers, body: body });
    }).then(function (r) {
      if (!r.ok) throw new Error('pin ' + r.status);
      return r.json();
    });
  }

  var asking = false;
  function lockIn() {
    if (!state || !state.pin || asking) return;
    var product = state.products[state.round];
    var sent = { lat: state.pin.lat, lon: state.pin.lon };
    var at = state, roundAt = state.round;
    asking = true;
    $('lockBtn').disabled = true;
    $('clearPin').hidden = true;
    globe.setLocked(true);
    askAnswer(product, sent).then(function (answer) {
      asking = false;
      if (state !== at || state.round !== roundAt) return;
      $('prompt').textContent = 'Pin where it is made';
      scorePinned(product, answer);
    }).catch(function () {
      asking = false;
      if (state !== at || state.round !== roundAt) return;
      $('prompt').textContent = 'Couldn’t check that pin. Tap Lock in to try again.';
      globe.setLocked(false);
      $('lockBtn').disabled = false;
      $('clearPin').hidden = false;
    });
  }

  function scorePinned(product, answer) {
    product.locations = answer.locations;
    product.fact = answer.fact;
    // The server's pin: a second try at the same product scores the first one.
    var pin = {
      lat: answer.pin.lat,
      lon: answer.pin.lon,
      continent: scoring.continentOf(answer.pin.lat, answer.pin.lon),
    };
    var result = scoring.scorePin(pin, product);
    state.total += result.score;
    state.results.push({
      id: product.id,
      name: product.name,
      km: result.km,
      base: result.base,
      score: result.score,
      site: result.site,
      pin: { lat: pin.lat, lon: pin.lon },
    });
    $('lockBtn').hidden = true;
    $('clearPin').hidden = true;
    $('nextBtn').hidden = true;
    // The score on the game screen moves once the answer card is closed.
    owed = { before: state.total - result.score, after: state.total };
    $('revealKicker').textContent = product.name;
    $('revealTitle').textContent = result.site
      ? (result.site.city + ', ' + result.site.country)
      : 'No site';
    $('revealDistance').textContent = scoring.formatDistance(result.km) + ' from nearest valid site';
    $('revealScore').textContent = '+' + result.score;
    $('revealFact').textContent = product.fact;
    showPhoto(product);
    var list = $('revealSites');
    list.innerHTML = '';
    product.locations.forEach(function (loc) {
      var li = document.createElement('li');
      li.textContent = loc.city + ', ' + loc.country;
      list.appendChild(li);
    });
    // Pan to the answer first; the card slides up once the camera has stopped.
    var shown = state, round = state.round;
    var line = { color: scoring.lineColor(result.km), label: scoring.formatDistance(result.km), perfect: result.bonusWhy === 'perfect' };
    globe.lockReveal(pin, product.locations, result.site, line, function () {
      setTimeout(function () {
        if (state !== shown || state.round !== round) return;
        show('reveal', true);
        practiceFeedback(result);
      }, 200);
    });
    persist();
  }

  // Practice: losing more than 10 of the 17 points counts as a wrong answer.
  function practiceFeedback(result) {
    if (!P || state.mode !== 'practice') return;
    var wrong = scoring.MAX_ROUND - result.score > 10;
    var close = result.km <= 500;
    if (!wrong && !close) return;
    if (!P.first('madehere', wrong ? 'wrong' : 'right')) return;
    var far = scoring.formatDistance(result.km);
    P.popup(wrong
      ? { title: 'Too far off', text: 'Your pin was ' + far + ' from the nearest place this is made, so it scored ' + result.score + ' of 20. The closer the pin, the more points.' }
      : { title: 'Nice pin!', text: 'You were ' + far + ' from a place this is made and scored ' + result.score + ' of 20.' });
  }

  // The About sheet credits each photo the player has been shown.
  function credit(p) {
    if (p && p.image) (root.KD_CREDITS = root.KD_CREDITS || {})[p.name] = { credit: p.image_credit, source: p.image_page, licenceUrl: p.image_licence_url };
  }

  function showPhoto(product) {
    var figure = $('revealFigure');
    var emoji = $('revealEmoji');
    var img = $('revealPhoto');
    function fallback() {
      figure.hidden = true;
      // In a span so the stylesheet can size it to the space there is.
      var big = document.createElement('span');
      big.textContent = product.emoji || '';
      emoji.replaceChildren(big);
      emoji.hidden = !product.emoji;
    }
    img.onerror = fallback;
    if (!product.image) {
      img.removeAttribute('src');
      fallback();
      return;
    }
    credit(product);
    emoji.hidden = true;
    figure.hidden = false;
    img.alt = product.name;
    img.src = product.image;
    var link = $('revealCredit');
    link.textContent = 'Photo: ' + product.image_credit;
    if (product.image_page) link.href = product.image_page;
    else link.removeAttribute('href');
    var licence = $('revealLicence');
    licence.hidden = !product.image_licence_url;
    if (product.image_licence_url) licence.href = product.image_licence_url;
  }

  // Closing the card shows the map with the answer pins and the Next button.
  var owed = null;
  function payScore(from) {
    if (!owed) return;
    var due = owed;
    owed = null;
    $('scoreLabel').textContent = String(due.after);
    if (root.KDNinja && from) root.KDNinja.hit({ el: $('scoreLabel'), from: from, before: due.before, after: due.after });
  }
  // The pin's box, read before the globe clears it for the next round.
  function pinBox() {
    var pin = document.querySelector('.kd-kunai') || $('globe');
    var box = pin && pin.getBoundingClientRect();
    return box && box.width ? box : null;
  }

  function closeReveal() {
    show('reveal', false);
    if (state && !state.done && state.results.length > state.round) $('nextBtn').hidden = false;
    payScore(pinBox());
  }

  function nextRound() {
    show('reveal', false);
    var from = pinBox();
    if (state.round + 1 >= state.products.length) {
      payScore(null);
      finish();
      return;
    }
    state.round += 1;
    state.pin = null;
    globe.clearRound();
    globe.setLocked(false);
    $('lockBtn').hidden = false;
    $('lockBtn').disabled = true;
    $('nextBtn').hidden = true;
    setHud();
    persist();
    payScore(from);
  }

  // The next game still to be played today, if any.
  function showNextGame() {
    var link = $('nextGame');
    var next = state.mode === 'daily' && !roomCode && (root.KD_GAMES || []).filter(function (g) {
      return g.status === 'live' && g.id !== 'madehere' && (readJson(g.played_key, []) || []).indexOf(state.date) < 0;
    })[0];
    link.hidden = !next;
    if (next) {
      link.href = '../' + next.path;
    }
  }

  function finish() {
    document.body.classList.remove('kd-round');
    state.done = true;
    globe.setLocked(true);
    (state.results || []).forEach(function (r, i) { credit((state.products || []).filter(function (p) { return p.id === r.id; })[0] || (state.products || [])[i]); });
    if (state.mode === 'practice') {
      show('reveal', false);
      $('lockBtn').hidden = $('nextBtn').hidden = $('clearPin').hidden = true;
      P.finished('Practice over', 'The game ends here. You scored ' + state.total + ' points. Nothing was saved.');
      return;
    }
    var high = Math.max(scoring.toCurrentScale(readJson(HIGH_KEY, 0) || 0), state.total);
    if (!roomCode) writeJson(HIGH_KEY, high);
    var streak = readJson(STREAK_KEY, { count: 0, lastDate: '' });
    if (state.mode === 'daily' && !roomCode) {
      var played = readJson(PLAYED_KEY, []);
      if (played.indexOf(state.date) < 0) played.push(state.date);
      writeJson(PLAYED_KEY, played);
      var scores = readJson(SCORES_KEY, {});
      scores[state.date] = state.total;
      writeJson(SCORES_KEY, scores);
      streak = dailyApi.nextStreak(streak, state.date);
      writeJson(STREAK_KEY, streak);
      persist();
    }
    $('endTitle').textContent = roomCode
      ? 'Room round'
      : (state.mode === 'practice' ? 'Practice complete' : 'Today’s MadeHere');
    $('endScore').textContent = String(state.total);
    $('endStreak').textContent = String(streak.count || 0);
    $('endHigh').textContent = String(high);
    if (root.KDNight) {
      var pins = (state.results || []).filter(function (r) { return isFinite(r.km); });
      var closest = pins.reduce(function (m, r) { return Math.min(m, r.km); }, Infinity);
      var top = pins.reduce(function (m, r) { return Math.max(m, Number(r.score) || 0); }, 0);
      root.KDNight.show({
        date: state.date, score: state.total, headline: pins.length + (pins.length === 1 ? ' pin dropped' : ' pins dropped'),
        previousBest: root.KDNight.bestBefore(readJson(SCORES_KEY, {}), state.date),
        rows: [['Closest pin', pins.length ? Math.round(closest * 0.621371).toLocaleString('en-US') + ' miles' : '—'], ['Best round', top + ' of 20'], ['Streak', streak.count || 0]],
      });
    }
    $('saveNote').hidden = !(roomCode || (state.mode === 'daily' && root.postScore));
    $('saveNote').textContent = roomCode
      ? 'Room round — score shared with the room.'
      : (state.mode === 'daily' && root.postScore ? 'Saving score…' : '');
    if (state.mode === 'daily' && !roomCode) {
      root.ScoreCurve.show({ game: 'madehere', date: state.date, a: 'madehere', b: 'dailyplus', score: state.total,
        // A day finished before pins were kept cannot be sent to the server.
        post: state.results.every(function (r) { return r.pin; }),
        onSaved: function (ok) { $('saveNote').textContent = ok ? 'Score saved.' : 'Couldn’t save score.'; },
        proof: { pins: state.results.filter(function (r) { return r.pin; }).map(function (r) { return { id: r.id, lat: r.pin.lat, lon: r.pin.lon }; }) } });
    } else {
      root.ScoreCurve.hide();
    }
    showNextGame();
    $('privateRoomEnd').hidden = !!roomCode;
    $('practiceAgain').hidden = !!roomCode;
    show('end', true);
    if (roomCode && root.MadeHereRooms) root.MadeHereRooms.finished(state.total, {});
  }

  // One emoji per product (how close the pin was). No places, so nothing is given away.
  function shareText() {
    var S = window.MadeHereScoring;
    var day = state.mode === 'practice' ? 'practice' : new Date(state.date + 'T12:00:00Z')
      .toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    var rounds = (state.results || []).map(function (r) { return S.emojiFor(S.closeness(r.km)); }).join('');
    return ['MadeHere ' + day + ' · ' + Number(state.total) + '/100', rounds, 'Can you beat me? ' + siteUrl()].join('\n');
  }

  function share() {
    var text = shareText();
    if (navigator.share) {
      navigator.share({ text: text }).catch(function (err) {
        if (!err || err.name !== 'AbortError') copyText(text);
      });
      return;
    }
    copyText(text);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        root.KDNight.label($('shareBtn'), 'Copied');
        setTimeout(function () { root.KDNight.label($('shareBtn'), 'Share'); }, 1200);
      }).catch(function () { window.prompt('Copy your result', text); });
    } else {
      window.prompt('Copy your result', text);
    }
  }

  function bind() {
    $('playDaily').addEventListener('click', function () {
      whenReady(function () { startMode('daily'); });
    });
    $('lockBtn').addEventListener('click', lockIn);
    $('nextBtn').addEventListener('click', nextRound);
    $('clearPin').addEventListener('click', function () {
      if (!state) return;
      state.pin = null;
      globe.setPin(null);
      globe.setLocked(false);
      $('lockBtn').disabled = true;
      $('clearPin').hidden = true;
    });
    $('shareBtn').addEventListener('click', share);
    $('revealClose').addEventListener('click', closeReveal);
    $('reveal').addEventListener('click', function (e) {
      if (e.target === $('reveal')) closeReveal();
    });
  }

  function loadCatalog() {
    return fetch('/api/madehere-products?day=' + today(), { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('catalog ' + r.status);
        return r.json();
      })
      .then(function (j) {
        var products = (j && j.products) || [];
        if (!products.length) throw new Error('empty catalog');
        catalog = products;
        serverDay = j.day || null;
        return catalog;
      })
  }

  function loadSchedule() {
    var day = today();
    // With the server's pick in hand there is nothing to look up.
    if (serverDay && serverDay.date === day) return Promise.resolve(remoteSchedule = remoteSchedule || Object.create(null));
    return fetch('/api/archive?game=madehere&day=' + encodeURIComponent(day), { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('schedule ' + r.status);
        return r.json();
      })
      .then(function (j) {
        remoteSchedule = dailyApi.parseSchedule(j.archiveRows || []);
        return remoteSchedule;
      })
      .catch(function () {
        remoteSchedule = remoteSchedule || Object.create(null);
        return remoteSchedule;
      });
  }

  // The server chooses each day's five once. The local pick is only a fallback when it can't be reached.
  function dailyProducts(date) {
    if (serverDay && serverDay.date === date && serverDay.products.length) return serverDay.products;
    return dailyApi.resolveDaily(catalog, date, remoteSchedule).products;
  }

  function whenReady(fn) {
    // A page left open past midnight asks for the new day first.
    if (serverDay && serverDay.date !== today()) scheduleReady = loadCatalog().then(loadSchedule);
    var ready = scheduleReady || Promise.resolve();
    ready.then(fn).catch(function () { fn(); });
  }

  // The map is drawn with WebGL, which some browsers and devices have turned off.
  function has3D() {
    try {
      var c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
    } catch (e) { return false; }
  }

  // No round starts, so nothing is used up and no streak is touched.
  function noMap() {
    $('map').hidden = $('globe').hidden = $('overlay').hidden = $('lockBtn').hidden = $('hint').hidden = true;
    root.MadeHereNo3D.show($('start'));
  }

  function boot() {
    if (!has3D()) { noMap(); return; }
    root.MadeHereNo3D.clear();
    var mapOpts = {
      onPin: onPin,
    };
    if (root.MadeHereMap && root.maplibregl) {
      try {
        globe = root.MadeHereMap.create($('map'), mapOpts);
        $('globe').hidden = $('overlay').hidden = true;
      } catch (e) {
        $('map').hidden = true;
      }
    }
    if (!globe) {
      try {
        globe = root.MadeHereGlobe.create($('globe'), $('overlay'), {
          textureUrl: 'textures/earth-day.jpg',
          onPin: onPin,
        });
      } catch (e) { noMap(); return; }
    }
    bind();
    scheduleReady = loadCatalog().then(function () {
      return loadSchedule();
    }).then(function () {
      var date = today();
      var played = readJson(PLAYED_KEY, []);
      var scores = readJson(SCORES_KEY, {});
      var streak = readJson(STREAK_KEY, { count: 0 });
      $('startMeta').textContent = played.indexOf(date) >= 0
        ? ('Already played · ' + (scores[date] || 0) + ' pts · streak ' + (streak.count || 0))
        : '';
      if (PRACTICE) {
        startMode('practice');
        P.bar(function () { if (!state || state.done) P.daily(); else finish(); });
        return;
      }
      mountRooms();
    }).catch(function () {
      $('startMeta').textContent = 'Couldn’t load today’s products. Check your connection and reload the page.';
    });
  }

  function startRoom(code, puzzle) {
    roomCode = code;
    var date = (puzzle && puzzle.date) || today();
    var products = productsFromIds(puzzle && puzzle.ids) || dailyProducts(date);
    startMode('daily', { room: true, date: date, products: products });
  }

  function mountRooms() {
    if (!root.PrivateRooms) return;
    root.PrivateRooms.mount({
      gameId: 'madehere',
      apiName: 'MadeHereRooms',
      nickKey: 'madehere_nick',
      untimed: true,
      playAgain: true,
      gameDate: function () { return today(); },
      getPuzzle: function () {
        if (!catalog.length) throw new Error('Today’s MadeHere products are not ready yet.');
        var date = today();
        // Never today's or this week's products, and a new set every game.
        var picked = dailyApi.pickPractice(notToday(catalog, date), dailyApi.ROUNDS, Date.now());
        return { date: date, ids: picked.map(function (p) { return p.id; }) };
      },
      startRound: function (code, puzzle) {
        startRoom(code, puzzle);
      },
      hideOverlays: function () {
        show('end', false);
        show('start', false);
        show('reveal', false);
      },
      onCloseToStart: function (playedRound) {
        if (playedRound) { root.location.reload(); return; }
        roomCode = null;
        if (state && state.done) show('end', true);
        else show('start', true);
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
