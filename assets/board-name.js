/* The leaderboard's name tag, its two popups (change name, sign in) and the three-card "?" guide. */
(function (root) {
  'use strict';
  var SEEN = 'kd_tutorial_leaderboard';
  var VALID = /^[A-Za-z0-9_-]{3,16}$/;
  var RULE = '3–16 letters, numbers, _ or -.';

  function message(error) {
    if (error === 'taken') return 'That name is taken. Try another.';
    if (error === 'bad handle') return 'That name isn’t allowed. Try another.';
    if (error === 'sign in') return 'Sign in to change your name.';
    return 'Couldn’t save. Try again.';
  }

  // The three cards. The name card reads differently for a guest.
  function cards(signed) {
    return [
      { title: 'Your name', text: 'Your name is auto-generated. ' + (signed ? 'Tap your name' : 'Sign in and tap your name') + ' at the top to change it.' },
      { title: 'Find yourself', text: 'The big box shows your rank. Your row has a gold border and “You”.' },
      { title: 'Switch games', text: 'Tap a tab to see each game. Tap ? any time to see this again.' },
    ];
  }

  function mount(reload) {
    var doc = root.document, acct = root.EntendreAccount;
    var tag = doc.getElementById('name-tag'), help = doc.getElementById('board-help');
    var name = '', boardName = '', rank = null, loaded = false, waiting = true;

    function el(t, cls, text) {
      var n = doc.createElement(t);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    }
    function signed() { return !!(acct && acct.current && acct.current()); }
    function shown() { return boardName || name; }
    function fill(node) {
      node.textContent = shown();
      if (!signed()) { node.appendChild(doc.createTextNode(' ')); node.appendChild(el('span', '', '(Guest)')); }
    }
    function draw() {
      tag.hidden = !(loaded && shown());
      if (!tag.hidden) fill(tag);
    }

    function popup(build) {
      var d = el('dialog', 'lb-pop');
      d.addEventListener('close', function () { d.remove(); });
      build(d, function () { d.close(); });
      doc.body.appendChild(d);
      d.showModal();
      return d;
    }
    function button(cls, text, onclick) {
      var b = el('button', cls, text);
      b.type = 'button';
      b.onclick = onclick;
      return b;
    }

    function editName() {
      popup(function (d, close) {
        var input = el('input'), error = el('p', 'lb-error');
        var was = shown();
        input.value = was;
        input.maxLength = 16;
        input.spellcheck = false;
        input.autocomplete = 'off';
        input.setAttribute('aria-label', 'Your leaderboard name');
        error.setAttribute('role', 'alert');
        var save = button('lb-go', 'Save', function () {
          save.disabled = true;
          acct.saveHandle(input.value).then(function (h) {
            name = boardName = h;
            draw();
            close();
            reload();
          }, function (e) {
            error.textContent = message(e && e.message);
            input.setAttribute('aria-invalid', 'true');
          });
        });
        input.oninput = function () {
          error.textContent = '';
          input.removeAttribute('aria-invalid');
          save.disabled = !VALID.test(input.value) || input.value === was;
        };
        input.onkeydown = function (e) { if (e.key === 'Enter' && !save.disabled) save.click(); };
        save.disabled = true;
        [el('h2', '', 'Edit your name'), input, error, el('p', '', RULE), save, button('lb-quiet', 'Cancel', close)]
          .forEach(function (n) { d.appendChild(n); });
      });
    }

    function askSignIn() {
      popup(function (d, close) {
        var error = el('p', 'lb-error');
        var go = button('lb-go', 'Sign in with Google', function () {
          error.textContent = '';
          acct.signIn().then(close, function (e) {
            if (!e || e.code !== 'auth/popup-closed-by-user') error.textContent = 'Couldn’t sign in. Try again.';
          });
        });
        [el('h2', '', 'Make this name yours'), el('p', '', 'You’re playing as'), el('span', 'lb-big', shown()),
          el('p', '', 'Sign in to pick your own name and save your scores to your account.'), error, go,
          button('lb-quiet', 'Keep this name for now', close)].forEach(function (n) { d.appendChild(n); });
      });
    }

    function picture(i) {
      var box = el('div', 'lb-pic');
      if (i === 0) {
        var chip = el('span', 'name-tag');
        fill(chip);
        box.appendChild(chip);
      } else if (i === 1) {
        var card = el('div', 'board-card board-myrank');
        card.appendChild(el('span', '', 'Your overall rank'));
        card.appendChild(el('b', '', '#' + (rank || 6)));
        var row = el('div', 'board-card board-mine'), line = el('span', 'board-line');
        line.appendChild(el('span', 'board-rank', String(rank || 6)));
        line.appendChild(el('span', 'board-name', shown()));
        line.appendChild(el('span', 'board-you-label', 'You'));
        row.appendChild(line);
        box.appendChild(card);
        box.appendChild(row);
      } else {
        var tabs = el('div', 'board-tabs');
        ['Overall', 'Staircase', 'Word Chain'].forEach(function (t, n) {
          var tab = el('span', 'board-tab', t);
          tab.style.display = 'flex';
          tab.style.alignItems = 'center';
          tab.setAttribute('aria-selected', String(n === 0));
          tabs.appendChild(tab);
        });
        box.appendChild(tabs);
      }
      return box;
    }

    function guide() {
      var list = cards(signed()), at = 0;
      popup(function (d, close) {
        var title = el('h2'), slot = el('div'), text = el('p', 'lb-text');
        var nav = el('div', 'lb-nav'), dots = el('span', 'lb-dots');
        var prev = button('', '‹', function () { show(at - 1); });
        var next = button('', '›', function () { show(at + 1); });
        var go = button('lb-go', 'Next', function () { if (at === list.length - 1) close(); else show(at + 1); });
        prev.setAttribute('aria-label', 'Previous');
        next.setAttribute('aria-label', 'Next card');
        function show(i) {
          at = Math.max(0, Math.min(list.length - 1, i));
          title.textContent = list[at].title;
          text.textContent = list[at].text;
          slot.textContent = '';
          slot.appendChild(picture(at));
          prev.disabled = at === 0;
          next.disabled = at === list.length - 1;
          go.textContent = next.disabled ? 'Got it' : 'Next';
          dots.textContent = '';
          list.forEach(function (_, n) { dots.appendChild(el('i', n === at ? 'on' : '')); });
        }
        go.autofocus = true;
        nav.appendChild(prev); nav.appendChild(dots); nav.appendChild(next);
        [title, slot, text, nav, go].forEach(function (n) { d.appendChild(n); });
        show(0);
      });
    }

    // Once for everyone, after the name is known.
    function firstVisit() {
      if (!waiting || !loaded || !shown() || root.__noTutorial) return;
      try {
        if (root.localStorage.getItem(SEEN)) return;
        root.localStorage.setItem(SEEN, '1');
      } catch (e) { return; }
      waiting = false;
      guide();
    }

    tag.onclick = function () { if (signed()) editName(); else askSignIn(); };
    help.onclick = guide;

    return {
      // Called when the sign-in state changes.
      refresh: function () {
        if (!acct || !acct.loadHandle) return;
        loaded = false;
        boardName = '';
        var ready = acct.ready ? acct.ready() : Promise.resolve();
        ready.then(function () { return acct.loadHandle(); }, function () { return acct.localHandle(); })
          .then(function (h) { name = h || ''; loaded = true; draw(); firstVisit(); });
      },
      // Called with the player's own row each time the board is drawn.
      board: function (me) {
        boardName = (me && me.name) || '';
        if (me && me.rank != null) rank = me.rank;
        draw();
        firstVisit();
      },
    };
  }

  var api = { mount: mount, cards: cards, message: message };
  root.KDBoardName = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
