/* On-screen keyboard for the word games, laid out like the iPhone keyboard. Touch screens only,
   so the phone keyboard (and its extra toolbar) never covers the board. Desktop keeps the normal input. */
(function (root) {
  'use strict';
  function isTouch() {
    try { return !!root.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; }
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
      else if (input.value.length < 24) input.value += key;
      changed();
    }
    function row() {
      var el = document.createElement('div');
      el.className = 'kd-row';
      pad.appendChild(el);
      return el;
    }
    function add(el, key, text, cls, label) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'kd-key' + (cls ? ' ' + cls : '');
      b.textContent = text;
      b.setAttribute('aria-label', label || key);
      if (!cls) b.setAttribute('data-pop', text);
      function up() { setTimeout(function () { b.classList.remove('down'); }, 90); }
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); b.classList.add('down'); press(key); });
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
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
    host.appendChild(pad);
    input.readOnly = true;
    input.setAttribute('inputmode', 'none');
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
