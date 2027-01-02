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
    function add(tag, cls, text, into) {
      var n = doc.createElement(tag);
      n.className = cls;
      n.textContent = text;
      (into || box).appendChild(n);
      return n;
    }
    var head = add('div', 'nd-head', '');
    add('span', '', found.length === 1 && /^Closest pin/.test(found[0][1]) ? 'Closest pin!' : 'Top three!', head).id = 'kd-podium-title';
    add('em', '', 'Kage Daily', head);
    found.forEach(function (l) {
      add('p', 'nd-medal', l[0]);
      add('p', 'nd-line', l[1]);
    });
    var go = add('button', '', 'See the leaderboard');
    go.type = 'button';
    go.onclick = function () { root.location.href = '/leaderboard?view=' + encodeURIComponent(game || 'overall'); };
    var x = add('button', 'nd-shut', 'Close');
    x.type = 'button';
    x.onclick = function () { box.close(); };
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
