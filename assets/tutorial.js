/* The How to play popup as pages: each game screen with notes over it, the same screen clean, then scoring.
 * Builds on each game's own #howto dialog, and opens it by itself on a player's first visit. */
(function (root) {
  'use strict';
  // Positions are on the 375 x 667 screen each picture was taken from (its top 57px are cut off).
  // at: the spot being explained [left, top, right, bottom]. Its note sits right against that spot, on the
  // side given, spanning x (and centred on y for a note to the left or right).
  function n(at, side, x, text, y) { return { at: at, side: side, x: x, text: text, y: y }; }
  // First the start buttons, then each game picture twice: with its notes, then on its own. Scoring is last.
  var GUIDES = {
    'word-chain': [
      { img: 'word-chain-start', once: true, notes: [
        n([34, 253, 341, 301], 'below', [42, 333], 'A one-minute round, starting with the day’s letter.'),
        n([34, 353, 341, 401], 'below', [42, 333], 'Practice first. Nothing is saved.'),
        n([34, 453, 341, 501], 'below', [42, 333], 'Play the same round with friends.'),
        n([34, 553, 341, 601], 'below', [42, 333], 'Back to all the games.')] },
      { img: 'word-chain-2', notes: [
        n([8, 118, 367, 180], 'below', [75, 300], 'Today’s theme. Words in it count double.'),
        n([82, 300, 97, 328], 'right', [110, 282], 'Each word starts with the last letter of the one before.', 313),
        n([310, 348, 334, 374], 'below', [228, 368], 'A ⭐ marks a theme word.'),
        n([176, 448, 214, 488], 'left', [4, 168], 'The next letter you need.', 462),
        n([16, 559, 359, 607], 'above', [20, 350], 'Type a word, then Enter. Finish ends early.')] },
      { title: 'Scoring', sub: 'Longer words, more points.', examples: [
        { label: 'One point a letter', word: 'apple', points: 5 },
        { label: '⭐ Theme word: its letters count twice', word: 'eagle ⭐', points: 10 },
        { label: 'Uncommon word: 3 extra', word: 'egret ⭐', points: 13 }], foot: 'One minute. 100 at most.' },
    ],
    staircase: [
      { img: 'staircase-start', once: true, notes: [
        n([34, 220, 341, 268], 'below', [42, 333], 'Today’s scored round. One go a day.'),
        n([34, 320, 341, 368], 'below', [42, 333], 'Practice first. Nothing is saved.'),
        n([34, 420, 341, 468], 'below', [42, 333], 'Play the same round with friends.'),
        n([34, 520, 341, 568], 'below', [42, 333], 'Back to all the games.')] },
      { img: 'staircase-1', notes: [
        n([132, 138, 243, 184], 'right', [252, 370], 'Today’s category. Every word must belong to it.', 161),
        n([14, 233, 361, 404], 'below', [15, 362], 'Start at any length and jump between lengths in any order. One word each.'),
        n([16, 559, 299, 607], 'above', [20, 300], 'Type a word, then Enter.')] },
      { title: 'Scoring', sub: 'Every step pays. Rare words pay more.', examples: [
        { label: 'A word on any step', tiles: 'MANGO', points: 8 },
        { label: 'An uncommon word turns gold', tiles: 'KUMQUAT', gold: true, points: 10 }], foot: 'One minute. 100 at most.' },
    ],
    madehere: [
      { img: 'madehere-start', once: true, notes: [
        n([26, 191, 349, 239], 'below', [42, 333], 'Today’s scored round. One go a day.'),
        n([26, 291, 349, 339], 'below', [42, 333], 'Practice first. Nothing is saved.'),
        n([26, 391, 349, 439], 'below', [42, 333], 'Play the same round with friends.'),
        n([26, 491, 349, 539], 'below', [42, 333], 'Back to all the games.')] },
      { img: 'madehere-1', notes: [
        n([22, 72, 353, 138], 'below', [30, 300], 'The product you’re guessing. Where is it made?'),
        n([60, 385, 315, 460], 'below', [60, 315], 'Drag to turn the globe. Pinch to zoom.'),
        n([207, 303, 243, 353], 'left', [40, 196], 'Press to drop your pin.', 328),
        n([192, 609, 342, 653], 'above', [130, 355], 'Lock in when you’re happy.')] },
      { img: 'madehere-2', notes: [
        n([52, 206, 324, 226], 'above', [60, 315], 'Your distance from the nearest valid site.'),
        n([166, 228, 210, 252], 'below', [90, 285], 'Points for this product.')] },
      { title: 'Scoring', lines: ['Each product: up to 20 points.', 'The right continent, or landing within 400 km, helps.', 'A pin within 25 km gets all 20.', 'Five products, 100 at most.'] },
    ],
    'which-first': [
      { img: 'which-first-1', notes: [
        n([140, 118, 236, 134], 'left', [8, 132], 'Today’s theme.', 118),
        n([12, 143, 363, 337], 'below', [60, 315], 'Two pictures with their names. Tap the one that came first.'),
        n([332, 62, 366, 92], 'below', [243, 373], 'Your score. A wrong pick ends it.')] },
      { img: 'which-first-2', notes: [
        n([12, 398, 363, 447], 'below', [50, 325], 'Asked once, on your last pair: guess the number of years between them.')] },
      { title: 'Scoring', lines: ['Each right pair: 15 points.', 'The right years apart: 25 more.', '100 in all.'] },
    ],
    orderup: [
      { img: 'orderup-start', once: true, notes: [
        n([30, 239, 345, 287], 'below', [42, 333], 'Today’s scored round. One go a day.'),
        n([30, 339, 345, 387], 'below', [42, 333], 'Practice first. Nothing is saved.'),
        n([30, 439, 345, 487], 'below', [42, 333], 'Play the same round with friends.'),
        n([30, 539, 345, 587], 'below', [42, 333], 'Back to all the games.')] },
      { img: 'orderup-1', notes: [
        n([16, 86, 181, 112], 'below', [10, 200], 'Today’s topic: what you’re ranking.'),
        n([272, 63, 363, 85], 'below', [220, 372], 'Your 5 lives. A miss costs one.'),
        n([41, 375, 364, 445], 'above', [10, 242], 'Drag the new block to where it belongs, highest on top.'),
        n([264, 386, 351, 428], 'above', [250, 372], 'Or move it with the arrows.'),
        n([16, 499, 359, 557], 'below', [110, 265], 'Press Place it.'),
        n([44, 470, 181, 492], 'right', [192, 370], 'What the next correct block is worth.', 481)] },
      { img: 'orderup-2', notes: [
        n([10, 131, 175, 169], 'below', [15, 300], 'Streak: 3 right in a row wins a life back.'),
        n([46, 310, 359, 362], 'above', [40, 335], 'Red: a miss costs a life. The block moves to its correct spot and you carry on.'),
        n([46, 371, 359, 423], 'below', [40, 335], 'Green: in its right place.')] },
      { title: 'Scoring', lines: ['Blocks 1 to 5: 2 points each.', 'Blocks 6 to 10: 4 points each.', 'Blocks 11 to 15: 6 points each.', 'Blocks 16 to 20: 8 points each.', 'A miss scores 0. 100 in all.', '5 lives. 3 right in a row earns one back, up to 5.'] },
    ],
  };

  function pct(v) { return Math.round(v * 1000) / 1000 + '%'; }

  // Where a note's card goes, as CSS on the picture, and where its pointer sits along the card's edge.
  function place(note) {
    var at = note.at, left = note.x[0], right = note.x[1], gap = 9;
    var css = { left: pct(left / 3.75), width: pct((right - left) / 3.75) };
    if (note.side === 'below') css.top = pct((at[3] + gap - 57) / 6.1);
    else if (note.side === 'above') css.bottom = pct((667 - at[1] + gap) / 6.1);
    else css.top = pct((note.y - 57) / 6.1);
    var along = ((at[0] + at[2]) / 2 - left) / (right - left) * 100;
    return { css: css, along: pct(Math.max(8, Math.min(92, along))) };
  }

  // The dimming over the picture, with a clear window over every spot being explained.
  function shade(notes) {
    var d = 'M0 0H375V610H0Z';
    notes.forEach(function (note) {
      [note.at].concat(note.also || []).forEach(function (b) {
        d += 'M' + (b[0] - 3) + ' ' + (b[1] - 60) + 'H' + (b[2] + 3) + 'V' + (b[3] - 54) + 'H' + (b[0] - 3) + 'Z';
      });
    });
    return d;
  }

  // One entry per page: a picture with notes, the same picture clean, then any text page.
  function pagesFor(game) {
    var out = [];
    (GUIDES[game] || []).forEach(function (p) {
      if (!p.img) { out.push(p); return; }
      out.push(p);
      // The start screen is spread out to fit its notes, so it has no clean copy.
      if (!p.once) out.push({ img: p.img, clean: true });
    });
    return out;
  }
  var SEEN = 'kd_tutorial_';
  var GAME_KEYS = { 'word-chain': 'word_chain_', staircase: 'staircase_', madehere: 'madehere_', orderup: 'orderup_', 'which-first': 'which_first_' };

  function gameFromPath(path) {
    var m = /\/(word-chain|staircase|madehere|orderup|which-first)\//.exec(String(path || ''));
    return m ? m[1] : '';
  }

  // Only for someone who has nothing saved for this game, and not on top of a room invite.
  function isNewPlayer(game, storage, search) {
    if (/[?&]room=/.test(search || '')) return false;
    try {
      if (storage.getItem(SEEN + game)) return false;
      for (var i = 0; i < storage.length; i++) {
        if (String(storage.key(i)).indexOf(GAME_KEYS[game]) === 0) return false;
      }
    } catch (e) { return false; } // no storage: it would open on every visit
    return true;
  }

  var api = { GUIDES: GUIDES, pagesFor: pagesFor, place: place, gameFromPath: gameFromPath, isNewPlayer: isNewPlayer };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  function el(tag, cls, text) {
    var n = root.document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  // The scoring page as worked examples: each word the way it looks in the game, and what it pays.
  function examples(p) {
    var card = el('div', 'tut-examples');
    p.examples.forEach(function (x) {
      card.appendChild(el('p', 'tut-ex-label', x.label));
      var row = el('div', 'tut-ex-row');
      if (x.tiles) {
        var tiles = el('span', 'tut-tiles' + (x.gold ? ' gold' : ''));
        x.tiles.split('').forEach(function (c) { tiles.appendChild(el('i', '', c)); });
        row.appendChild(tiles);
      } else row.appendChild(el('b', 'tut-word', x.word));
      row.appendChild(el('span', 'tut-ex-points', '+' + x.points));
      card.appendChild(row);
    });
    card.appendChild(el('p', 'tut-ex-foot', p.foot));
    return card;
  }

  function mount() {
    var doc = root.document;
    var box = doc.getElementById('howto');
    var game = gameFromPath(root.location.pathname);
    if (!box || !GUIDES[game]) return;
    var form = box.querySelector('form');
    var pages = pagesFor(game).map(function (p) {
      var s = el('section', 'tut-page');
      if (!p.img) {
        s.className += ' tut-text';
        s.appendChild(el('h3', '', p.title));
        if (p.examples) { s.appendChild(el('p', 'tut-sub', p.sub)); s.appendChild(examples(p)); return s; }
        var list = el('ul', 'tut-list');
        p.lines.forEach(function (t) { list.appendChild(el('li', '', t)); });
        s.appendChild(list);
        return s;
      }
      var shot = el('div', 'tut-frame');
      var img = el('img', 'tut-shot');
      img.src = '../assets/tutorial/' + p.img + '.webp';
      img.alt = p.clean ? 'The game screen' : 'The game screen with numbered notes';
      img.width = 500; img.height = 813; img.loading = 'lazy';
      shot.appendChild(img);
      if (!p.clean) {
        var NS = 'http://www.w3.org/2000/svg';
        var svg = root.document.createElementNS(NS, 'svg');
        svg.setAttribute('class', 'tut-shade');
        svg.setAttribute('viewBox', '0 0 375 610');
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('aria-hidden', 'true');
        var path = root.document.createElementNS(NS, 'path');
        path.setAttribute('d', shade(p.notes));
        path.setAttribute('fill-rule', 'evenodd');
        svg.appendChild(path);
        shot.appendChild(svg);
        p.notes.forEach(function (note) {
          [note.at].concat(note.also || []).forEach(function (b) {
            var ring = el('span', 'tut-ring');
            ring.style.left = pct((b[0] - 3) / 3.75);
            ring.style.top = pct((b[1] - 60) / 6.1);
            ring.style.width = pct((b[2] - b[0] + 6) / 3.75);
            ring.style.height = pct((b[3] - b[1] + 6) / 6.1);
            shot.appendChild(ring);
          });
        });
        var list2 = el('ol', 'tut-notes');
        p.notes.forEach(function (note) {
          var li = el('li', 'tut-' + note.side, note.text);
          var where = place(note);
          Object.keys(where.css).forEach(function (k) { li.style[k] = where.css[k]; });
          li.style.setProperty('--along', where.along);
          list2.appendChild(li);
        });
        shot.appendChild(list2);
      }
      s.appendChild(shot);
      return s;
    });
    if (form && !/[?&]practice=1/.test(root.location.search)) {
      var practise = el('button', 'tut-practice', 'Practice');
      practise.type = 'button';
      practise.setAttribute('data-practice', '');
      form.insertBefore(practise, form.firstChild);
      form.classList.add('tut-actions');
    }

    var nav = el('div', 'tut-nav');
    var prev = el('button', 'tut-arrow', '‹');
    var next = el('button', 'tut-arrow', '›');
    var count = el('span', 'tut-count');
    prev.type = next.type = 'button';
    prev.setAttribute('aria-label', 'Previous page');
    next.setAttribute('aria-label', 'Next page');
    count.setAttribute('aria-live', 'polite');
    nav.appendChild(prev); nav.appendChild(count); nav.appendChild(next);

    var at = 0;
    function show(i) {
      at = Math.max(0, Math.min(pages.length - 1, i));
      pages.forEach(function (p, n) { p.hidden = n !== at; });
      prev.disabled = at === 0;
      next.disabled = at === pages.length - 1;
      count.textContent = (at + 1) + ' of ' + pages.length;
      pages[at].scrollTop = 0;
      box.scrollTop = 0;
    }
    pages.forEach(function (p) { box.insertBefore(p, form); });
    box.insertBefore(nav, form);
    box.classList.add('tut');
    var done = form && form.querySelector('button:not(.tut-practice)');
    if (done) done.textContent = 'Play';
    show(0);

    prev.onclick = function () { show(at - 1); };
    next.onclick = function () { show(at + 1); };
    box.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') show(at - 1);
      if (e.key === 'ArrowRight') show(at + 1);
    });
    var x = null, y = null;
    // Only a one-finger swipe on an unzoomed page turns it: a pinch, or a drag around a zoomed page, does not.
    var zoomed = function () { return !!(root.visualViewport && root.visualViewport.scale > 1.01); };
    box.addEventListener('touchstart', function (e) {
      if (e.touches.length > 1 || zoomed()) { x = null; return; }
      x = e.touches[0].clientX; y = e.touches[0].clientY;
    }, { passive: true });
    box.addEventListener('touchcancel', function () { x = null; }, { passive: true });
    box.addEventListener('touchend', function (e) {
      if (x === null) return;
      var dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
      x = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) show(at + (dx < 0 ? 1 : -1));
    }, { passive: true });
    box.addEventListener('close', function () { show(0); });

    var storage;
    try { storage = root.localStorage; } catch (e) { return; }
    if (root.__noTutorial || !box.showModal || box.open || !isNewPlayer(game, storage, root.location.search)) return;
    var touched = false;
    var note = function () { touched = true; };
    function seen() { try { storage.setItem(SEEN + game, '1'); return true; } catch (e) { return false; } }
    function open() {
      doc.removeEventListener('pointerdown', note, true);
      doc.removeEventListener('keydown', note, true);
      // Never over a round the player has already started.
      if (!touched && !box.open && seen()) box.showModal();
    }
    var acct = root.EntendreAccount;
    if (!acct || !acct.ready || !acct.init()) { open(); return; }
    doc.addEventListener('pointerdown', note, true);
    doc.addEventListener('keydown', note, true);
    // A signed-in player who has played this game on another device goes straight to the start screen.
    acct.ready().then(function () { return acct.current() ? acct.loadScores(game) : null; }).then(function (scores) {
      if (scores && Object.keys(scores).length) seen(); else open();
    }, open);
  }

  // Runs before the game's own script, which may save something for a first-time player.
  mount();
})(typeof window !== 'undefined' ? window : globalThis);
