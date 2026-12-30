/* After a daily game is saved: a short congratulation if the score is in today's top three of real players
 * (MadeHere also for the day's closest single pin). One look at the board, once per game per day. */
(function (root) {
  'use strict';
  var NAMES = { staircase: 'Staircase', 'word-chain': 'Word Chain', madehere: 'MadeHere', orderup: 'OrderUp' };
  var PLACE = { 1: ['\u{1F947}', '1st'], 2: ['\u{1F948}', '2nd'], 3: ['\u{1F949}', '3rd'] };

  function lines(game, p) {
    var out = [];
    if (p && PLACE[p.place]) out.push([PLACE[p.place][0], PLACE[p.place][1] + ' in ' + NAMES[game] + ' today']);
    if (p && p.pin_place === 1) out.push(['\u{1F4CD}', 'Closest pin today, ' + Math.round(p.pin_km * 10) / 10 + ' km away']);
    return out;
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { lines: lines }; return; }

  function show(found, game) {
    var doc = root.document;
    var box = doc.createElement('dialog');
    box.className = 'kd-podium';
    box.setAttribute('aria-labelledby', 'kd-podium-title');
    box.style.cssText = 'width:min(320px,calc(100vw - 32px));box-sizing:border-box;padding:20px 18px;border:0;border-bottom:6px solid #c8303a;border-radius:18px;background:#f3ead8;color:#241d14;text-align:center;font-family:Outfit,system-ui,sans-serif';
    var x = doc.createElement('button');
    x.type = 'button';
    x.textContent = '\u2715';
    x.setAttribute('aria-label', 'Close');
    x.style.cssText = 'position:absolute;top:8px;right:8px;width:44px;height:44px;padding:0;border:0;border-radius:50%;background:#e8ddc8;color:#241d14;font:700 18px system-ui,sans-serif;cursor:pointer';
    x.onclick = function () { box.close(); };
    box.appendChild(x);
    function add(tag, css, text) {
      var n = doc.createElement(tag);
      n.style.cssText = css;
      n.textContent = text;
      box.appendChild(n);
      return n;
    }
    add('h2', 'margin:0 0 10px;padding:0 40px;font-size:24px;color:#241d14', found.length === 1 && /^Closest pin/.test(found[0][1]) ? 'Closest pin!' : 'Top three!').id = 'kd-podium-title';
    found.forEach(function (l) {
      add('p', 'margin:6px 0;font-size:44px;line-height:1', l[0]);
      add('p', 'margin:0 0 10px;font-size:17px;font-weight:700;color:#241d14', l[1]);
    });
    var go = add('button', 'width:100%;padding:12px;border:0;border-radius:12px;background:#c8303a;color:#f3ead8;font:700 16px Outfit,system-ui,sans-serif;cursor:pointer', 'See the leaderboard');
    go.type = 'button';
    go.onclick = function () { root.location.href = '../leaderboard.html?view=' + encodeURIComponent(game || 'overall'); };
    box.addEventListener('close', function () { box.remove(); });
    doc.body.appendChild(box);
    box.showModal();
  }

  var asked = {};
  function check(game, date) {
    var key = 'kd_podium_' + game;
    var acct = root.EntendreAccount;
    var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
    if (date && date !== today) return;
    try { if (root.localStorage.getItem(key) === today) return; } catch (e) { /* storage blocked */ }
    if (asked[game] === today || !acct || !acct.ensurePlayer || !root.fetch) return;
    asked[game] = today;
    acct.ensurePlayer().then(function (user) { return user.getIdToken(); }).then(function (token) {
      return root.fetch('/api/leaderboard?podium=1&view=' + game + '&date=' + today, { headers: { Authorization: 'Bearer ' + token } });
    }).then(function (res) { return res.ok ? res.json() : null; }).then(function (data) {
      var found = lines(game, data && data.podium);
      if (!found.length || typeof root.HTMLDialogElement !== 'function') return;
      try { root.localStorage.setItem(key, today); } catch (e) { /* shown anyway */ }
      show(found, game);
    }).catch(function () { /* the results are already on screen */ });
  }

  root.KDPodium = { check: check, show: show, lines: lines };
})(typeof window !== 'undefined' ? window : globalThis);
