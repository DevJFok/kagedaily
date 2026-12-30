// Keeps the archived games out of the way for now. This is a soft lock for casual visitors, not security:
// it runs in the browser, so someone who knows how can get past it.
(function () {
  var KEY = 'kd_archive_ok';
  var HASH = '341b5ac6691b9ea4f59f8803c434139e894f5e14347f4959fe97d7ad16f7f7f9';
  function unlocked() {
    try { return localStorage.getItem(KEY) === HASH; } catch (e) { return false; }
  }
  if (unlocked()) return;
  var onArchive = /^\/archive(\/(index\.html)?)?$/.test(location.pathname);
  if (!onArchive) {
    // Game pages send a locked visitor to the Archive, so none of the game runs behind the popup.
    document.documentElement.style.visibility = 'hidden';
    location.replace('/archive/?next=' + encodeURIComponent(location.pathname + location.search + location.hash));
    return;
  }
  document.documentElement.classList.add('archive-locked');
  var style = document.createElement('style');
  style.textContent = '.archive-locked main,.archive-locked .foot{visibility:hidden}'
    + '.gate{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(12,11,10,.86)}'
    + '.gate form{width:100%;max-width:320px;background:#1d1b19;color:#f3ead8;border:1px solid rgba(244,239,230,.16);border-radius:16px;padding:20px;display:grid;gap:12px}'
    + '.gate h2{margin:0;font-size:20px}.gate p{margin:0;color:#b7b1a6;font-size:14px}.gate .gate-error{color:#ff8a7a;min-height:1.2em}'
    + '.gate input,.gate button{font:inherit;font-size:16px;border-radius:10px;padding:12px;border:1px solid rgba(244,239,230,.2)}'
    + '.gate input{background:#f3ead8;color:#1a1408}.gate button{background:#f0c56a;color:#1a1408;font-weight:700;cursor:pointer}'
    + '.gate a{color:#b7b1a6;font-size:14px;text-align:center}';
  document.head.appendChild(style);

  // Only send people back to an archived game on this site.
  function nextPage() {
    var next = new URLSearchParams(location.search).get('next') || '';
    return /^\/(entendre|which-first|gallery|stock|breach)\/(index\.html)?([?#].*)?$/.test(next) ? next : '';
  }
  function digest(text) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    });
  }
  document.addEventListener('DOMContentLoaded', function () {
    var gate = document.createElement('div');
    gate.className = 'gate';
    gate.innerHTML = '<form role="dialog" aria-modal="true" aria-labelledby="gate-title"><h2 id="gate-title">Archive is locked</h2>'
      + '<p>Enter the password to open it.</p>'
      + '<input type="password" id="gate-input" aria-label="Password" autocomplete="off" autocapitalize="none" required>'
      + '<p class="gate-error" role="alert"></p><button type="submit">Open</button><a href="/index.html">Back home</a></form>';
    document.body.appendChild(gate);
    var input = gate.querySelector('input');
    var error = gate.querySelector('.gate-error');
    gate.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      // Phones capitalise the first letter and add spaces, so both are ignored.
      digest(input.value.trim().toLowerCase()).then(function (got) {
        if (got !== HASH) { error.textContent = 'Wrong password.'; input.value = ''; input.focus(); return; }
        try { localStorage.setItem(KEY, HASH); } catch (err) { /* private browsing: stays open for this view only */ }
        var next = nextPage();
        if (next) { location.replace(next); return; }
        gate.remove();
        document.documentElement.classList.remove('archive-locked');
      });
    });
    input.focus();
  });
})();
