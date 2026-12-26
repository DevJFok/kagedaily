/* Entendre review queue. Sends words players tried that were rejected (not a word, or not a fit) to the
 * review sheet, along with the two categories of that day's puzzle. Words on the ban list are never sent.
 * Batches of up to 50 per request, and at most 50 words per device per day.
 * Does nothing until CONFIG.endpoint is set to the deployed Apps Script web app URL. */
(function (root) {
  'use strict';
  var CONFIG = { endpoint: 'https://script.google.com/macros/s/AKfycbyi7vjwKRMYlcCgBXT69zPY4qghXJXrsR2fcCh8IKdSg5eJami5YQOBt4NLf5AiorcaCQ/exec', scoreEndpoint: '', statsEndpoint: '', staircaseWordEndpoint: '', staircasePopularityEndpoint: '', archivePost: true, statsEnabled: true, batchSize: 50, dailyCap: 50 };
  var DEVICE_KEY = 'entendre_device', SENT_KEY = 'entendre_logged';

  function isLoggable(word) { return /^[a-z]+$/.test(word) && word.length >= 2 && word.length <= 30; }

  function batches(items, size) {
    var out = [];
    for (var i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
    return out;
  }

  function todayUtc(now) { return new Date(now()).toISOString().slice(0, 10); }

  function normalizeGame(game) {
    var g = String(game == null ? '' : game).trim().toLowerCase();
    if (g === 'staircase') return 'staircase';
    if (g === 'word-chain' || g === 'wordchain') return 'word-chain';
    return 'entendre';
  }

  // Builds a queue. Options are injectable so the logic can be tested without a browser.
  // gameId tags wrong-answer intake so each admin view only lists its own pending reviews.
  function createQueue(opts) {
    var endpoint = opts.endpoint, batchSize = opts.batchSize, dailyCap = opts.dailyCap;
    var storage = opts.storage, doFetch = opts.fetch, isBlocked = opts.isBlocked, now = opts.now;
    var gameId = normalizeGame(opts.gameId);
    var flushDelayMs = opts.flushDelayMs || 500;
    var schedule = opts.schedule || function (fn, ms) { return setTimeout(fn, ms); };
    var cancel = opts.cancel || function (t) { clearTimeout(t); };
    var pending = [], seen = Object.create(null), timer = null;

    function getStored(key, fallback) {
      try { var v = storage && storage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
    }
    function setStored(key, value) { try { storage && storage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ } }

    function deviceId() {
      var id = getStored(DEVICE_KEY, null);
      if (!id) {
        id = 'd' + now().toString(36) + Math.random().toString(36).slice(2, 12);
        setStored(DEVICE_KEY, id);
      }
      return id;
    }

    // Count of words this device has logged today (UTC), kept across visits.
    function loggedToday() {
      var rec = getStored(SENT_KEY, null), day = todayUtc(now);
      return rec && rec.date === day ? rec.count : 0;
    }

    function add(rawWord, puzzleCategories, gameOverride) {
      var word = String(rawWord == null ? '' : rawWord).trim().toLowerCase();
      if (!isLoggable(word)) return false;
      if (isBlocked && isBlocked(word)) return false;
      var game = normalizeGame(gameOverride != null ? gameOverride : gameId);
      var key = game + '|' + word + '|' + puzzleCategories;
      if (seen[key]) return false;
      if (loggedToday() >= dailyCap) return false;
      seen[key] = true;
      pending.push({ word: word, categories: puzzleCategories, game: game });
      setStored(SENT_KEY, { date: todayUtc(now), count: loggedToday() + 1 });
      if (pending.length >= batchSize) flush();
      else scheduleFlush();
      return true;
    }

    // Each rejected word starts a short pause (half a second); words that arrive within it go out together.
    function scheduleFlush() {
      if (timer !== null) cancel(timer);
      timer = schedule(function () { timer = null; flush(); }, flushDelayMs);
      if (timer && typeof timer === 'object' && timer.unref) timer.unref();
    }

    // Sends everything queued, in batches. Failed batches go back in the queue for the next flush.
    function flush() {
      if (timer !== null) { cancel(timer); timer = null; }
      if (!endpoint || !pending.length || !doFetch) return Promise.resolve();
      var toSend = pending.splice(0, pending.length);
      var jobs = batches(toSend, batchSize).map(function (chunk) {
        return Promise.resolve(doFetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // plain text avoids a CORS preflight
          body: JSON.stringify({ device: deviceId(), words: chunk }),
          keepalive: true
        })).then(function (res) {
          // Over the per-IP limit: keep the words for the next flush.
          if (res && res.status === 429) pending.push.apply(pending, chunk);
        }, function () { pending.push.apply(pending, chunk); });
      });
      return Promise.all(jobs).then(function () {});
    }

    return { add: add, flush: flush, pendingCount: function () { return pending.length; }, deviceId: deviceId };
  }

  var api = { createQueue: createQueue, batches: batches, isLoggable: isLoggable, CONFIG: CONFIG };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  // Browser instance: uses the ban list loaded by remote.js and the device's local storage.
  // Records the day's categories in the archive sheet, once per device per day. The sheet ignores repeat dates too.
  root.postArchive = function (date, a, b) {
    if (!CONFIG.archivePost || !CONFIG.endpoint || !root.fetch) return;
    var storage = root.localStorage;
    try { if (storage.getItem('entendre_archived') === date) return; } catch (e) { /* private mode */ }
    root.fetch(CONFIG.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'archive', date: date, category_a: a, category_b: b }),
      keepalive: true
    }).then(function () { try { storage.setItem('entendre_archived', date); } catch (e) { /* ignore */ } }, function () {});
  };

  // Records a finished round in Historical_Scores: date, the two categories, the score, the mode, and room_number
  // (00001 for daily, the 5-digit code for a private room, blank otherwise).
  // Daily mode uses a Firebase uid (Google or anonymous) so the homepage leaderboard can include the score.
  // request_id is made once per call; if this post is ever retried, the same id must be reused so duplicates are skipped.
  // gameId defaults to entendre. Pass staircase|gallery|which-first|word-chain for other homepage games.
  // proof is what the player did (pins or words); the server scores MadeHere, Staircase and Word Chain from it.
  // Tells the server a daily round has begun, so it can refuse a score that arrives impossibly soon. The first
  // call for a day counts. It retries, because a slow connection or a late App Check token must not lose a score.
  var starts = {};
  root.KageStart = function (gameId, date) {
    var key = gameId + '|' + date;
    var acct = root.EntendreAccount;
    if (starts[key]) return starts[key];
    if (!CONFIG.scoreEndpoint || !root.fetch || !acct || !acct.ensurePlayer) return Promise.resolve(false);
    var url = CONFIG.scoreEndpoint.replace(/score$/, 'start');
    function attempt(tries) {
      return acct.ensurePlayer().then(function (user) { return user.getIdToken(); }).then(function (token) {
        return root.fetch(url, { method: 'POST', keepalive: true,
          headers: { 'Content-Type': 'text/plain;charset=utf-8', Authorization: 'Bearer ' + token },
          body: JSON.stringify({ game_id: gameId, date: date }) });
      }).then(function (res) {
        if (res.ok) return true;
        if (res.status === 404 || res.status === 400) return false;
        throw new Error('start ' + res.status);
      }).catch(function () {
        if (tries >= 4) { delete starts[key]; return false; }
        return new Promise(function (ok) { root.setTimeout(ok, 1000 * (tries + 1) * (tries + 1)); })
          .then(function () { return attempt(tries + 1); });
      });
    }
    starts[key] = attempt(0);
    return starts[key];
  };

  root.postScore = function (date, a, b, score, mode, room, gameId, proof) {
    var target = CONFIG.scoreEndpoint || CONFIG.endpoint;
    if (!target || !root.fetch) return;
    var acct = root.EntendreAccount;
    var requestId = newRequestId();
    var isDaily = mode === 'daily';

    function sendWithUser(user) {
      var uid = user ? user.uid : '';
      var handle = '';
      try { handle = (acct && acct.localHandle) ? acct.localHandle() : ''; } catch (e) { handle = ''; }
      var body = JSON.stringify({
        action: 'score', game_id: gameId || 'entendre', date: date, category_a: a, category_b: b,
        score: score, mode: mode, room_number: room || '', uid: uid, request_id: requestId,
        display_name: handle, proof: proof,
      });
      var tokenReady = (CONFIG.scoreEndpoint && user && user.getIdToken)
        ? user.getIdToken().catch(function () { return ''; })
        : Promise.resolve('');
      return tokenReady.then(function (token) {
        var headers = { 'Content-Type': 'text/plain;charset=utf-8' };
        if (token) headers.Authorization = 'Bearer ' + token;
        return root.fetch(target, { method: 'POST', headers: headers, body: body, keepalive: true }).then(function (res) {
          // Tell a guest which name their score went up under.
          if (isDaily && user && user.isAnonymous && token && res && res.ok && root.KageGuest) root.KageGuest.announce(handle);
          return res;
        });
      });
    }

    // Daily: ensure a Google or anonymous session so the score lands on the board.
    // Other modes: keep prior behavior (Google uid if present, else guest round).
    var ready = Promise.resolve(null);
    try {
      if (isDaily && acct && acct.ensurePlayer) ready = acct.ensurePlayer();
      else if (acct && acct.current) ready = Promise.resolve(acct.current());
    } catch (e) { ready = Promise.resolve(null); }
    // Resolves with the server's reply, or null if it never got there.
    // The start has to reach the server before the score does.
    var begun = starts[(gameId || 'entendre') + '|' + date] || Promise.resolve();
    return begun.then(function () { return ready; })
      .then(sendWithUser, function () { return sendWithUser(null); }).catch(function () { return null; });
  };

  // One popup per device: the random leaderboard name a guest was given.
  var NAMED_KEY = 'kagedaily_named';
  root.KageGuest = {
    announce: function (handle) {
      var doc = root.document;
      if (!handle || !doc || !doc.body) return;
      try {
        if (root.localStorage.getItem(NAMED_KEY)) return;
        root.localStorage.setItem(NAMED_KEY, '1');
      } catch (e) { /* private mode: show it anyway */ }
      var box = doc.createElement('div');
      box.setAttribute('role', 'status');
      box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));max-width:420px;margin:0 auto;z-index:60;background:#fbf1e0;color:#1a1408;border-radius:16px;padding:16px;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.5);font:16px/1.4 system-ui,sans-serif';
      var text = doc.createElement('p');
      text.style.cssText = 'margin:0 0 12px';
      text.appendChild(doc.createTextNode('You’re on today’s leaderboard as '));
      var name = doc.createElement('strong');
      name.textContent = handle;
      text.appendChild(name);
      var link = doc.createElement('a');
      link.href = '../leaderboard.html';
      link.textContent = 'See leaderboard or change name';
      link.style.cssText = 'display:block;margin-bottom:10px;color:#7a4a00;font-weight:700';
      var ok = doc.createElement('button');
      ok.type = 'button';
      ok.textContent = 'OK';
      ok.style.cssText = 'border:0;border-radius:999px;background:#1a1408;color:#fbf1e0;font:inherit;font-weight:700;padding:8px 34px';
      ok.onclick = function () { box.remove(); };
      box.appendChild(text); box.appendChild(link); box.appendChild(ok);
      doc.body.appendChild(box);
    }
  };

  function newRequestId() {
    var bytes = new Uint8Array(12);
    (root.crypto || window.crypto).getRandomValues(bytes);
    return Array.prototype.map.call(bytes, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }

  // Reads the stats for the results curve. Resolves with {n, mean, sd, beat}, or null if the read fails.
  // mode 'endless' reads the all-time endless curve for the pair; anything else reads today's daily curve.
  // gameId defaults to entendre. Pass another homepage game id for that game’s daily curve.
  root.scoreStats = function (date, a, b, score, mode, gameId) {
    if (!CONFIG.statsEnabled || !(CONFIG.statsEndpoint || CONFIG.endpoint) || !root.fetch) return Promise.resolve(null);
    if (mode === 'endless' && !CONFIG.statsEndpoint) return Promise.resolve(null); // the old sheet endpoint has no endless stats
    var q = '?action=stats&date=' + encodeURIComponent(date) + '&a=' + encodeURIComponent(a) +
      '&b=' + encodeURIComponent(b) + '&score=' + encodeURIComponent(score) +
      (mode === 'endless' ? '&mode=endless' : '') +
      (gameId && gameId !== 'entendre' ? '&game=' + encodeURIComponent(gameId) : '');
    return root.fetch((CONFIG.statsEndpoint || CONFIG.endpoint) + q)
      .then(function (r) { return r.json(); })
      .then(function (j) { return j && j.ok ? j : null; }, function () { return null; });
  };

  // Staircase: bump the day+category counter when a player accepts a word (once per device).
  root.recordStaircaseWord = function (date, category, word) {
    var target = CONFIG.staircaseWordEndpoint;
    if (!target || !root.fetch || !root.ReviewQueue) return Promise.resolve(null);
    var body = JSON.stringify({
      date: date, category: category, word: word, device: root.ReviewQueue.deviceId(),
    });
    return root.fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: body,
      keepalive: true,
    }).then(function (r) { return r.json(); }, function () { return null; })
      .then(function (j) { return j && j.ok ? j : null; });
  };

  // Staircase: read popularity counts for finish scoring.
  root.staircasePopularity = function (date, category) {
    var target = CONFIG.staircasePopularityEndpoint;
    if (!target || !root.fetch) return Promise.resolve(null);
    var q = '?date=' + encodeURIComponent(date) + '&category=' + encodeURIComponent(category);
    return root.fetch(target + q)
      .then(function (r) { return r.json(); })
      .then(function (j) { return j && j.ok ? j.counts || {} : null; }, function () { return null; });
  };

  root.ReviewQueue = createQueue({
    endpoint: CONFIG.endpoint,
    batchSize: CONFIG.batchSize,
    dailyCap: CONFIG.dailyCap,
    storage: root.localStorage,
    fetch: root.fetch ? root.fetch.bind(root) : null,
    now: function () { return Date.now(); },
    isBlocked: function (w) { return !!(root.EntendreRemote && root.EntendreRemote.blocked && root.EntendreRemote.blocked.has(w)); }
  });

  // Send what is queued when the player leaves or hides the page, so closing a tab does not lose words.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && root.ReviewQueue) root.ReviewQueue.flush();
  });
  root.addEventListener('pagehide', function () { if (root.ReviewQueue) root.ReviewQueue.flush(); });
})(typeof window !== 'undefined' ? window : globalThis);
