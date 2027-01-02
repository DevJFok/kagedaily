/* The How to play popup as pages: each game screen with notes over it, the same screen clean, then scoring.
 * Builds on each game's own #howto dialog, and a player's first visit gets one short page instead. */
(function (root) {
  'use strict';
  // Positions are on the 375 x 667 screen each picture was taken from (its top 57px are cut off).
  // at: the spot being explained [left, top, right, bottom]. Its note sits right against that spot, on the
  // side given, spanning x (and centred on y for a note to the left or right).
  function n(at, side, x, text, y) { return { at: at, side: side, x: x, text: text, y: y }; }
  // The start screen: its four buttons numbered, two notes above them and two below, joined by solid lines.
  function startPage(img, left, right, tops) {
    var words = [['Play today’s puzzle', 'Your score goes on the leaderboard.'], ['Practice', 'Infinite practice. Scores aren’t submitted.'],
      ['Room', 'Play with friends.'], ['Back home', 'Return to homepage.']];
    return { img: img, once: true, start: true, notes: words.map(function (w, i) {
      return { at: [left, tops[i], right, tops[i] + 48], title: w[0], text: w[1], side: i < 2 ? 'above' : 'below', x: i % 2 ? [196, 356] : [19, 179] };
    }) };
  }
  // First the start buttons, then each game picture twice: with its notes, then on its own. Scoring is last.
  var GUIDES = {
    'word-chain': [
      startPage('word-chain-start', 34, 341, [316, 374, 432, 490]),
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
      startPage('staircase-start', 34, 341, [283, 341, 399, 457]),
      { img: 'staircase-1', notes: [
        n([132, 138, 243, 184], 'right', [252, 370], 'Today’s category. Every word must belong to it.', 161),
        n([14, 233, 361, 404], 'below', [15, 362], 'Start at any length and jump between lengths in any order. One word each.'),
        n([16, 559, 299, 607], 'above', [20, 300], 'Type a word, then Enter.')] },
      { title: 'Scoring', sub: 'Every step pays. Rare words pay more.', examples: [
        { label: 'A word on any step', tiles: 'MANGO', points: 8 },
        { label: 'An uncommon word turns gold', tiles: 'KUMQUAT', gold: true, points: 10 }], foot: 'One minute. 100 at most.' },
    ],
    madehere: [
      startPage('madehere-start', 26, 349, [254, 312, 370, 428]),
      { img: 'madehere-1', notes: [
        n([22, 72, 353, 138], 'below', [30, 300], 'The product. First pin the maker’s headquarters, then where it’s made.'),
        n([60, 385, 315, 460], 'below', [60, 315], 'Drag to turn the globe. Pinch to zoom.'),
        n([207, 303, 243, 353], 'left', [40, 196], 'Press to drop your pin.', 328),
        n([192, 609, 342, 653], 'above', [130, 355], 'Lock in when you’re happy.')] },
      { img: 'madehere-2', notes: [
        n([52, 206, 324, 226], 'above', [60, 315], 'Your distance from the nearest valid site.'),
        n([166, 228, 210, 252], 'below', [90, 285], 'Points for this pin.')] },
      { title: 'Scoring', sub: 'Closer pin, more points.', art: 'map',
        chip: 'Two pins a product: headquarters, then factory', foot: '5 products, 10 pins, 100 in all',
        pins: [{ km: 25, points: 10 }, { km: 500, points: 7 }, { km: 1500, points: 5 }, { km: 3000, points: 3 }, { km: 6000, points: 1 }] },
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
      startPage('orderup-start', 30, 345, [302, 360, 418, 476]),
      { img: 'orderup-1', notes: [
        n([16, 168, 359, 193], 'below', [30, 345], '3 rankings, 4 guesses each. The numbers are what each guess is worth.'),
        n([41, 412, 364, 483], 'above', [10, 242], 'Drag the new block where it goes, highest on top.'),
        n([264, 424, 351, 466], 'above', [250, 372], 'Or move it with the arrows.'),
        n([16, 520, 359, 578], 'below', [60, 315], 'Place it. The number is what this guess pays.')] },
      { img: 'orderup-2', notes: [
        n([16, 168, 359, 193], 'below', [40, 335], 'Green for a right guess, red for a miss.'),
        n([46, 316, 359, 368], 'above', [40, 335], 'Red: no points. It moves to its correct spot and you carry on.'),
        n([46, 377, 359, 469], 'below', [40, 335], 'Green: in its right place.')] },
      { title: 'Scoring', sub: '3 rounds, 4 guesses each.', art: 'stack',
        blocks: [{ label: '4th guess', points: 12 }, { label: '3rd guess', points: 9 }, { label: '2nd guess', points: 7 }, { label: '1st guess', points: 5 }],
        note: 'The very last guess is worth 13.', total: '100 in all. A miss scores nothing, and you carry on.' },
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

  // What a first visit shows: one short page per game. The full guide stays in the menu.
  var INTROS = {
    'word-chain': { lead: 'Start each word with the last letter of the one before.', art: 'chain', foot: '⭐ Theme words count double. You have one minute.' },
    staircase: { lead: 'Fill each step with a word from today’s category.', art: 'steps', foot: 'Any order, one word per step. You have one minute.' },
    madehere: { lead: 'Pin the maker’s headquarters, then where it’s made. Tap the globe to drop each pin.', art: 'pin', foot: '5 products, 2 pins each. The closer, the more points.' },
    orderup: { lead: 'Drag each new block into place, highest on top.', art: 'rounds', foot: '3 rankings, 4 guesses each. Each guess is closer and worth more.' },
  };

  function picturesFor(game) {
    return pagesFor(game).map(function (p) { return p.img; })
      .filter(function (n, i, all) { return n && all.indexOf(n) === i; });
  }

  var api = { INTROS: INTROS, GUIDES: GUIDES, pagesFor: pagesFor, picturesFor: picturesFor, place: place, gameFromPath: gameFromPath, isNewPlayer: isNewPlayer };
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

  function svgEl(tag, attrs, text) {
    var n = root.document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text) n.textContent = text;
    return n;
  }

  // MadeHere: the factory in the middle and a guess at each distance, in the colours the game draws its line.
  function mapArt(p) {
    var card = el('div', 'tut-examples tut-art');
    var svg = svgEl('svg', { viewBox: '0 0 270 290', class: 'tut-map', role: 'img',
      'aria-label': p.pins.map(function (q) { return q.km + ' km: ' + q.points + ' points'; }).join(', ') });
    svg.appendChild(svgEl('rect', { width: 270, height: 290, rx: 12, fill: '#24304f' }));
    svg.appendChild(svgEl('path', { d: 'M20 50q40-35 90-15t80 5q55 0 60 45t-35 60q-20 55-70 40t-55 20q-55 10-60-40t-10-115z', fill: '#35523f' }));
    var colors = ['#3fd66a', '#a8d35f', '#f2c25c', '#e8843f', '#e5484d'];
    // Each pin: its direction, and where its label sits. Far lines are shortened so 25 km stays clear of the middle.
    var spot = [[-90, 0, -23], [-4, 6, 25], [55, 4, 24], [128, 0, 24], [222, 24, -23]];
    var cx = 135, cy = 148;
    var at = p.pins.map(function (q, i) {
      var r = 30 + Math.sqrt(q.km) * 1.36, a = spot[i][0] * Math.PI / 180;
      return [Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))];
    });
    at.forEach(function (xy, i) {
      svg.appendChild(svgEl('path', { d: 'M' + cx + ' ' + cy + 'L' + xy[0] + ' ' + xy[1], stroke: colors[i], 'stroke-width': 3, 'stroke-dasharray': '6 4', fill: 'none' }));
    });
    svg.appendChild(svgEl('text', { x: cx, y: cy + 10, 'text-anchor': 'middle', 'font-size': 28 }, '🎯'));
    at.forEach(function (xy, i) {
      var q = p.pins[i], lx = xy[0] + spot[i][1], ly = xy[1] + spot[i][2];
      svg.appendChild(svgEl('circle', { cx: xy[0], cy: xy[1], r: 8, fill: colors[i], stroke: '#fff', 'stroke-width': 2 }));
      svg.appendChild(svgEl('rect', { x: lx - 52, y: ly - 13, width: 104, height: 26, rx: 13, fill: colors[i] }));
      svg.appendChild(svgEl('text', { x: lx, y: ly + 5, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 800, fill: '#14210f' },
        q.km.toLocaleString('en-US') + ' km  +' + q.points));
    });
    card.appendChild(svg);
    card.appendChild(el('p', 'tut-chip', p.chip));
    card.appendChild(el('p', 'tut-ex-foot', p.foot));
    return card;
  }

  // OrderUp: what each guess in a round pays.
  function stackArt(p) {
    var card = el('div', 'tut-examples tut-art');
    p.blocks.forEach(function (b, i) {
      var row = el('p', 'tut-block tut-block-' + i);
      row.appendChild(el('span', '', '⠿ ' + b.label));
      row.appendChild(el('b', '', '+' + b.points));
      card.appendChild(row);
    });
    card.appendChild(el('p', 'tut-ex-foot', p.note));
    card.appendChild(el('p', 'tut-ex-foot', p.total));
    return card;
  }

  // Lines from each start button out to the edge and along to its note.
  function leaders(notes) {
    var svg = svgEl('svg', { class: 'tut-leaders', viewBox: '0 0 375 610', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    notes.forEach(function (note, i) {
      var b = note.at, odd = i % 2, edge = odd ? b[2] : b[0], out = odd ? 362 : 13, mid = (b[1] + b[3]) / 2 - 57;
      var end = note.side === 'above' ? notes[0].at[1] - 57 - 92 : notes[3].at[3] - 57 + 40;
      var d = 'M' + edge + ' ' + mid + 'H' + out + 'V' + end + 'H' + (odd ? 352 : 23);
      svg.appendChild(svgEl('path', { d: d, class: 'tut-leader-edge' }));
      svg.appendChild(svgEl('path', { d: d, class: 'tut-leader' }));
    });
    return svg;
  }

  function startOverlay(shot, notes) {
    shot.appendChild(leaders(notes));
    notes.forEach(function (note, i) {
      var b = note.at;
      var ring = el('span', 'tut-ring tut-ring-start');
      ring.style.left = pct((b[0] - 2) / 3.75);
      ring.style.top = pct((b[1] - 59) / 6.1);
      ring.style.width = pct((b[2] - b[0] + 4) / 3.75);
      ring.style.height = pct((b[3] - b[1] + 4) / 6.1);
      shot.appendChild(ring);
      var num = el('span', 'tut-num tut-num-button', String(i + 1));
      num.style.left = pct((b[0] + 6) / 3.75);
      num.style.top = pct(((b[1] + b[3]) / 2 - 57) / 6.1);
      shot.appendChild(num);
    });
    var list = el('ol', 'tut-start-notes');
    notes.forEach(function (note, i) {
      var li = el('li');
      li.style.left = pct(note.x[0] / 3.75);
      li.style.width = pct((note.x[1] - note.x[0]) / 3.75);
      // The two above end a little over the first button, so they grow upward; the two below start under the last.
      if (note.side === 'above') li.style.bottom = pct((667 - notes[0].at[1] + 62) / 6.1);
      else li.style.top = pct((notes[3].at[3] - 57 + 14) / 6.1);
      li.appendChild(el('span', 'tut-num', String(i + 1)));
      var words = el('span');
      words.appendChild(el('b', '', note.title));
      words.appendChild(root.document.createTextNode(note.text));
      li.appendChild(words);
      list.appendChild(li);
    });
    shot.appendChild(list);
  }

  function introArt(kind) {
    var box = el('div', 'intro-art intro-' + kind);
    box.setAttribute('aria-hidden', 'true');
    if (kind === 'chain') {
      // The shared letter, the last of one word and the first of the next, is marked in both.
      var one = el('span', 'intro-word', 'appl');
      one.appendChild(el('u', '', 'e'));
      var two = el('span', 'intro-word');
      two.appendChild(el('u', '', 'e'));
      two.appendChild(root.document.createTextNode('agle'));
      box.appendChild(one); box.appendChild(el('span', 'intro-arrow', '→')); box.appendChild(two);
    } else if (kind === 'steps') {
      ['CAT', 'LION', 'TIGER'].forEach(function (w) {
        var row = el('span', 'tut-tiles');
        w.split('').forEach(function (c) { row.appendChild(el('i', '', c)); });
        box.appendChild(row);
      });
    } else if (kind === 'pin') {
      // A looping demo on a map of New York: pinch to zoom, tap, and the game's own pin drops
      // (a candy cane at Christmas, a kunai the rest of the year). The movement is in tutorial.css.
      box.setAttribute('role', 'img');
      box.setAttribute('aria-label', 'Pinch to zoom the map, then tap to drop your pin.');
      ['demo-wide', 'demo-close', 'demo-touch demo-up', 'demo-touch demo-down', 'demo-ring'].forEach(function (cls) { box.appendChild(el('span', cls)); });
      var pin = el('span', 'demo-pin');
      if (root.KDNinja) pin.innerHTML = root.KDNinja.kunaiSvg(); else pin.textContent = '📍';
      box.appendChild(pin);
      box.appendChild(el('span', 'demo-tap', '👆'));
    } else {
      // A looping demo: a finger drags Earth between Jupiter and Mars, and it turns green.
      box.setAttribute('role', 'img');
      box.setAttribute('aria-label', 'Drag Earth up between Jupiter and Mars.');
      box.appendChild(el('span', 'demo-label', 'HIGHEST'));
      box.appendChild(el('span', 'demo-block', '🪐 Jupiter'));
      box.appendChild(el('span', 'demo-gap'));
      box.appendChild(el('span', 'demo-block', '🔴 Mars'));
      var drag = el('span', 'demo-block demo-drag', '🌍 Earth');
      drag.appendChild(el('b', 'demo-tick', '✓'));
      drag.appendChild(el('i', 'demo-finger', '👆'));
      box.appendChild(drag);
      box.appendChild(el('span', 'demo-label demo-low', 'LOWEST'));
    }
    return box;
  }

  function intro(game) {
    var p = INTROS[game];
    var d = el('dialog', 'howto-dialog kd-intro');
    d.id = 'howto-intro';
    d.setAttribute('aria-labelledby', 'howto-intro-title');
    var title = el('h2', '', 'How to play');
    title.id = 'howto-intro-title';
    var form = el('form');
    form.method = 'dialog';
    form.appendChild(el('button', '', 'Play'));
    d.appendChild(title);
    d.appendChild(el('p', 'intro-lead', p.lead));
    d.appendChild(introArt(p.art));
    d.appendChild(el('p', 'intro-foot', p.foot));
    d.appendChild(form);
    d.addEventListener('close', function () { d.remove(); });
    root.document.body.appendChild(d);
    return d;
  }

  // The guide's pictures are fetched once the page has finished loading and is idle, so they are
  // already there when How to play is opened.
  function preloadWhenIdle(names) {
    function fetchAll() { names.forEach(function (n) { new root.Image().src = '../assets/tutorial/' + n + '.webp'; }); }
    function whenIdle() {
      if (root.requestIdleCallback) root.requestIdleCallback(fetchAll, { timeout: 4000 });
      else root.setTimeout(fetchAll, 1500);
    }
    if (root.document.readyState === 'complete') whenIdle();
    else root.addEventListener('load', whenIdle);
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
        if (p.sub) {
          s.appendChild(el('p', 'tut-sub', p.sub));
          s.appendChild(p.examples ? examples(p) : p.art === 'map' ? mapArt(p) : stackArt(p));
          return s;
        }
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
      if (p.start) startOverlay(shot, p.notes);
      else if (!p.clean) {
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
    preloadWhenIdle(picturesFor(game));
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
      if (!touched && !box.open && seen()) (INTROS[game] ? intro(game) : box).showModal();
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
