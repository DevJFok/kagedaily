/* The ninja look: night scene, the figure and its moves, the peeking head.
   Nothing here ever holds up play: every move is drawn over the game and dropped when the next one starts.
   Original art. */
(function (root) {
  'use strict';
  var doc = root.document;
  var xmas = doc.documentElement.getAttribute('data-look') === 'xmas';
  var still = false;
  try { still = root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* old browser */ }
  var SCARF = xmas ? '#2fae68' : '#e8705a';

  function J(hip, neck, head, fk, ff, bk, bf, fe, fh, be, bh) { return [hip, neck, head, fk, ff, bk, bf, fe, fh, be, bh]; }
  var P = {
    idle: J([0,-14],[0,-26],[0,-32],[4,-7],[5,0],[-4,-7],[-5,0],[5,-20],[6,-13],[-5,-20],[-6,-13]),
    ready: J([0,-12],[1,-23],[2,-29],[6,-7],[7,0],[-6,-6],[-8,0],[6,-18],[2,-16],[-3,-18],[3,-17]),
    windup: J([-3,-12],[-6,-23],[-4,-29],[4,-8],[9,0],[-9,-6],[-11,0],[1,-19],[-13,-27],[3,-22],[10,-24]),
    release: J([3,-12],[8,-22],[11,-27],[11,-9],[12,0],[-4,-6],[-13,0],[17,-23],[26,-24],[0,-19],[-8,-15]),
    follow: J([4,-11],[10,-20],[13,-25],[12,-8],[12,0],[-4,-5],[-13,0],[18,-17],[20,-8],[0,-23],[-10,-26]),
    jump: J([0,-15],[5,-26],[7,-32],[10,-14],[4,-5],[-3,-7],[-13,-8],[-4,-22],[-13,-18],[-5,-25],[-14,-24]),
    seal: J([0,-13],[0,-25],[0,-31],[6,-7],[6,0],[-6,-7],[-6,0],[8,-19],[1,-19],[-8,-19],[-1,-19]),
    sit: J([-1,-3],[-7,-17],[-8,-24],[5,-18],[9,-2],[11,-1],[22,0],[1,-13],[12,-16],[-13,-9],[-14,0]),
    confused: J([0,-14],[0,-26],[3,-32],[4,-7],[6,0],[-4,-7],[-6,0],[10,-27],[5,-36],[-9,-20],[-2,-15])
  };

  function hat(x, y) {
    return '<g transform="translate(' + x + ',' + y + ')"><path d="M-7,-3 C-6,-13 2,-16 6,-11 C9,-8 10,-6 13,-3 C9,-6 7,-5 7,-3Z" fill="#d8323a" stroke="#10131a" stroke-width=".8" stroke-linejoin="round"/>' +
      '<rect x="-7.6" y="-5" width="15.4" height="3.8" rx="1.9" fill="#fff" stroke="#10131a" stroke-width=".6"/><circle cx="13.4" cy="-2.4" r="2.8" fill="#fff" stroke="#10131a" stroke-width=".6"/></g>';
  }

  // The figure standing on (0,0). cape shortens the scarf.
  function figure(name, cape) {
    var p = P[name] || P.idle;
    var hip = p[0], neck = p[1], head = p[2], s = function (a) { return a.join(','); };
    var d = 'M' + s(hip) + ' L' + s(p[3]) + ' L' + s(p[4]) + ' M' + s(hip) + ' L' + s(p[5]) + ' L' + s(p[6]) +
      ' M' + s(hip) + ' L' + s(neck) + ' M' + s(neck) + ' L' + s(p[7]) + ' L' + s(p[8]) + ' M' + s(neck) + ' L' + s(p[9]) + ' L' + s(p[10]);
    var c = cape == null ? 1 : cape;
    var scarf = 'M' + (neck[0] - 1) + ',' + (neck[1] - 1) + ' q' + (-9 * c) + ',' + (-3 * c) + ' ' + (-17 * c) + ',' + c + ' t' + (-11 * c) + ',' + (2 * c);
    return '<g fill="none" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="' + d + '" stroke="#e9dfc6" stroke-width="6.4" opacity=".9"/><circle cx="' + head[0] + '" cy="' + head[1] + '" r="6.6" fill="#e9dfc6"/>' +
      '<path d="' + scarf + '" stroke="' + SCARF + '" stroke-width="' + (c < 1 ? 2.6 : 3.4) + '"/>' +
      '<path d="' + d + '" stroke="#07090a" stroke-width="4"/><circle cx="' + head[0] + '" cy="' + head[1] + '" r="5.4" fill="#07090a"/>' +
      '<path d="M' + (head[0] - 2) + ',' + (head[1] - 1.5) + ' h6.6" stroke="#f0c56a" stroke-width="1.8"/></g>' +
      (xmas ? hat(head[0], head[1]) : '');
  }

  function svg(w, h, box, inner, cls) {
    var t = doc.createElement('template');
    t.innerHTML = '<svg class="' + (cls || '') + '" width="' + w + '" height="' + h + '" viewBox="' + box + '" aria-hidden="true" focusable="false">' + inner + '</svg>';
    return t.content.firstChild;
  }

  // A ninja element whose feet are at the element's (left, top). Change pose with el.pose().
  function ninja(name, opts) {
    opts = opts || {};
    var sc = opts.scale || 1;
    var el = svg(80 * sc, 70 * sc, '-40 -58 80 70', '', 'kd-ninja-fig');
    el.style.marginLeft = -40 * sc + 'px';
    el.style.marginTop = -58 * sc + 'px';
    var now = '';
    el.pose = function (next) {
      if (next === now) return;
      now = next;
      el.innerHTML = '<g class="kd-pose kd-pose-' + next + '">' + figure(next, opts.cape) + '</g>';
    };
    el.pose(name || 'idle');
    el.at = function (x, y) { el.style.left = x + 'px'; el.style.top = y + 'px'; return el; };
    return el;
  }

  function star() {
    if (xmas) {
      return svg(30, 26, '-15 -13 30 26', '<circle r="8.5" fill="#fff" stroke="#8fb6cf" stroke-width="1.4"/><circle cx="-10" cy="-5" r="1.8" fill="#fff"/><circle cx="-12" cy="4" r="1.3" fill="#fff"/>', 'kd-thrown');
    }
    return svg(24, 24, '-12 -12 24 24', '<path d="M0,-11 L2.8,-2.8 L11,0 L2.8,2.8 L0,11 L-2.8,2.8 L-11,0 L-2.8,-2.8Z" fill="#cfd6e2" stroke="#10131a" stroke-width="1.4" stroke-linejoin="round"/><circle r="2.2" fill="#10131a"/>', 'kd-thrown');
  }

  // The pin for MadeHere: the point that counts is at the bottom middle of the box.
  var canes = 0;
  // A candy cane planted in a little heap of snow: stripes, a shaded side and a shine make it look round.
  function caneSvg() {
    var id = 'kdc' + (++canes), d = 'M0,-4 L0,-34 A10,10 0 0 0 -20,-34 L-20,-27';
    function line(extra) { return '<path d="' + d + '" fill="none" stroke-linecap="round" ' + extra + '/>'; }
    return '<svg class="kd-kunai" width="40" height="52" viewBox="-20 -52 40 52" overflow="visible" aria-hidden="true"><defs>'
      + '<pattern id="' + id + 's" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-32)"><rect width="8" height="8" fill="#fbf7f2"/><rect width="8" height="3.8" fill="#d11f2c"/></pattern>'
      + '<mask id="' + id + 'm" maskUnits="userSpaceOnUse" x="-60" y="-70" width="100" height="90">' + line('stroke="#fff" stroke-width="10"') + '</mask>'
      + '<filter id="' + id + 'b" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="1.1"/></filter></defs>'
      + '<ellipse cx="5" cy="3" rx="16" ry="5.5" fill="#000" opacity=".4" filter="url(#' + id + 'b)"/><ellipse cx="0" cy="0" rx="15" ry="6.5" fill="#cfdde8"/>'
      + '<g transform="rotate(-14)">' + line('stroke="#5a0d13" stroke-width="11"')
      + '<g mask="url(#' + id + 'm)"><rect x="-60" y="-70" width="100" height="90" fill="url(#' + id + 's)"/>'
      + line('transform="translate(3.6,1.6)" stroke="#3b0408" stroke-width="5.5" opacity=".55" filter="url(#' + id + 'b)"')
      + line('transform="translate(-4,-1)" stroke="#3b0408" stroke-width="2.6" opacity=".35" filter="url(#' + id + 'b)"')
      + line('transform="translate(-1.7,-.8)" stroke="#fff" stroke-width="2.2" opacity=".95" filter="url(#' + id + 'b)"') + '</g></g>'
      + '<path d="M-15,0 C-12,-2 -8,3 -4,0 C0,-3 4,3 8,0 C11,-2 14,-1 15,0 C14,9 -14,9 -15,0Z" fill="#fff"/><ellipse cx="0" cy="-.3" rx="6" ry="1.6" fill="#9db4c6" opacity=".8"/></svg>';
  }
  function kunaiSvg() {
    if (xmas) return caneSvg();
    var art = '<path d="M0,0 L-15,-6 L-24,0 L-15,6Z" fill="#d5dce8" stroke="#10131a" stroke-width="1.5" stroke-linejoin="round"/><path d="M0,0 L-24,0" stroke="#8e99ab" stroke-width="1.2"/><rect x="-37" y="-2.6" width="13" height="5.2" rx="1.5" fill="#d9543f" stroke="#10131a"/><circle cx="-41.5" cy="0" r="4.5" fill="none" stroke="#d5dce8" stroke-width="2.2"/>';
    // Drawn pointing right, then stood on its tip and leant a little, in a dark hole where it went in.
    return '<svg class="kd-kunai" width="40" height="52" viewBox="-20 -52 40 52" overflow="visible" aria-hidden="true"><ellipse cx="0" cy="0" rx="8.5" ry="4" fill="#05080c" stroke="#7d9a96" stroke-width="1"/><g transform="rotate(72)">' + art + '</g></svg>';
  }

  // Smoke (or snow) puff, centred on (x, y) inside host.
  function puff(host, x, y) {
    if (still) return;
    var el = doc.createElement('span');
    el.className = 'kd-puff';
    el.setAttribute('aria-hidden', 'true');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    for (var i = 0; i < 9; i++) {
      var b = doc.createElement('i');
      var a = i * 2.4, d = 8 + (i % 3) * 7;
      b.style.setProperty('--dx', Math.round(Math.cos(a) * d) + 'px');
      b.style.setProperty('--dy', Math.round(Math.sin(a) * d * 0.75 - 6) + 'px');
      el.appendChild(b);
    }
    host.appendChild(el);
    root.setTimeout(function () { el.remove(); }, 500);
  }

  // Top half of a head with one gold slit. Plays once each time it appears, then stays down.
  function head(r) {
    var w = r * 4.4, h = r * 2;
    var hatArt = xmas ? '<g transform="translate(0,' + (-r * 0.42) + ') scale(' + (r / 6.6) + ')"><path d="M-6,-3 C-5,-11 2,-13 5,-10 C9,-8 10,-6 12,-3 C9,-5 7,-5 6,-3Z" fill="#d8323a"/><rect x="-6.4" y="-5" width="12.8" height="3" rx="1.5" fill="#fff"/><circle cx="12" cy="-2.6" r="2.2" fill="#fff"/></g>' : '';
    var art = '<g class="kd-head-up">' +
      '<path d="M' + (-r * 0.8) + ',' + (-r * 0.1) + ' q' + (-r * 0.6) + ',' + (-r * 0.35) + ' ' + (-r * 1.2) + ',0 M' + (-r * 0.8) + ',0 q' + (-r * 0.55) + ',' + (r * 0.15) + ' ' + (-r) + ',' + (r * 0.35) + '" fill="none" stroke="' + SCARF + '" stroke-width="' + (r * 0.24) + '" stroke-linecap="round"/>' +
      '<circle r="' + r + '" fill="#07090a" stroke="#e9dfc6" stroke-width="' + (r * 0.13) + '"/>' +
      '<path class="kd-head-slit" d="M' + (-r * 0.45) + ',' + (-r * 0.32) + ' h' + (r * 0.9) + '" stroke="#f0c56a" stroke-width="' + (r * 0.3) + '" stroke-linecap="round"/>' + hatArt + '</g>';
    var el = svg(w, h, (-w / 2) + ' ' + (-h) + ' ' + w + ' ' + h, art, 'kd-head');
    el.style.setProperty('--kd-r', r + 'px');
    // Far enough that the tip of the Christmas hat, the highest point, is hidden too.
    el.style.setProperty('--kd-drop', (r * 2.6) + 'px');
    return el;
  }

  /* ---- Score hit: a shuriken (snowball at Christmas) flies from what earned the points to the score.
     o = { el: the number, from: element or its box, before, after, delay }. Drawn over the page and never takes a tap. ---- */
  var current = null;

  function boxOf(x) { return x && (x.getBoundingClientRect ? x.getBoundingClientRect() : x); }

  function hit(o) {
    if (current) current.stop();
    var el = o && o.el, gain = o ? o.after - o.before : 0;
    if (!el || !(gain > 0)) return;
    var dead = false, timers = [], nodes = [], pop = null, shown = String(o.before);
    // The number is only touched while nothing else has written to it since.
    function write(v) { if (el.textContent === shown) { shown = String(v); el.textContent = shown; } }
    function later(fn, ms) { timers.push(root.setTimeout(fn, ms)); }
    function add(node, x, y) {
      node.style.left = x + 'px';
      node.style.top = y + 'px';
      doc.body.appendChild(node);
      nodes.push(node);
      return node;
    }
    function span(cls, text) {
      var n = doc.createElement('span');
      n.className = cls;
      n.setAttribute('aria-hidden', 'true');
      if (text) n.textContent = text;
      return n;
    }
    function frames(ms, step, done) {
      var t0 = null;
      root.requestAnimationFrame(function frame(now) {
        if (dead) return;
        if (t0 === null) t0 = now;
        var k = Math.min(1, (now - t0) / ms);
        step(k);
        if (k < 1) root.requestAnimationFrame(frame); else if (done) done();
      });
    }
    var self = current = {
      stop: function () {
        if (dead) return;
        dead = true;
        timers.forEach(root.clearTimeout);
        nodes.forEach(function (n) { n.remove(); });
        if (pop) pop.cancel();
        write(o.after);
        el.classList.remove('kd-hit-num');
        if (current === self) current = null;
      }
    };
    // Where the score is, kept on screen for a long page that has scrolled it away.
    function aim() {
      var r = el.getBoundingClientRect();
      var view = root.visualViewport;
      var top = (view ? view.offsetTop : 0) + 18;
      return { x: r.left + r.width / 2, y: Math.max(top, r.top + r.height / 2), left: r.left };
    }
    function plus(t) {
      var n = span('kd-plus' + (still ? ' kd-plus-still' : ''), '+' + gain);
      add(n, Math.max(4, t.left - 8), t.y);
    }

    var start = boxOf(o.from);
    el.textContent = shown;
    if (still || !start) {
      write(o.after);
      plus(aim());
      later(self.stop, 1100);
      return;
    }
    later(function () {
      var t = aim();
      var a = { x: start.left + start.width / 2, y: start.top + start.height / 2 };
      var dx = t.x - a.x, dy = t.y - a.y;
      var streak = add(span('kd-streak'), a.x, a.y);
      var thrown = add(span('kd-fly'), a.x, a.y);
      thrown.appendChild(star());
      streak.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
      var len = Math.sqrt(dx * dx + dy * dy);
      frames(220, function (k) {
        var x = a.x + dx * k, y = a.y + dy * k, tail = Math.min(len * k, len * 0.45);
        thrown.style.left = x + 'px';
        thrown.style.top = y + 'px';
        thrown.style.transform = 'rotate(' + Math.round(720 * k) + 'deg)';
        streak.style.left = (x - (len ? dx / len : 0) * tail) + 'px';
        streak.style.top = (y - (len ? dy / len : 0) * tail) + 'px';
        streak.style.width = tail + 'px';
      }, function () {
        streak.remove();
        thrown.classList.add('kd-fly-out');
        el.classList.add('kd-hit-num');
        if (el.animate) pop = el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.55)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 350, easing: 'ease-out' });
        frames(300, function (k) { write(Math.round(o.before + gain * k)); });
        for (var i = 0; i < 8; i++) {
          var s = span('kd-spark');
          s.style.setProperty('--dx', Math.round(Math.cos(i * Math.PI / 4) * 24) + 'px');
          s.style.setProperty('--dy', Math.round(Math.sin(i * Math.PI / 4) * 24) + 'px');
          add(s, t.x, t.y);
        }
        plus(t);
        later(self.stop, 1100);
      });
    }, o.delay || 0);
  }

  /* ---- Popups: a head peeks over some, a ninja sits on others. ---- */
  var PEEK = '.howto-dialog, #reveal .card';
  var SIT = '.kd-start, .kd-results';
  var placed = [];

  function decorate() {
    [[PEEK, 'peek'], [SIT, 'sit']].forEach(function (kind) {
      Array.prototype.forEach.call(doc.querySelectorAll(kind[0]), function (card) {
        if (card.kdDecor) return;
        var el, host;
        // A <dialog> holds its own decoration (it sits above the page); other cards leave it to the overlay around them.
        host = card.tagName === 'DIALOG' ? card : card.parentNode;
        if (!host) return;
        if (kind[1] === 'peek') el = head(21);
        else { el = ninja('sit', { cape: 0.7 }); el.classList.add('kd-breathe'); }
        el.classList.add('kd-decor', 'kd-decor-' + kind[1]);
        host.appendChild(el);
        card.kdDecor = el;
        placed.push({ card: card, el: el, kind: kind[1] });
        if (root.ResizeObserver) new root.ResizeObserver(place).observe(card);
      });
    });
    place();
    follow();
  }

  // A popup can move without changing size or telling anyone (a phone's toolbar sliding, a photo
  // loading), so while one is open its figure is checked every frame and re-placed if it has moved.
  var following = false;
  function follow() {
    if (following) return;
    var open = false, moved = false;
    placed.forEach(function (d) {
      var r = d.card.getBoundingClientRect();
      if (!r.width || !r.height) return;
      open = true;
      var key = [r.left, r.top, r.right].join();
      if (key !== d.at) { d.at = key; moved = true; }
    });
    if (moved) place();
    if (!open) return;
    following = true;
    root.requestAnimationFrame(function () { following = false; follow(); });
  }

  function place() {
    placed.forEach(function (d) {
      if (!d.el.isConnected) d.card.appendChild(d.el);
      var r = d.card.getBoundingClientRect();
      var on = r.width > 0 && r.height > 0;
      d.el.style.visibility = on ? '' : 'hidden';
      if (!on) return;
      if (d.kind === 'peek') {
        d.el.style.left = (r.right - 52 - 46) + 'px';
        d.el.style.top = (r.top - 42) + 'px';
      } else {
        d.el.style.left = (r.left + 46) + 'px';
        d.el.style.top = (r.top + 1) + 'px';
      }
    });
  }

  var queued = false;
  function soon() {
    if (queued) return;
    queued = true;
    root.requestAnimationFrame(function () { queued = false; decorate(); });
  }

  /* ---- The night behind every page. ---- */
  function scene() {
    var box = doc.createElement('div');
    box.id = 'kd-scene';
    box.setAttribute('aria-hidden', 'true');
    var seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    function add(cls, style, html) {
      var el = doc.createElement('i');
      el.className = cls;
      if (style) el.style.cssText = style;
      if (html) el.innerHTML = html;
      box.appendChild(el);
      return el;
    }
    add('kd-moon');
    for (var i = 0; i < 26; i++) add('kd-star', 'left:' + (rnd() * 100).toFixed(1) + '%;top:' + (6 + rnd() * 52).toFixed(1) + '%;animation-delay:' + (-rnd() * 6).toFixed(1) + 's');
    [[0, 19, 0], [-15, 74, 1], [-27, 84, 2]].forEach(function (m) { add('kd-mist', 'top:' + m[1] + '%;animation-delay:' + m[0] + 's'); });
    var town = '<svg viewBox="0 0 400 180" preserveAspectRatio="xMidYMax slice"><g fill="#f4efe6">' +
      '<path opacity=".45" d="M-20,110 q40,-60 100,-12 q45,-55 130,5 q50,-45 115,0 q40,-40 95,8 V200 H-20Z"/>';
    if (xmas) {
      var tree = function (x, y, s) {
        return '<g transform="translate(' + x + ',' + y + ') scale(' + s + ')"><path d="M0,-70 L18,-44 H9 L28,-18 H16 L36,10 H-36 L-16,-18 H-28 L-9,-44 H-18Z" fill="#2f7d5a"/><path d="M0,-70 L12,-52 Q0,-58 -12,-52Z" fill="#fff"/><circle cx="-8" cy="-36" r="2.6" fill="#ffd76a"/><circle cx="10" cy="-22" r="2.6" fill="#ff6b6b"/><circle cx="-16" cy="-4" r="2.6" fill="#7fd0ff"/><circle cx="14" cy="0" r="2.6" fill="#ffd76a"/></g>';
      };
      town += '</g>' + tree(34, 150, 1.1) + tree(368, 140, 0.9) + tree(330, 158, 0.6) + '<path d="M-20,162 q90,-26 190,-6 t150,-4 t100,-2 V200 H-20Z" fill="#eaf4fa"/>';
    } else {
      var pagoda = function (x, y) {
        var o = '<g transform="translate(' + x + ',' + y + ')">';
        [[46, 0], [36, -30], [26, -58]].forEach(function (f) {
          var w = f[0], yy = f[1];
          o += '<path d="M' + (-w - 10) + ',' + yy + ' q14,-2 20,-14 h' + (2 * w - 20) + ' q6,12 20,14z"/><rect x="' + (-w + 14) + '" y="' + yy + '" width="' + (2 * w - 28) + '" height="18"/>';
        });
        return o + '<rect x="-1.5" y="-92" width="3" height="20"/></g>';
      };
      var roof = function (x, y, w) { return '<path d="M' + (x - 14) + ',' + y + ' q18,-4 26,-22 h' + (w - 24) + ' q8,18 26,22z M' + x + ',' + y + ' h' + w + ' V200 H' + x + 'z"/>'; };
      town += pagoda(52, 138) + roof(116, 164, 86) + roof(282, 148, 100) + '</g>';
    }
    add('kd-town', '', town + '</svg>');
    if (!xmas) {
      [[10, 76], [7, 48], [41, 14], [82, 31], [91, 31]].forEach(function (l, n) { add('kd-lamp', 'left:' + l[0] + '%;bottom:' + l[1] + 'px;animation-delay:' + (-n * 0.7) + 's'); });
    }
    for (var j = 0; j < (xmas ? 28 : 11); j++) {
      add(xmas ? 'kd-flake' : 'kd-petal', 'left:' + (rnd() * 100).toFixed(1) + '%;animation-delay:' + (-rnd() * 12).toFixed(1) + 's;animation-duration:' + (10 + rnd() * 8).toFixed(1) + 's');
    }
    doc.body.insertBefore(box, doc.body.firstChild);
    if (xmas) {
      var lights = '';
      // Enough strands to reach the right edge on any screen.
      var strands = Math.max(12, Math.ceil((root.innerWidth || 780) / 65));
      for (var k = 0; k < strands; k++) {
        var x = k * 65;
        lights += '<path d="M' + x + ',3 q32,8 65,0" fill="none" stroke="#2f7d5a" stroke-width="1.6"/>';
        [0.25, 0.5, 0.75].forEach(function (u, n) {
          var c = ['#ff5c5c', '#ffd76a', '#6fd48b', '#7fd0ff'][(k * 3 + n) % 4];
          lights += '<ellipse cx="' + (x + 65 * u) + '" cy="' + (6 + 16 * u * (1 - u)) + '" rx="2.2" ry="3" fill="' + c + '"/>';
        });
      }
      doc.body.appendChild(svg(strands * 65, 16, '0 0 ' + strands * 65 + ' 16', lights, 'kd-lights'));
    }
  }

  // Staging only: switch between the season's look and the plain one.
  function previewSwitch() {
    var season = root.KDSeason;
    var menu = doc.getElementById('site-menu');
    if (!menu || !season || !season.canPreview(root.location.hostname)) return;
    var b = doc.createElement('button');
    b.type = 'button';
    b.className = 'site-menu-howto kd-look';
    b.textContent = xmas ? 'Preview: plain look' : 'Preview: Christmas';
    b.onclick = function () {
      try { root.localStorage.setItem(season.PREVIEW_KEY, xmas ? 'base' : 'xmas'); } catch (e) { /* private mode */ }
      root.location.reload();
    };
    menu.appendChild(b);
  }

  // The bar under the theme follows the game's own clock text (one-minute rounds).
  function timerBar() {
    var clock = doc.getElementById('timer'), fill = doc.getElementById('kdFill');
    if (!clock || !fill || !root.MutationObserver) return;
    function paint() {
      var m = /^(\d+):(\d\d)$/.exec(clock.textContent.trim());
      var part = m ? Math.min(1, (Number(m[1]) * 60 + Number(m[2])) / 60) : 1;
      fill.style.transform = 'scaleX(' + part + ')';
    }
    new root.MutationObserver(paint).observe(clock, { childList: true, characterData: true, subtree: true });
    paint();
  }

  root.KDNinja = { xmas: xmas, still: still, ninja: ninja, star: star, puff: puff, head: head, kunaiSvg: kunaiSvg, place: soon, hit: hit };

  function boot() {
    scene();
    previewSwitch();
    timerBar();
    decorate();
    if (root.MutationObserver) new root.MutationObserver(soon).observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'open', 'class'] });
    root.addEventListener('resize', soon);
    doc.addEventListener('scroll', soon, true);
    doc.addEventListener('animationend', soon, true);
  }
  if (doc.body) boot(); else doc.addEventListener('DOMContentLoaded', boot);
})(window);
