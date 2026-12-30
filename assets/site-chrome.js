/* Shared site chrome: hamburger menu + optional Google auth via EntendreAccount. */
(function (root) {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function closeMenu(btn, menu) {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function initMenu() {
    var btn = $('site-menu-btn');
    var menu = $('site-menu');
    if (!btn || !menu) return;

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = menu.hidden;
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        var first = menu.querySelector('a');
        if (first) first.focus();
      }
    });

    document.addEventListener('click', function () { closeMenu(btn, menu); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeMenu(btn, menu);
    });
    menu.addEventListener('click', function (e) { e.stopPropagation(); });
  }

  function signedIn(acct) {
    return !!(acct && acct.current && acct.current());
  }

  function renderAuth(acct) {
    var btn = $('auth-btn');
    var status = $('auth-status');
    if (!btn) return;
    var user = acct && acct.current ? acct.current() : null;
    btn.hidden = false;
    if (!user) {
      // Keep the center brand clear: no guest label, only the Sign in control.
      if (status) { status.textContent = ''; status.hidden = true; }
      // Narrow phones show just "Sign in" so the button cannot run into the site name.
      btn.innerHTML = 'Sign in<span class="sc-long"> with Google</span>';
    } else {
      var first = (user.displayName || '').split(' ')[0] || 'player';
      if (status) { status.hidden = false; status.textContent = 'Signed in as ' + first; }
      btn.textContent = 'Sign out';
    }
  }

  function showError(msg) {
    var el = $('auth-error');
    if (!el) return;
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function initAuth(onChange) {
    if (document.body.getAttribute('data-site-chrome-auth') === 'off') return null;
    var acct = root.EntendreAccount;
    var btn = $('auth-btn');
    if (!acct || !btn) return null;

    function refresh() {
      renderAuth(acct);
      if (typeof onChange === 'function') {
        try { onChange(acct.current ? acct.current() : null); } catch (e) { /* page handler */ }
      }
    }

    btn.addEventListener('click', function () {
      showError('');
      // A game can ask for a round to be finished first (a change of account mid-round would lose it).
      var wait = !signedIn(acct) && root.KageSignInBlock && root.KageSignInBlock();
      if (wait) { showError(wait); return; }
      var pending = signedIn(acct) ? acct.signOut() : acct.signIn();
      pending.catch(function () { showError('Couldn’t sign in. Try again.'); });
    });

    if (acct.init()) {
      acct.onChange(refresh);
      refresh();
    }
    return { refresh: refresh, signedIn: function () { return signedIn(acct); } };
  }

  function init(opts) {
    initMenu();
    return initAuth(opts && opts.onAuthChange);
  }

  root.SiteChrome = { init: init, renderAuth: renderAuth, showError: showError };
})(typeof window !== 'undefined' ? window : globalThis);
