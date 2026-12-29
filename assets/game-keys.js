/* On-screen keyboard for the word games, laid out like the iPhone keyboard. Touch screens only,
   so the phone keyboard (and its extra toolbar) never covers the board. Desktop keeps the normal input. */
(function (root) {
  'use strict';
  function isTouch() {
    try { return !!root.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; }
  }
  // Our own blinking bar, because the box is never focused on a phone so there is no real one.
  function addCaret(input) {
    var box = input.parentNode;
    var bar = document.createElement('span');
    bar.className = 'kd-caret';
    bar.setAttribute('aria-hidden', 'true');
    box.classList.add('kd-caret-box');
    box.appendChild(bar);
    var measure = document.createElement('canvas').getContext('2d');
    function place() {
      var style = root.getComputedStyle(input);
      var pad = parseFloat(style.paddingLeft) || 0;
      var text = String(input.value).toLowerCase();
      measure.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      var wide = text ? measure.measureText(text).width + (parseFloat(style.letterSpacing) || 0) * text.length : -3;
      var most = input.offsetWidth - (parseFloat(style.paddingRight) || 0);
      bar.style.left = (input.offsetLeft + Math.min(pad + wide + 1, most)) + 'px';
      bar.style.top = (input.offsetTop + input.offsetHeight / 2) + 'px';
      bar.hidden = input.disabled;
    }
    // The games also set the value in code (to clear it), which fires no event.
    var native = Object.getOwnPropertyDescriptor(root.HTMLInputElement.prototype, 'value');
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: function () { return native.get.call(this); },
      set: function (v) { native.set.call(this, v); place(); },
    });
    input.addEventListener('input', place);
    if (root.MutationObserver) new root.MutationObserver(place).observe(input, { attributes: true, attributeFilter: ['disabled'] });
    if (root.ResizeObserver) new root.ResizeObserver(place).observe(input);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
    place();
  }
  function mount(host, input, onEnter) {
    if (!isTouch() || !host || !input) return false;
    var pad = document.createElement('div');
    pad.className = 'kd-keys';
    pad.setAttribute('aria-label', 'Keyboard');
    function changed() { input.dispatchEvent(new Event('input', { bubbles: true })); }
    function press(key) {
      if (input.disabled) return;
      if (key === 'enter') { if (onEnter) onEnter(); return; }
      if (key === 'back') input.value = input.value.slice(0, -1);
      else if (input.value.length < 30) input.value += key;
      changed();
    }
    function row() {
      var el = document.createElement('div');
      el.className = 'kd-row';
      pad.appendChild(el);
      return el;
    }
    var buttons = [];
    function add(el, key, text, cls, label) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'kd-key' + (cls ? ' ' + cls : '');
      b.textContent = text;
      b.setAttribute('aria-label', label || key);
      if (!cls) b.setAttribute('data-pop', text);
      b.kdKey = key;
      // Screen readers and switch control send a click with no touch or mouse press behind it.
      b.addEventListener('click', function (e) { if (e.detail === 0) press(key); });
      buttons.push(b);
      el.appendChild(b);
    }
    function gap(el, cls) {
      var s = document.createElement('span');
      s.className = cls;
      el.appendChild(s);
    }
    ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].forEach(function (letters, i) {
      var el = row();
      if (i === 2) gap(el, 'kd-gap');
      letters.split('').forEach(function (k) { add(el, k, k); });
      if (i === 2) add(el, 'back', '⌫', 'kd-back', 'Delete');
    });
    var last = row();
    gap(last, 'kd-side');
    add(last, 'enter', 'space', 'kd-space', 'Space, enters the word');
    add(last, 'enter', '✓', 'kd-return', 'Enter');
    // Like the phone keyboard, there are no dead spots: a tap between keys goes to the closest one.
    function nearest(x, y) {
      var best = null, bestD = Infinity;
      for (var i = 0; i < buttons.length; i++) {
        var r = buttons[i].getBoundingClientRect();
        var dx = Math.max(r.left - x, 0, x - r.right);
        var dy = Math.max(r.top - y, 0, y - r.bottom);
        var d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = buttons[i]; }
      }
      return best;
    }
    var held = {};
    function down(id, x, y, target) {
      var b = (target && target.kdKey && target) || nearest(x, y);
      if (!b) return;
      up(id);
      var h = held[id] = { b: b };
      clearTimeout(b.kdOff);
      b.classList.add('down');
      press(b.kdKey);
      // Holding delete keeps deleting.
      if (b.kdKey === 'back') {
        h.wait = setTimeout(function () {
          h.repeat = setInterval(function () { press('back'); }, 90);
        }, 450);
      }
    }
    function up(id) {
      var h = held[id];
      if (!h) return;
      delete held[id];
      clearTimeout(h.wait);
      clearInterval(h.repeat);
      h.b.kdOff = setTimeout(function () { h.b.classList.remove('down'); }, 70);
    }
    // Touch events report every finger, so a second tap that lands before the first lifts still counts.
    // Cancelling them also stops the browser treating quick taps as a zoom or scroll gesture.
    function eachTouch(e, fn) {
      if (e.cancelable) e.preventDefault();
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        fn(t.identifier, t.clientX, t.clientY, t.target);
      }
    }
    pad.addEventListener('touchstart', function (e) { eachTouch(e, down); }, { passive: false });
    pad.addEventListener('touchend', function (e) { eachTouch(e, up); }, { passive: false });
    pad.addEventListener('touchcancel', function (e) { eachTouch(e, up); }, { passive: false });
    pad.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      e.preventDefault();
      down('mouse', e.clientX, e.clientY, e.target);
    });
    root.addEventListener('pointerup', function (e) { if (e.pointerType === 'mouse') up('mouse'); });
    host.appendChild(pad);
    input.readOnly = true;
    input.setAttribute('inputmode', 'none');
    // The box only displays what is typed. Focusing it would make the phone redo its caret and scroll work on each letter.
    input.setAttribute('tabindex', '-1');
    input.style.pointerEvents = 'none';
    input.focus = function () {};
    addCaret(input);
    // A paired hardware keyboard still works.
    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey || input.disabled || !input.offsetParent) return;
      if (/^[a-z]$/i.test(e.key)) press(e.key.toLowerCase());
      else if (e.key === 'Backspace') press('back');
      else if (e.key === 'Enter' && e.target !== input) press('enter');
    });
    return true;
  }
  root.KageKeys = { mount: mount, isTouch: isTouch };
})(window);
