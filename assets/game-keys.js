/* On-screen keyboard for the word games. Touch screens only, so the phone keyboard
   (and its extra toolbar) never covers the board. Desktop keeps the normal input. */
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
      if (key === 'back') input.value = input.value.slice(0, -1);
      else if (input.value.length < 20) input.value += key;
      changed();
    }
    ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].forEach(function (letters, i) {
      var row = document.createElement('div');
      row.className = 'kd-row';
      letters.split('').concat(i === 2 ? ['back'] : []).forEach(function (key) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'kd-key' + (key === 'back' ? ' kd-back' : '');
        b.textContent = key === 'back' ? '⌫' : key.toUpperCase();
        b.setAttribute('aria-label', key === 'back' ? 'Delete' : key);
        b.addEventListener('pointerdown', function (e) { e.preventDefault(); press(key); });
        row.appendChild(b);
      });
      pad.appendChild(row);
    });
    host.appendChild(pad);
    input.readOnly = true;
    input.setAttribute('inputmode', 'none');
    // A paired hardware keyboard still works.
    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey || input.disabled || !input.offsetParent) return;
      if (/^[a-z]$/i.test(e.key)) press(e.key.toLowerCase());
      else if (e.key === 'Backspace') press('back');
      else if (e.key === 'Enter' && onEnter && e.target !== input) onEnter();
    });
    return true;
  }
  root.KageKeys = { mount: mount, isTouch: isTouch };
})(window);
