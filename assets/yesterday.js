/* "Yesterday": the homepage notice and the popup with the player's own rank and score from the day before.
   It reads the same leaderboard the leaderboard page does, so the day and the ranking always match. Original art. */
(function (root) {
  'use strict';
  var VIEWS = ['overall', 'staircase', 'word-chain', 'madehere', 'orderup'];
  var STAMP_MIN = 3; // fewer players than this: no stamp
  var SEEN = 'kd_yday_seen';

  function shift(day, n) {
    var d = new Date(day + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  // The player's own numbers from a leaderboard answer, or null if they are not on it.
  function stats(body, view) {
    var me = body && body.me, entries = (body && body.entries) || [];
    var field = view === 'overall' ? 'overall' : 'score';
    if (!me || typeof me[field] !== 'number') return null;
    var score = me[field];
    var n = Math.max(entries.length, me.rank || 1);
    var lower = entries.filter(function (e) { return e[field] < score; }).length;
    var tiedAll = n > 1 && entries.length === n && entries.every(function (e) { return e[field] === score; });
    return { score: score, rank: me.rank, n: n, pct: n > 1 ? Math.round(100 * lower / (n - 1)) : null, tiedAll: tiedAll };
  }

  function band(pct) {
    if (pct >= 71) return { text: 'Shadow strike', ink: '#b3232c' };
    if (pct >= 30) return { text: 'Solid run', ink: '#27754a' };
    return { text: 'Training day', ink: '#4c5866' };
  }
  function stampFor(s) { return s.pct == null || s.n < STAMP_MIN || s.tiedAll ? null : band(s.pct); }

  // Better than every earlier day. The first day ever is not a "new best".
  function isNewBest(history, day, score) {
    var best = null;
    Object.keys(history).forEach(function (d) {
      if (d < day && typeof history[d] === 'number' && (best == null || history[d] > best)) best = history[d];
    });
    return best != null && score > best;
  }

  // Days in a row, counting back from today (a day not yet played today doesn't break it).
  function streak(days, today) {
    var n = 0;
    for (var i = days.indexOf(today) >= 0 ? 0 : 1; days.indexOf(shift(today, -i)) >= 0; i++) n++;
    return n;
  }

  function duration(pct) { return 1.3 + 1.3 * (pct || 0) / 100; }

  // What the counters read while the ninja runs. f goes 0 to 1; the rank starts in last place.
  function counting(s, f) {
    return { pct: s.pct == null ? null : Math.round(s.pct * f), score: Math.round(s.score * f), rank: Math.round(s.n - (s.n - s.rank) * f) };
  }

  // Staging only: ?yday=demo shows made-up results, so the popup can be looked at without a day of real scores.
  function isDemo(host, search) { return /^(localhost$|127\.0\.0\.1$|staging\.)/.test(host || '') && /[?&]yday=demo\b/.test(search || ''); }
  // view: [the player's score, the other players' scores]
  var SAMPLE = {
    overall: [312, [120, 150, 180, 205, 230, 248, 260, 275, 290, 300, 355]],
    staircase: [70, [40, 55, 60, 82, 95]],
    'word-chain': [30, [20, 45, 60, 70, 80, 90]],
    madehere: [66, [50]]
  };
  function sample(view) {
    var x = SAMPLE[view], field = view === 'overall' ? 'overall' : 'score';
    if (!x) return { me: null, entries: [] };
    var all = x[1].concat(x[0]).sort(function (a, b) { return b - a; });
    var row = function (v) { var o = {}; o[field] = v; return o; };
    var me = row(x[0]);
    me.rank = all.indexOf(x[0]) + 1;
    return { me: me, entries: all.map(row) };
  }

  var api = { isDemo: isDemo, sample: sample, VIEWS: VIEWS, STAMP_MIN: STAMP_MIN, shift: shift, stats: stats, band: band, stampFor: stampFor, isNewBest: isNewBest, streak: streak, duration: duration, counting: counting };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  var doc = root.document;
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function read(key) { try { return root.localStorage.getItem(key); } catch (e) { return null; } }
  function write(key, v) { try { root.localStorage.setItem(key, v); } catch (e) { /* private mode */ } }

  /* ---- The run ---- */

  var KEYS = [[36, 18], [6, 34], [-34, 14], [-42, 88], [-8, 132], [42, 115], [66, 72], [54, 24]];
  var SKID = [[-2, -9], [-4, -21], [-3, -27], [7, -8], [14, 0], [-5, -5], [-9, 0], [-13, -19], [-19, -12], [4, -19], [11, -20]];
  var SIT = [[-1, -3], [-7, -17], [-8, -24], [5, -18], [9, -2], [11, -1], [22, 0], [1, -13], [12, -16], [-13, -9], [-14, 0]];
  var RUN = { lean: 50, amp: 1.05, rate: 3.6, flight: 1.0 };
  var LEG = 8.6;

  function cr(p0, p1, p2, p3, t) { return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t); }
  function legAngles(c) {
    var x = (((c % 1) + 1) % 1) * 8, i = Math.floor(x), t = x - i;
    return [0, 1].map(function (k) {
      var p = [-1, 0, 1, 2].map(function (n) { return KEYS[(i + n + 8) % 8][k]; });
      return cr(p[0], p[1], p[2], p[3], t);
    });
  }
  function legPoints(c, hip) {
    var a = legAngles(c), th = a[0] * RUN.amp, up = th * Math.PI / 180, low = (th - Math.max(0, a[1])) * Math.PI / 180;
    var k = [hip[0] + LEG * Math.sin(up), hip[1] + LEG * Math.cos(up)];
    return [k, [k[0] + LEG * Math.sin(low), k[1] + LEG * Math.cos(low)]];
  }
  function runPose(c) {
    var depth = Math.max(legPoints(c, [0, 0])[1][1], legPoints(c + 0.5, [0, 0])[1][1]);
    var lift = RUN.flight * Math.max(0, Math.sin(((c * 2) % 1) * Math.PI)) * ((c % 0.5) > 0.22 ? 1 : 0.3);
    var hip = [-1, -depth - lift], le = RUN.lean * Math.PI / 180;
    var neck = [hip[0] + 12.5 * Math.sin(le), hip[1] - 12.5 * Math.cos(le)], head = [neck[0] + 4.2, neck[1] - 4.6];
    var a = legPoints(c, hip), b = legPoints(c + 0.5, hip), w = Math.sin(c * Math.PI * 4);
    var arms = [0, 2.4].map(function (o) {
      var e = [neck[0] - 10.5, neck[1] + 0.6 + o + w * 0.35];
      return [e, [e[0] - 10.5, e[1] + 0.6 + w * 0.8]];
    });
    return [hip, neck, head, a[0], a[1], b[0], b[1], arms[0][0], arms[0][1], arms[1][0], arms[1][1]];
  }
  function mix(a, b, t) { return a.map(function (p, i) { return [p[0] + (b[i][0] - p[0]) * t, p[1] + (b[i][1] - p[1]) * t]; }); }
  function xy(p) { return p[0].toFixed(2) + ',' + p[1].toFixed(2); }
  function limb(a, b, c, col, outline) {
    var d = 'M' + xy(a) + ' L' + xy(b) + ' L' + xy(c);
    return '<g fill="none" stroke-linecap="round" stroke-linejoin="round">' + (outline ? '<path d="' + d + '" stroke="#e9dfc6" stroke-width="5.8"/>' : '')
      + '<path d="' + d + '" stroke="' + (col || '#07090a') + '" stroke-width="3.6"/></g>';
  }
  function figure(p, wave, outline, xmas) {
    var hip = p[0], neck = p[1], head = p[2];
    var o = limb(hip, p[5], p[6], '#39465a', outline) + limb(neck, p[9], p[10], '#39465a', outline);
    var scarf = 'M' + xy([neck[0] - 1, neck[1] - 3]) + ' q-8,' + (-6 + wave * 2).toFixed(2) + ' -14,' + (-5 + wave).toFixed(2) + ' t-10,' + (-1 - wave * 2).toFixed(2);
    o += limb(hip, [(hip[0] + neck[0]) / 2, (hip[1] + neck[1]) / 2], neck, null, outline);
    o += '<path d="' + scarf + '" fill="none" stroke="' + (xmas ? '#2fae68' : '#e8705a') + '" stroke-width="2.8" stroke-linecap="round"/>';
    o += limb(hip, p[3], p[4], null, outline) + limb(neck, p[7], p[8], null, outline);
    if (outline) o += '<circle cx="' + head[0] + '" cy="' + head[1] + '" r="6.6" fill="#e9dfc6"/>';
    o += '<circle cx="' + head[0] + '" cy="' + head[1] + '" r="5.4" fill="#07090a"/><path d="M' + xy([head[0] - 2, head[1] - 1.5]) + ' h6.6" stroke="#f0c56a" stroke-width="1.8"/>';
    if (xmas) {
      o += '<g transform="translate(' + xy(head) + ')"><path d="M-7,-3 C-6,-13 2,-16 6,-11 C9,-8 10,-6 13,-3 C9,-6 7,-5 7,-3Z" fill="#d8323a" stroke="#10131a" stroke-width=".8"/>'
        + '<rect x="-7.6" y="-5" width="15.4" height="3.8" rx="1.9" fill="#fff" stroke="#10131a" stroke-width=".6"/><circle cx="13.4" cy="-2.4" r="2.8" fill="#fff" stroke="#10131a" stroke-width=".6"/></g>';
    }
    return o;
  }

  // The ninja and everything that moves with it, t seconds into a run of D seconds.
  function ninjaAt(t, D, xmas) {
    var slow = 0.22, tt = Math.min(t, D), u = tt - (D - slow);
    var run = tt < D - slow ? tt : (D - slow) + (u - 0.35 * u * u / slow);
    var c = run * RUN.rate, wave = Math.sin(c * Math.PI * 4), pose = runPose(c), ghosts = '', lines = '';
    var ease = function (x) { return x * x * (3 - 2 * x); };
    if (t >= D) {
      var k = t - D;
      pose = k <= 0.18 ? mix(pose, SKID, ease(Math.min(1, k / 0.18))) : mix(SKID, SIT, ease(Math.min(1, (k - 0.18) / 0.3)));
      wave *= Math.max(0, 1 - k / 0.4);
      if (k < 0.6) {
        for (var n = 0; n < 4; n++) {
          lines += '<circle cx="' + (12 + n * 5 + k * 40).toFixed(1) + '" cy="' + (-2 - (n % 2) * 3 - k * 7).toFixed(1) + '" r="' + (2 + k * 9 + (n % 3) * 0.5).toFixed(1) + '" fill="#e8f2f8" opacity="' + Math.max(0, 0.75 - k * 1.25).toFixed(2) + '"/>';
        }
      }
    } else {
      [[2, 0.09], [1, 0.2]].forEach(function (g) {
        ghosts += '<g transform="translate(' + (-g[0] * 11) + ',0)" opacity="' + g[1] + '">' + figure(runPose(c - g[0] * 0.09), wave, false, xmas) + '</g>';
      });
      [-24, -14, -5].forEach(function (y, n) {
        lines += '<path d="M' + (-20 - ((Math.floor(t * 400) + n * 13) % 18)) + ' ' + y + ' h-11" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".45"/>';
      });
      [[2, 0.18], [1, 0.32]].forEach(function (g) {
        var p = runPose(c - g[0] * 0.07);
        ghosts += '<g opacity="' + g[1] + '">' + limb(pose[0], p[3], p[4]) + limb(pose[0], p[5], p[6]) + '</g>';
      });
    }
    return { svg: lines + ghosts + figure(pose, wave, true, xmas), travel: run * 230 };
  }

  /* ---- The night behind the run ---- */

  function layerSvg(inner) {
    return '<svg class="yd-layer" viewBox="0 0 600 232" preserveAspectRatio="none">' + inner + '<g transform="translate(300,0)">' + inner + '</g></svg>';
  }
  function scenery(xmas) {
    var seed = 7;
    function rnd(a, b) { seed = (seed * 16807) % 2147483647; return a + (seed % (b - a + 1)); }
    var stars = '';
    for (var i = 0; i < (xmas ? 30 : 20); i++) stars += '<circle cx="' + rnd(3, 297) + '" cy="' + rnd(14, xmas ? 190 : 140) + '" r="' + (xmas ? [1, 1.3, 1.8][rnd(0, 2)] : 1.1) + '" fill="#f3ead8" opacity=".65"/>';
    var far, near, top = '', moon;
    if (xmas) {
      moon = '<div class="yd-moon yd-moon-xmas"></div>';
      var pine = function (x, y, s, c) { return '<path transform="translate(' + x + ',' + y + ') scale(' + s + ')" d="M0 -48L14 -26H7L18 -10H10L22 8H-22L-10 -10H-18L-7 -26H-14Z" fill="' + c + '"/>'; };
      far = stars + pine(95, 206, 0.5, '#174d38') + pine(190, 204, 0.42, '#174d38') + pine(212, 208, 0.55, '#174d38');
      near = pine(34, 214, 1, '#1f6b45') + pine(66, 222, 0.65, '#2a7d53') + pine(250, 214, 0.9, '#1f6b45') + '<path d="M0 218C75 196 225 240 300 218V240H0Z" fill="#e8f2f8"/>';
      top = '<path d="M0 8Q37 22 75 8T150 8T225 8T300 8" fill="none" stroke="#2f7a4c" stroke-width="1.5"/>';
      for (var x = 19, n = 0; x < 300; x += 37, n++) top += '<circle cx="' + x + '" cy="15" r="3.5" fill="' + ['#e5484d', '#f0c56a', '#5fcf8a', '#4fa8d8'][n % 4] + '"/>';
    } else {
      moon = '<div class="yd-moon"></div>';
      far = stars + '<g fill="#3a2347"><path d="M70 232V200L96 186L122 200V232ZM170 232V206L200 194L230 206V232Z"/></g>';
      near = '<g fill="#120f22"><path d="M18 232V190H62V232ZM8 192L40 174L72 192ZM24 176V158H56V176ZM16 160L40 144L64 160ZM30 146V132H50V146ZM24 134L40 122L56 134ZM196 232V210L226 196L256 210V232ZM0 232V222H300V232Z"/></g>';
    }
    return moon + layerSvg(far) + layerSvg(near) + (top ? layerSvg(top) : '');
  }

  /* ---- Popup ---- */

  var NAMES = { overall: 'Overall', staircase: 'Staircase', 'word-chain': 'Word Chain', madehere: 'MadeHere', orderup: 'OrderUp' };
  var opts = null;       // what the homepage knows: today, games, history(id), days(id), ready()
  var day = '';          // the day being shown
  var boards = {};       // view -> promise of the leaderboard answer
  var played = {};       // views already run once
  var dialog = null, notice = null, frame = 0, checking = false, checkedFor = '', turn = 0;

  function token() {
    var acct = root.EntendreAccount;
    if (!acct || !acct.ready) return Promise.resolve(null);
    return acct.ready().then(function () {
      var u = acct.session();
      return u ? u.getIdToken().then(function (t) { return { uid: u.uid, token: t }; }) : null;
    });
  }
  var demo = isDemo(root.location.hostname, root.location.search);

  function board(view) {
    if (demo) return Promise.resolve(sample(view));
    if (!boards[view]) {
      var date = day;
      boards[view] = token().then(function (who) {
        if (!who) return { me: null, entries: [] };
        return root.fetch('/api/leaderboard?date=' + date + '&view=' + view + '&limit=500', { headers: { Authorization: 'Bearer ' + who.token } })
          .then(function (r) { if (!r.ok) throw new Error('board ' + r.status); return r.json(); });
      });
      boards[view].catch(function () { delete boards[view]; });
    }
    return boards[view];
  }

  function xmasLook() { return doc.documentElement.getAttribute('data-look') === 'xmas'; }
  function calm() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }

  function build() {
    dialog = el('dialog', 'yd');
    dialog.setAttribute('aria-labelledby', 'yd-title');
    var x = el('button', 'yd-x', '\u00D7');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.onclick = function () { dialog.close(); };
    dialog.appendChild(x);
    var h = el('h2', '', 'Yesterday');
    h.id = 'yd-title';
    dialog.appendChild(h);
    var tabs = el('div', 'yd-tabs');
    tabs.setAttribute('role', 'tablist');
    VIEWS.forEach(function (v) {
      var b = el('button', '', NAMES[v]);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('data-view', v);
      b.onclick = function () { show(v); };
      tabs.appendChild(b);
    });
    dialog.appendChild(tabs);
    dialog.appendChild(el('div', 'yd-body'));
    dialog.addEventListener('close', function () {
      root.cancelAnimationFrame(frame);
      // The preview can be watched again and again.
      if (demo) { played = {}; return; }
      write(SEEN, day);
      removeNotice();
    });
    doc.body.appendChild(dialog);
  }

  function message(text, again) {
    var body = dialog.querySelector('.yd-body');
    body.textContent = '';
    var box = el('div', 'yd-empty');
    box.appendChild(el('p', '', text));
    if (again) {
      var b = el('button', 'yd-again', 'Try again');
      b.type = 'button';
      b.onclick = again;
      box.appendChild(b);
    }
    body.appendChild(box);
  }

  var current = '';
  function show(view) {
    current = view;
    root.cancelAnimationFrame(frame);
    Array.prototype.forEach.call(dialog.querySelectorAll('.yd-tabs button'), function (b) {
      b.setAttribute('aria-selected', String(b.getAttribute('data-view') === view));
    });
    message('Loading\u2026');
    var date = day;
    Promise.all([board(view), opts.ready()]).then(function (got) {
      if (current !== view || day !== date || !dialog.open) return;
      var s = stats(got[0], view);
      if (!s) {
        var had = view === 'overall' || opts.days(view).indexOf(date) >= 0;
        return message(had ? 'No leaderboard score for yesterday.' : 'Not played yesterday');
      }
      draw(view, s);
    }).catch(function () {
      if (current === view) message('Couldn\u2019t load yesterday\u2019s results.', function () { show(view); });
    });
  }

  function number(label) {
    var box = el('div');
    var b = el('b');
    box.appendChild(b);
    box.appendChild(el('span', '', label));
    return { box: box, b: b };
  }

  function draw(view, s) {
    var xmas = xmasLook(), D = duration(s.pct);
    var body = dialog.querySelector('.yd-body');
    body.textContent = '';
    var stage = el('div', 'yd-stage' + (xmas ? ' yd-xmas' : ''));
    stage.setAttribute('aria-hidden', 'true');
    stage.innerHTML = scenery(xmas)
      + '<div class="yd-conf"></div><div class="yd-ring"><div><b></b><span></span></div></div>'
      + '<div class="yd-ninja"><svg width="100" height="88" viewBox="-40 -58 80 70"></svg></div>';
    body.appendChild(stage);
    var ring = stage.querySelector('.yd-ring'), big = ring.querySelector('b'), small = ring.querySelector('span');
    var fig = stage.querySelector('.yd-ninja svg'), layers = stage.querySelectorAll('.yd-layer');
    var speeds = [0.4, 1, 0.7];

    var nums = el('div', 'yd-nums');
    var score = number(view === 'overall' ? 'score, of ' + 100 * opts.games.length : 'score, of 100');
    var rank = number('rank');
    var run = number('day streak');
    nums.appendChild(score.box);
    nums.appendChild(rank.box);
    nums.appendChild(run.box);
    body.appendChild(nums);
    run.b.textContent = demo ? 5 : streak(opts.days(view === 'overall' ? null : view), opts.today);
    var foot = el('div', 'yd-foot');
    body.appendChild(foot);
    // Read out only once, at the end.
    var said = el('p', 'sr-only');
    said.setAttribute('aria-live', 'polite');
    body.appendChild(said);

    small.textContent = s.pct == null ? 'only player' : 'of players beaten';
    var best = isNewBest(demo ? { '2000-01-01': view === 'overall' ? 300 : 90 } : opts.history(view === 'overall' ? null : view), day, s.score);
    var mark = stampFor(s);
    var landed = false, stamped = false;

    function counters(t) {
      var done = t >= D;
      var f = done ? 1 : 1 - Math.pow(1 - t / D, 1.6);
      var now = counting(s, f);
      big.textContent = s.pct == null ? (done ? '#1' : '\u2013') : now.pct + '%';
      var col = now.pct >= 71 ? '#f0c56a' : '#5fcf8a';
      ring.style.background = 'conic-gradient(' + col + ' ' + (now.pct || 0) + '%, rgba(255,255,255,.22) 0)';
      score.b.textContent = now.score;
      rank.b.textContent = '#' + now.rank + ' of ' + s.n;
    }
    function land() {
      landed = true;
      said.textContent = 'Score ' + s.score + ', rank ' + s.rank + ' of ' + s.n + (s.pct == null ? '' : ', ' + s.pct + '% of players beaten') + '.';
    }
    function stamp(anim) {
      stamped = true;
      if (mark) {
        var st = el('div', 'yd-stamp' + (anim ? ' yd-slam' : ''));
        st.style.color = mark.ink;
        st.appendChild(el('span', '', mark.text));
        foot.appendChild(st);
      }
      if (best) {
        var seal = el('div', 'yd-seal' + (anim ? ' yd-slam' : ''));
        seal.innerHTML = 'NEW<br>BEST';
        foot.appendChild(seal);
      }
      if (mark) said.textContent += ' ' + mark.text + '.';
      if (best) said.textContent += ' New best.';
      if (anim && s.pct >= 71 && s.n >= STAMP_MIN && !s.tiedAll) confetti(stage.querySelector('.yd-conf'));
    }
    function paint(t) {
      var n = ninjaAt(t, D, xmas);
      fig.innerHTML = n.svg;
      Array.prototype.forEach.call(layers, function (l, i) { l.style.left = (-100 + ((n.travel * speeds[i]) % 300) / 3) + '%'; });
      if (!landed) { counters(t); if (t >= D) land(); }
      if (!stamped && t >= D + 0.36) stamp(!played[view + day + 'done']);
    }

    if (calm() || played[view + day]) {
      played[view + day] = played[view + day + 'done'] = true;
      paint(D + 1);
      return;
    }
    played[view + day] = true;
    var t0 = null;
    frame = root.requestAnimationFrame(function step(ts) {
      if (t0 === null) t0 = ts;
      var t = (ts - t0) / 1000;
      paint(t);
      if (t < D + 0.6 && dialog.open) frame = root.requestAnimationFrame(step);
    });
  }

  function confetti(box) {
    var seed = 4;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < 30; i++) {
      var p = el('i');
      p.style.left = (2 + rnd() * 94).toFixed(1) + '%';
      p.style.top = (rnd() * 45).toFixed(1) + '%';
      p.style.background = ['#f0c56a', '#e5484d', '#5fcf8a', '#4fa8d8'][Math.floor(rnd() * 4)];
      p.style.setProperty('--turn', Math.round(rnd() * 360) + 'deg');
      p.style.animationDuration = (1.2 + rnd()).toFixed(2) + 's';
      box.appendChild(p);
    }
  }

  function open() {
    if (!dialog) build();
    dialog.showModal();
    show('overall');
  }

  function removeNotice() {
    if (notice) notice.remove();
    notice = null;
  }
  function addNotice() {
    if (notice) return;
    notice = el('button', 'yd-notice');
    notice.type = 'button';
    notice.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M7 3h10v5a5 5 0 0 1-10 0z M7 5H4v1a4 4 0 0 0 4 4 M17 5h3v1a4 4 0 0 1-4 4 M12 13v4 M8 21h8 M9 17h6v4H9z" fill="none" stroke="#f0c56a" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>'
      + '<span><strong>Your rank and score are in</strong><span>See how you stacked up yesterday</span></span>';
    notice.onclick = open;
    var main = doc.querySelector('main');
    main.insertBefore(notice, main.firstChild);
  }

  function forget() {
    boards = {}; played = {}; checkedFor = ''; checking = false; turn++;
    removeNotice();
  }

  // Called each time the homepage draws. Shows the notice only to someone who is on yesterday's board.
  function update(o) {
    opts = o;
    var y = shift(o.today, -1);
    if (y !== day) {
      day = y;
      forget();
      if (dialog && dialog.open) dialog.close();
    }
    if (demo) return addNotice();
    if (read(SEEN) === day) return removeNotice();
    // Once the board has confirmed it, a reload of the account history doesn't take it away.
    if (checkedFor === day) return addNotice();
    if (checking || o.days(null).indexOf(day) < 0) return;
    checking = true;
    var mine = turn;
    board('overall').then(function (body) {
      if (mine !== turn) return;
      checking = false;
      if (stats(body, 'overall')) { checkedFor = day; if (read(SEEN) !== day) addNotice(); }
      // Not signed in yet: ask again on the next draw.
      else delete boards.overall;
    }, function () { if (mine === turn) checking = false; });
  }

  // forget() is for a change of account: the numbers belong to whoever was signed in.
  root.KageYesterday = { update: update, forget: forget };
})(typeof window !== 'undefined' ? window : globalThis);
