/* Friends on the homepage: the ranking with streaks, and requests in the notification sheet. */
(function (root) {
  'use strict';
  var VIEWS = [
    { id: 'all', name: 'All games' }, { id: 'staircase', name: 'Staircase' }, { id: 'word-chain', name: 'Chain' },
    { id: 'madehere', name: 'MadeHere' }, { id: 'orderup', name: 'OrderUp' }
  ];

  // One view's ranking: today's score, highest first; whoever hasn't played sits at the bottom without a place.
  function ranking(people, view) {
    var rows = people.map(function (p) {
      var score = view === 'all' ? p.overall : (p.points || {})[view];
      return {
        id: p.id, me: p.me, name: p.name,
        score: typeof score === 'number' ? score : null,
        streak: (p.streaks || {})[view] || 0,
        played: Object.keys(p.points || {}).length
      };
    }).sort(function (a, b) {
      return (b.score == null ? -1 : b.score) - (a.score == null ? -1 : a.score) || a.name.localeCompare(b.name);
    });
    var place = 0;
    rows.forEach(function (r, i) {
      if (r.score == null) { r.rank = null; return; }
      if (!i || r.score !== rows[i - 1].score) place = i + 1;
      r.rank = place;
    });
    return rows;
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { ranking: ranking }; return; }

  var doc = root.document;
  var data = { people: [], requests: [] };
  var view = 'all';
  var box = null;
  var state = 'loading'; // loading | ok | failed

  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // A guest who has never played has no account yet, so has no friends to fetch.
  function call(body) {
    var acct = root.EntendreAccount;
    if (!acct || !acct.ready) return Promise.reject(new Error('no account'));
    return acct.ready().then(function () {
      var u = acct.session();
      if (!u) return { ok: true, people: [], requests: [] };
      return u.getIdToken().then(function (token) {
        var opts = { headers: { Authorization: 'Bearer ' + token } };
        if (body) { opts.method = 'POST'; opts.body = JSON.stringify(body); }
        return root.fetch('/api/friends', opts).then(function (r) { if (!r.ok) throw new Error('friends ' + r.status); return r.json(); });
      });
    });
  }

  function load() {
    return call().then(function (out) {
      data = { people: out.people || [], requests: out.requests || [] };
      state = 'ok';
      draw();
    }, function () { state = 'failed'; draw(); });
  }

  function draw() {
    if (!box) return;
    box.textContent = '';
    var others = data.people.filter(function (p) { return !p.me; });
    if (!others.length) {
      box.appendChild(el('p', 'empty', state === 'loading' ? 'Loading your friends…'
        : state === 'failed' ? 'Couldn’t load your friends. Check your connection and open this again.'
          : 'No friends yet. Play a private room together, then tap Add friend next to their name.'));
      return;
    }
    var tabs = el('div', 'ftabs');
    tabs.setAttribute('role', 'tablist');
    VIEWS.forEach(function (v) {
      var b = el('button', '', v.name);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(view === v.id));
      b.onclick = function () { view = v.id; draw(); };
      tabs.appendChild(b);
    });
    box.appendChild(tabs);
    var head = el('div', 'fhead');
    head.appendChild(el('span', '', 'Rank among friends, today'));
    head.appendChild(el('span', 'fl', 'Streak'));
    head.appendChild(el('span', 'sc', 'Score'));
    box.appendChild(head);
    ranking(data.people, view).forEach(function (r) {
      var row = el(r.me ? 'div' : 'button', 'friend' + (r.me ? ' me' : ''));
      row.appendChild(el('span', 'rk', r.rank ? String(r.rank) : '–'));
      var who = el('div', 'who');
      who.appendChild(el('strong', '', (r.rank === 1 ? '\u{1F451} ' : '') + (r.me ? 'You' : r.name)));
      who.appendChild(el('span', '', r.score == null ? 'Not played yet' : view === 'all' ? r.played + ' of 4 played' : 'Played'));
      row.appendChild(who);
      var fl = el('span', 'fl');
      if (r.streak && root.KDRewards) fl.innerHTML = root.KDRewards.flame(r.streak, 22);
      else fl.textContent = '0';
      row.appendChild(fl);
      row.appendChild(el('b', 'sc', r.score == null ? '—' : String(r.score)));
      if (!r.me) {
        row.type = 'button';
        row.onclick = function () {
          var next = row.nextSibling;
          if (next && next.className === 'remove') { next.remove(); return; }
          var rm = el('button', 'remove', 'Remove ' + r.name + ' from friends');
          rm.type = 'button';
          rm.onclick = function () {
            rm.disabled = true;
            call({ action: 'remove', id: r.id }).then(load, function () { rm.disabled = false; rm.textContent = 'Couldn’t remove. Try again.'; });
          };
          row.after(rm);
        };
      }
      box.appendChild(row);
    });
  }

  function show(target) {
    box = target;
    draw();
    load();
  }

  // Friend requests at the top of the notification sheet. Decline on the left, Accept on the right.
  function inbox(target, changed) {
    data.requests.forEach(function (r) {
      var note = el('div', 'note');
      note.appendChild(el('span', 'mark', r.name.charAt(0).toUpperCase()));
      var words = el('div', 'words');
      words.appendChild(el('strong', '', r.name + ' wants to be friends'));
      var choice = el('div', 'choice');
      [['decline', 'Decline', 'no'], ['accept', 'Accept', 'btn']].forEach(function (c) {
        var b = el('button', c[2], c[1]);
        b.type = 'button';
        b.onclick = function () {
          Array.prototype.forEach.call(choice.children, function (n) { n.disabled = true; });
          call({ action: c[0], from: r.id }).then(load).then(changed, function () {
            words.appendChild(el('span', '', 'Couldn’t save. Try again.'));
            Array.prototype.forEach.call(choice.children, function (n) { n.disabled = false; });
          });
        };
        choice.appendChild(b);
      });
      words.appendChild(choice);
      note.appendChild(words);
      note.appendChild(el('span', 'unread'));
      target.appendChild(note);
    });
  }

  root.KageFriends = { load: load, show: show, inbox: inbox, ranking: ranking, requests: function () { return data.requests; } };
})(typeof window !== 'undefined' ? window : globalThis);
