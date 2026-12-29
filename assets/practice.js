/* Practice mode, shared by the games. A page opened with ?practice=1 runs a practice round: nothing is saved,
 * posted or counted. This file holds the popups, the "practice" bar and the once-ever feedback. */
(function (root) {
  'use strict';
  var SEEN = 'kd_practice_seen_';

  function isOn(search) { return /[?&]practice=1(&|$)/.test(search || ''); }

  // True only the first time ever for this game and kind of feedback ('wrong' or 'right').
  function first(game, kind, storage) {
    var key = SEEN + game + '_' + kind;
    try {
      storage = storage || root.localStorage;
      if (storage.getItem(key)) return false;
      storage.setItem(key, '1');
    } catch (e) { return false; }
    return true;
  }

  var api = { isOn: isOn, first: first };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  var doc = root.document;
  api.active = isOn(root.location.search);
  api.enter = function () { root.location.href = root.location.pathname + '?practice=1'; };
  api.reset = function () { if (isOn(root.location.search)) root.location.reload(); else api.enter(); };
  api.daily = function () { root.location.href = root.location.pathname; };

  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var open = null;
  function close() {
    if (!open) return;
    var o = open;
    open = null;
    o.node.close();
    o.node.remove();
  }

  /* opts: { title, text, actions: [{ label, primary, run }], onClose }. With no actions, tapping anywhere closes it. */
  api.popup = function (opts) {
    close();
    var node = el('dialog', 'kd-pop');
    var card = el('div', 'kd-pop-card');
    card.appendChild(el('h2', '', opts.title));
    if (opts.text) card.appendChild(el('p', '', opts.text));
    var tapOff = !(opts.actions && opts.actions.length);
    (opts.actions || []).forEach(function (a) {
      var b = el('button', 'kd-pop-btn' + (a.primary ? ' primary' : ''), a.label);
      b.type = 'button';
      b.onclick = function () { close(); a.run(); };
      card.appendChild(b);
    });
    if (tapOff) card.appendChild(el('p', 'kd-pop-hint', 'Tap anywhere to close'));
    node.appendChild(card);
    doc.body.appendChild(node);
    open = { node: node };
    var shownAt = Date.now();
    function dismiss() {
      // The tap or key that caused the popup must not also close it.
      if (!tapOff || Date.now() - shownAt < 450 || !open || open.node !== node) return;
      close();
      if (opts.onClose) opts.onClose();
    }
    node.addEventListener('click', dismiss);
    node.addEventListener('cancel', function (e) { e.preventDefault(); dismiss(); });
    node.addEventListener('keydown', function (e) { if (tapOff && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); dismiss(); } });
    if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur();
    node.showModal();
  };

  // The strip that says this is practice, with the way out.
  api.bar = function (onEnd) {
    var bar = doc.getElementById('kdPracticeBar');
    if (!bar) {
      bar = el('div', 'kd-practice-bar');
      bar.id = 'kdPracticeBar';
      bar.appendChild(el('span', '', 'Practice · nothing is saved'));
      var b = el('button', '', 'End practice');
      b.type = 'button';
      bar.appendChild(b);
      var chrome = doc.querySelector('.site-chrome');
      if (chrome && chrome.parentNode) chrome.parentNode.insertBefore(bar, chrome.nextSibling);
      else doc.body.insertBefore(bar, doc.body.firstChild);
      doc.body.classList.add('kd-practice');
    }
    bar.querySelector('button').onclick = onEnd;
    return bar;
  };

  // The closing popup: reset or go to today's puzzle.
  api.home = function () { root.location.href = '../index.html'; };

  api.finished = function (title, text) {
    api.popup({ title: title, text: text, actions: [
      { label: 'Reset practice', primary: true, run: api.reset },
      { label: 'Play daily', run: api.daily },
      { label: 'Back home', run: api.home },
    ] });
  };

  // Any element marked data-practice starts a practice round.
  doc.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-practice]') : null;
    if (t) { e.preventDefault(); api.enter(); }
  });

  root.KagePractice = api;
})(typeof window !== 'undefined' ? window : globalThis);
