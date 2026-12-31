/* What MadeHere shows when the browser cannot draw 3D: a message, then steps to turn 3D on.
   A website cannot change the setting itself. */
(function (root) {
  'use strict';

  var RETRY_KEY = 'kd_mh_3d_retry';
  var MESSAGE = 'This game needs 3D graphics, which this browser has turned off. Try another browser or device.';
  var GUIDES = [
    { id: 'ios', name: 'iPhone or iPad', steps: ['In Safari, open the page menu in the address bar.', 'Turn off Lockdown Mode for this website.', 'Tap Refresh. Using another browser app? Open this page in Safari first.'] },
    { id: 'android', name: 'Android', steps: ['Update your browser from the Play Store.', 'Tap Refresh. There is no 3D switch on phones, so if it still fails, try another device.'] },
    { id: 'chrome', name: 'Chrome (computer)', steps: ['Open Settings, then System.', 'Turn on “Use graphics acceleration when available”.', 'Select Relaunch.'] },
    { id: 'edge', name: 'Edge (computer)', steps: ['Open Settings, then System and performance.', 'Turn on “Use graphics acceleration when available”.', 'Restart Edge.'] },
    { id: 'firefox', name: 'Firefox (computer)', steps: ['Open Settings, then General, then Performance.', 'Untick “Use recommended performance settings”.', 'Tick “Use hardware acceleration when available” and restart Firefox.'] },
    { id: 'safari', name: 'Safari (Mac)', steps: ['Open Safari, Settings, then Websites.', 'Choose Lockdown Mode and turn it off for this website.', 'Come back here and tap Refresh.'] }
  ];

  // Which guide fits this visitor; '' when we cannot tell. iPads can call themselves a Mac.
  function detect(ua, touchPoints) {
    ua = String(ua || '');
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'ios';
    if (/Android/.test(ua)) return 'android';
    if (/Edg\//.test(ua)) return 'edge';
    if (/Firefox\//.test(ua)) return 'firefox';
    if (/Chrome\//.test(ua)) return 'chrome';
    if (/Macintosh/.test(ua) && /Safari\//.test(ua)) return 'safari';
    return '';
  }

  function store(value) {
    try {
      if (value === undefined) return root.sessionStorage.getItem(RETRY_KEY);
      if (value) root.sessionStorage.setItem(RETRY_KEY, value);
      else root.sessionStorage.removeItem(RETRY_KEY);
    } catch (e) { /* storage blocked: Refresh still reloads */ }
    return null;
  }

  function show(start) {
    var doc = start.ownerDocument;
    var card = start.querySelector('.kd-card');
    var box = card.querySelector('.kd-buttons');
    var meta = card.querySelector('.meta');
    var logo = card.querySelector('.kd-logo');
    var still = !!store();
    var calm = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var mine = detect(root.navigator.userAgent, root.navigator.maxTouchPoints);
    store('');

    function el(tag, cls, text) {
      var n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (text) n.textContent = text;
      if (tag === 'button') n.type = 'button';
      return n;
    }
    function pair(left, right) {
      var row = el('div', 'no3d-row');
      row.appendChild(left);
      row.appendChild(right);
      return row;
    }
    // The popup grows or shrinks smoothly instead of jumping.
    function resize(change) {
      var from = card.offsetHeight;
      change();
      if (calm || !card.animate) return;
      var to = card.offsetHeight;
      if (from !== to) card.animate([{ height: from + 'px', overflow: 'hidden' }, { height: to + 'px', overflow: 'hidden' }], { duration: 260, easing: 'ease-out' });
    }

    function intro() {
      start.classList.remove('no3d-all', 'no3d-help');
      if (logo) logo.hidden = false;
      meta.textContent = MESSAGE;
      box.textContent = '';
      var turnOn = el('button', 'btn', 'Turn on 3D graphics');
      var home = el('a', 'btn primary', 'Play the other games');
      home.href = '/';
      turnOn.addEventListener('click', function () { resize(function () { help(false); }); });
      box.appendChild(pair(turnOn, home));
    }

    function help(failed) {
      start.classList.add('no3d-help');
      if (logo) logo.hidden = true;
      meta.textContent = mine ? 'Turn on 3D graphics, then tap Refresh.' : 'Pick your device or browser.';
      box.textContent = '';
      var list = GUIDES.slice().sort(function (a, b) { return (b.id === mine) - (a.id === mine); });
      var sections = list.map(function (guide) {
        var d = el('details', 'no3d-guide');
        d.setAttribute('name', 'no3d');
        d.open = guide.id === mine;
        d.hidden = !!mine && guide.id !== mine;
        var summary = el('summary', '', guide.name);
        var steps = el('ol');
        guide.steps.forEach(function (s) { steps.appendChild(el('li', '', s)); });
        d.appendChild(summary);
        d.appendChild(steps);
        summary.addEventListener('click', function (event) {
          event.preventDefault();
          var opening = !d.open;
          resize(function () {
            sections.forEach(function (other) { other.open = false; });
            d.open = opening;
          });
        });
        box.appendChild(d);
        return d;
      });
      if (mine) {
        var others = el('button', 'btn no3d-wide', 'Other devices');
        others.addEventListener('click', function () {
          resize(function () {
            start.classList.add('no3d-all');
            sections.forEach(function (d) { d.hidden = false; });
            others.hidden = true;
          });
        });
        box.appendChild(others);
      } else {
        start.classList.add('no3d-all');
      }
      if (failed) {
        var note = el('p', 'no3d-still', '3D graphics are still off.');
        note.setAttribute('role', 'alert');
        box.appendChild(note);
      }
      var back = el('button', 'btn', 'Back');
      var again = el('button', 'btn primary', 'Refresh');
      back.addEventListener('click', function () { resize(intro); });
      again.addEventListener('click', function () {
        again.textContent = 'Checking…';
        again.disabled = true;
        store('1');
        root.setTimeout(function () { root.location.reload(); }, 500);
      });
      box.appendChild(pair(back, again));
    }

    if (still) help(true);
    else intro();
  }

  var api = { show: show, detect: detect, GUIDES: GUIDES, clear: function () { store(''); } };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MadeHereNo3D = api;
})(typeof window === 'object' ? window : globalThis);
