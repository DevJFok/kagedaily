(function (root) {
  'use strict';

  var PLAYED_KEY = 'madehere_played';
  var SCORES_KEY = 'madehere_scores';
  var STREAK_KEY = 'madehere_streak';
  var HIGH_KEY = 'madehere_high';
  var STATE_KEY = 'madehere_state';

  var dailyApi = root.MadeHereDaily;
  var scoring = root.MadeHereScoring;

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

  function show(id, on) { $(id).hidden = !on; }

  function setHud() {
    if (!state) return;
    var product = state.products[state.round];
    $('modeLabel').textContent = state.mode === 'practice' ? 'Practice' : 'Daily';
    $('productName').textContent = (product.emoji ? product.emoji + ' ' : '') + product.name;
    $('prompt').textContent = 'Pin where this finished product is manufactured or assembled.';
    $('roundLabel').textContent = (state.round + 1) + ' / ' + state.products.length;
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

  function startMode(mode, opts) {
    opts = opts || {};
    if (!opts.room) roomCode = null;
    var date = opts.date || today();
    var products = opts.products || (mode === 'practice'
      ? dailyApi.pickPractice(catalog, dailyApi.ROUNDS, Date.now())
      : dailyApi.resolveDaily(catalog, date, remoteSchedule).products);
    var productIds = products.map(function (p) { return p.id; });
    var saved = mode === 'daily' && !roomCode ? readJson(STATE_KEY, null) : null;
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
    } else if (saved && saved.date === date && saved.done) {
      state.results = saved.results || [];
      state.total = saved.total || 0;
      state.done = true;
      show('start', false);
      finish();
      return;
    }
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
    state.pin = pin;
    $('lockBtn').disabled = false;
    $('clearPin').hidden = false;
  }

  function lockIn() {
    if (!state || !state.pin) return;
    var product = state.products[state.round];
    var pin = {
      lat: state.pin.lat,
      lon: state.pin.lon,
      continent: scoring.continentOf(state.pin.lat, state.pin.lon),
    };
    var result = scoring.scorePin(pin, product);
    state.total += result.score;
    state.results.push({
      id: product.id,
      name: product.name,
      km: result.km,
      score: result.score,
      site: result.site,
    });
    globe.lockReveal(pin, product.locations, result.site);
    $('lockBtn').hidden = true;
    $('clearPin').hidden = true;
    $('nextBtn').hidden = false;
    $('scoreLabel').textContent = String(state.total);
    $('revealKicker').textContent = product.name;
    $('revealTitle').textContent = result.site
      ? (result.site.city + ', ' + result.site.country)
      : 'No site';
    $('revealDistance').textContent = scoring.formatKm(result.km) + ' km from nearest valid site';
    $('revealScore').textContent = '+' + result.score;
    $('revealFact').textContent = product.fact;
    var list = $('revealSites');
    list.innerHTML = '';
    product.locations.forEach(function (loc) {
      var li = document.createElement('li');
      li.textContent = loc.city + ', ' + loc.country;
      list.appendChild(li);
    });
    show('reveal', true);
    if (result.site && globe.revealFocus) globe.revealFocus(result.site);
    persist();
  }

  function nextRound() {
    show('reveal', false);
    if (state.round + 1 >= state.products.length) {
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
  }

  function finish() {
    state.done = true;
    globe.setLocked(true);
    var high = Math.max(readJson(HIGH_KEY, 0) || 0, state.total);
    writeJson(HIGH_KEY, high);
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
    $('endStreak').textContent = 'Streak ' + (streak.count || 0);
    $('endHigh').textContent = 'High score ' + high;
    if (state.mode === 'daily' && !roomCode) {
      try {
        if (root.postScore) root.postScore(state.date, 'madehere', 'daily', state.total, 'daily', '00001', 'madehere');
      } catch (e) { /* never stops the results card */ }
    }
    $('saveNote').hidden = !(roomCode || (state.mode === 'daily' && root.postScore));
    $('saveNote').textContent = roomCode
      ? 'Private room round — score shared with the room.'
      : (state.mode === 'daily' && root.postScore ? 'Score saved.' : '');
    $('privateRoomEnd').hidden = !!roomCode;
    $('practiceAgain').hidden = !!roomCode;
    show('end', true);
    if (roomCode && root.MadeHereRooms) root.MadeHereRooms.finished(state.total, {});
  }

  function drawShareCard() {
    var c = $('shareCard');
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#f0c56a';
    ctx.font = '700 28px Outfit, sans-serif';
    ctx.fillText('Kage Daily · MadeHere', 40, 70);
    ctx.fillStyle = '#f4efe6';
    ctx.font = '700 84px Outfit, sans-serif';
    ctx.fillText(String(state.total), 40, 180);
    ctx.font = '500 24px Outfit, sans-serif';
    ctx.fillStyle = '#b7c0cc';
    ctx.fillText((state.mode === 'practice' ? 'Practice' : state.date) + ' · ' + state.products.length + ' products', 40, 220);
    (state.results || []).forEach(function (r, i) {
      var y = 290 + i * 90;
      ctx.fillStyle = '#f4efe6';
      ctx.font = '650 26px Outfit, sans-serif';
      ctx.fillText(r.name, 40, y);
      ctx.fillStyle = '#f0c56a';
      ctx.font = '600 22px Outfit, sans-serif';
      ctx.fillText(Math.round(r.km) + ' km  ·  ' + r.score, 40, y + 34);
    });
    return c;
  }

  function shareText() {
    var lines = ['MadeHere ' + (state.mode === 'practice' ? 'practice' : state.date), 'Score ' + state.total];
    (state.results || []).forEach(function (r) {
      var blocks = Math.max(0, Math.min(5, Math.round(r.score / 1000)));
      lines.push('█'.repeat(blocks) + '░'.repeat(5 - blocks) + ' ' + r.name);
    });
    lines.push(siteUrl());
    return lines.join('\n');
  }

  function share() {
    var text = shareText();
    drawShareCard();
    var canvas = $('shareCard');
    if (navigator.share) {
      canvas.toBlob(function (blob) {
        var file = blob ? new File([blob], 'madehere.png', { type: 'image/png' }) : null;
        var payload = { title: 'MadeHere', text: text };
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) payload.files = [file];
        navigator.share(payload).catch(function () { copyText(text); });
      });
      return;
    }
    copyText(text);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        $('shareBtn').textContent = 'Copied';
        setTimeout(function () { $('shareBtn').textContent = 'Share result'; }, 1200);
      }).catch(function () { window.prompt('Copy your result', text); });
    } else {
      window.prompt('Copy your result', text);
    }
  }

  function bind() {
    $('playDaily').addEventListener('click', function () {
      whenReady(function () { startMode('daily'); });
    });
    $('playPractice').addEventListener('click', function () {
      whenReady(function () { startMode('practice'); });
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
    $('practiceAgain').addEventListener('click', function () { whenReady(function () { startMode('practice'); }); });
    $('reveal').addEventListener('click', function (e) {
      if (e.target === $('reveal')) show('reveal', false);
    });
  }

  function loadCatalog() {
    return fetch('/api/madehere-products', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('catalog ' + r.status);
        return r.json();
      })
      .then(function (j) {
        var products = (j && j.products) || [];
        if (!products.length) throw new Error('empty catalog');
        catalog = products;
        return catalog;
      })
      .catch(function () {
        return fetch('products.json').then(function (r) { return r.json(); }).then(function (data) {
          catalog = (data && data.products) || [];
          return catalog;
        });
      });
  }

  function loadSchedule() {
    var day = today();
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

  function whenReady(fn) {
    var ready = scheduleReady || Promise.resolve();
    ready.then(fn).catch(function () { fn(); });
  }

  function boot() {
    globe = root.MadeHereGlobe.create($('globe'), $('overlay'), {
      textureUrl: 'textures/earth-day.jpg',
      onPin: onPin,
    });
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
        : ('Daily · 5 products · New York day · streak ' + (streak.count || 0));
      mountRooms();
    }).catch(function () {
      $('startMeta').textContent = 'Could not load products.';
    });
  }

  function startRoom(code, puzzle) {
    roomCode = code;
    var date = (puzzle && puzzle.date) || today();
    var products = productsFromIds(puzzle && puzzle.ids) || dailyApi.resolveDaily(catalog, date, remoteSchedule).products;
    startMode('daily', { room: true, date: date, products: products });
  }

  function mountRooms() {
    if (!root.PrivateRooms) return;
    root.PrivateRooms.mount({
      gameId: 'madehere',
      apiName: 'MadeHereRooms',
      nickKey: 'madehere_nick',
      untimed: true,
      gameDate: function () { return today(); },
      getPuzzle: function () {
        if (!catalog.length) throw new Error('Today’s MadeHere products are not ready yet.');
        var date = today();
        return { date: date, ids: dailyApi.resolveDaily(catalog, date, remoteSchedule).products.map(function (p) { return p.id; }) };
      },
      startRound: function (code, puzzle) {
        startRoom(code, puzzle);
      },
      hideOverlays: function () {
        show('end', false);
        show('start', false);
        show('reveal', false);
      },
      onCloseToStart: function () {
        roomCode = null;
        if (state && state.done) show('end', true);
        else show('start', true);
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
