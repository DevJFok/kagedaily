/* Staging only. Turns on Firebase App Check (Fraud Defense, formerly reCAPTCHA Enterprise) and adds the
 * App Check token to every /api/ request. Copied into staging-site/entendre/ by scripts/build-staging-site.js.
 * Production does not load this file.
 * Loaded before review-queue.js, so the fetch wrapper is in place before any game script keeps a copy of fetch.
 * App Check itself starts on the page load event, once the Firebase scripts at the end of the page have run.
 * The token is kept in memory so requests sent while the page is closing (keepalive) still carry it without waiting. */
(function (root) {
  'use strict';
  var SITE_KEY = '6LfRAj8uAAAAAJ_1-ziGFjwrvZtHdf8Li4xU1Jmb';
  var token = null;
  // The first requests of a page can be made before there is a token. They wait for it, but not for long.
  var FIRST_TOKEN_MS = 4000, gotToken;
  var firstToken = new Promise(function (done) { gotToken = done; });

  function start() {
    try {
      if (!root.firebase || !root.firebase.appCheck) { gotToken(); return; }
      if (root.EntendreAccount && root.EntendreAccount.init) root.EntendreAccount.init();
      if (!root.firebase.apps.length) root.firebase.initializeApp(root.ENTENDRE_FIREBASE);
      var ac = root.firebase.appCheck();
      ac.activate(new root.firebase.appCheck.ReCaptchaEnterpriseProvider(SITE_KEY), true);
      ac.onTokenChanged(function (t) { token = t && t.token ? t.token : token; });
      ac.getToken(false).then(function (t) { token = t.token; gotToken(); }, function () { gotToken(); /* requests go without it */ });
    } catch (e) { gotToken(); /* App Check unavailable: the game still works */ }
  }

  function isApi(input) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf(root.location.origin) === 0) url = url.slice(root.location.origin.length);
    return url.indexOf('/api/') === 0;
  }

  var origFetch = root.fetch.bind(root);
  function send(input, init) {
    try {
      if (token) {
        init = Object.assign({}, init);
        var headers = new Headers(init.headers || (typeof input !== 'string' && input.headers) || {});
        headers.set('X-Firebase-AppCheck', token);
        // The test robot says so, to keep its rounds out of real players' rankings.
        try { if (root.localStorage.getItem('kd_test') === '1') headers.set('X-KD-Test', '1'); } catch (e) { /* storage blocked */ }
        init.headers = headers;
      }
    } catch (e) { /* send the request unchanged */ }
    return origFetch(input, init);
  }

  root.fetch = function (input, init) {
    var api = false;
    try { api = isApi(input); } catch (e) { /* not ours */ }
    if (!api) return origFetch(input, init);
    // A request sent as the page closes can't wait.
    if (token || (init && init.keepalive)) return send(input, init);
    var patience = new Promise(function (done) { root.setTimeout(done, FIRST_TOKEN_MS); });
    return Promise.race([firstToken, patience]).then(function () { return send(input, init); });
  };

  if (document.readyState === 'complete') start();
  else root.addEventListener('load', start);
})(window);
