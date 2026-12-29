/* The How to play popup as pages: screenshots with numbered arrows and a scoring page.
 * Builds on each game's own #howto dialog, and opens it by itself on a player's first visit. */
(function (root) {
  'use strict';
  var GUIDES = {
    'word-chain': [
      { title: 'Start', img: 'word-chain-1', steps: ['Today’s theme. Words in it count double. A point a letter, 3 extra for an uncommon word, 100 at most.', 'Play starts a one-minute round. Your first word starts with the day’s letter.', 'Practice uses another letter and theme. Nothing is saved.'] },
      { title: 'Build the chain', img: 'word-chain-2', steps: ['Each word starts with the last letter of the one before.', 'A ⭐ marks a theme word.', 'The next letter you need.', 'Type a word, then Enter. Finish ends early.'] },
      { title: 'Scoring', lines: ['Total letters × the longest word’s length.', 'Plus, for each word: 2 per letter past five, 3 if uncommon or 6 if rare, and 5 if it starts with the day’s letter (after your first).', 'A theme word’s letters and bonuses count twice.', 'Example: apple, eagle, engine is 16 letters × 6 = 96, plus 2 for engine = 98. With an animal theme, eagle adds 30 more: 128.'] },
    ],
    staircase: [
      { title: 'Climb the steps', img: 'staircase-1', steps: ['Today’s category. Every word must belong to it.', 'What that step scored or is worth: 8, or 10 for an uncommon word. 100 at most.', 'Each step takes one word of its length. Gold means an uncommon word.', 'Type a word, then Enter. Steps can be filled in any order.'] },
      { title: 'Scoring', lines: ['Each filled step: 10 points plus the number of letters.', 'An uncommon word earns 5 more.', 'You have one minute.'] },
    ],
    madehere: [
      { title: 'Drop your pin', img: 'madehere-1', steps: ['The product. Where is it made?', 'Drag to turn the globe, pinch to zoom, tap to drop your pin.', 'Lock in when you’re happy.'] },
      { title: 'See how close', img: 'madehere-2', steps: ['Your distance from the nearest valid site.', 'Points for this product: up to 20. The right continent or landing within 400 km helps, and a pin within 25 km gets all 20. Five products, 100 at most.'] },
    ],
    'which-first': [
      { title: 'Pick the earlier one', img: 'which-first-1', steps: ['Today’s theme.', 'Two pictures with their names. Tap the one that came first.', 'One wrong pick ends the run.'] },
      { title: 'One bonus', img: 'which-first-2', steps: ['Asked once, on your last pair, before the years show.', 'Guess the number of years between them.', 'Each right pair: 35 points. Right gap: 25 more. 200 in all.'] },
    ],
    orderup: [
      { title: 'Place the block', img: 'orderup-1', steps: ['Drag the new block to where it belongs, highest on top.', 'Or move it with the arrows.', 'Press Place it.', 'What the next correct block is worth.'] },
      { title: 'Right and wrong', img: 'orderup-2', steps: ['Red: a miss. Miss your very first block of a topic and you still carry on, with no points for it.', 'Green: in its right place. After that first block, a miss ends the topic.', 'Blocks 1 to 10 earn 2 points, 11 to 20 earn 3: 50 a topic, 100 a day.'] },
    ],
  };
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

  var api = { GUIDES: GUIDES, gameFromPath: gameFromPath, isNewPlayer: isNewPlayer };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  function el(tag, cls, text) {
    var n = root.document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function mount() {
    var doc = root.document;
    var box = doc.getElementById('howto');
    var game = gameFromPath(root.location.pathname);
    if (!box || !GUIDES[game]) return;
    var form = box.querySelector('form');
    var pages = GUIDES[game].map(function (p) {
      var s = el('section', 'tut-page');
      s.appendChild(el('h3', '', p.title));
      if (p.img) {
        var img = el('img', 'tut-shot');
        img.src = '../assets/tutorial/' + p.img + '.webp';
        img.alt = 'Game screen with numbered arrows';
        img.width = 500; img.height = 813; img.loading = 'lazy';
        s.appendChild(img);
      }
      var list = el(p.img ? 'ol' : 'ul', 'tut-list');
      (p.steps || p.lines).forEach(function (t) { list.appendChild(el('li', '', t)); });
      s.appendChild(list);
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
    show(0);

    prev.onclick = function () { show(at - 1); };
    next.onclick = function () { show(at + 1); };
    box.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') show(at - 1);
      if (e.key === 'ArrowRight') show(at + 1);
    });
    var x = null, y = null;
    box.addEventListener('touchstart', function (e) { x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true });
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
