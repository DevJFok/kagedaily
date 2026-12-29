/* Entendre account: optional Google sign-in through Firebase Auth.
 * Signed-in players' daily scores are saved under scores/<uid>/<date> in Realtime Database.
 * Anonymous Firebase sessions are used for private rooms and for leaderboard scores when not on Google.
 * Staging sets scoresInDatabase: false in its config: it keeps the database for private rooms only. Account scores
 * are saved through the score API, and read back through /api/my-scores. Production leaves it unset. */
(function (root) {
  'use strict';
  var app = null, auth = null, db = null;
  var readyResolve = null, readyPromise = new Promise(function (r) { readyResolve = r; });
  var listeners = [];
  var MY_SCORES_API = '/api/my-scores';
  var PROFILE_API = '/api/profile';
  var HANDLE_KEY = 'kagedaily_handle';
  var HANDLE_RE = /^[A-Za-z0-9_-]{3,16}$/;
  var ADJECTIVES = [
    'Swift', 'Bright', 'Calm', 'Bold', 'Keen', 'Lucky', 'Quiet', 'Wild', 'Clever', 'Brave',
    'Nimble', 'Sunny', 'Cosmic', 'Hidden', 'Rapid', 'Gentle', 'Mighty', 'Silver', 'Coral', 'Amber'
  ];
  var NOUNS = [
    'Otter', 'Kite', 'Pine', 'Fox', 'Heron', 'Maple', 'Sparrow', 'Cedar', 'Finch', 'River',
    'Comet', 'Pebble', 'Willow', 'Falcon', 'Orchid', 'Badger', 'Harbor', 'Canyon', 'Lumen', 'Quill'
  ];

  function cfg() { return root.ENTENDRE_FIREBASE || {}; }
  function configured() {
    var c = cfg();
    return !!(c.apiKey && root.firebase && root.firebase.auth);
  }
  function scoresFromApi() { return cfg().scoresInDatabase === false; }

  // Starts Firebase once. Returns false if the config is blank or the SDK did not load.
  function init() {
    if (app) return true;
    if (!configured()) return false;
    app = root.firebase.apps.length ? root.firebase.app() : root.firebase.initializeApp(cfg());
    auth = app.auth();
    // Account scores use Realtime Database only when the config has a database URL and does not turn it off.
    // Staging turns it off: its database is for private rooms, and the score API saves account scores.
    db = cfg().databaseURL && !scoresFromApi() && root.firebase.database ? app.database() : null;
    auth.onAuthStateChanged(function (u) {
      if (readyResolve) { readyResolve(u); readyResolve = null; }
      var signed = current();
      listeners.forEach(function (cb) { try { cb(signed); } catch (e) { /* ignore listener errors */ } });
    });
    return true;
  }

  // Resolves with the first auth state (a Google user, an anonymous user, or null).
  function ready() { init(); return readyPromise; }

  // The signed-in Google user, or null. Anonymous sessions do not count.
  function current() {
    init();
    var u = app && auth.currentUser;
    return u && !u.isAnonymous ? u : null;
  }

  // Any Firebase user, including anonymous (for leaderboard score posts).
  function session() {
    init();
    return (app && auth.currentUser) || null;
  }

  // Google user if present, otherwise sign in anonymously so daily scores can join the board.
  function ensurePlayer() {
    if (!init()) return Promise.reject(new Error('Sign-in is not set up yet.'));
    return ready().then(function () {
      var u = auth.currentUser;
      if (u) return u;
      return auth.signInAnonymously().then(function (cred) { return cred.user; });
    });
  }

  function onChange(cb) { listeners.push(cb); }

  function signIn() {
    if (!init()) return Promise.reject(new Error('Sign-in is not set up yet.'));
    var provider = new root.firebase.auth.GoogleAuthProvider();
    // A guest who signs in keeps the same account id, so their scores, streak and name come with them.
    // If that Google account already exists, sign in to it as it is.
    var guest = auth.currentUser;
    var popup = guest && guest.isAnonymous && guest.linkWithPopup
      ? guest.linkWithPopup(provider).then(afterLink, function (e) {
        if (e && e.code === 'auth/credential-already-in-use' && e.credential) return auth.signInWithCredential(e.credential);
        throw e;
      })
      : auth.signInWithPopup(provider);
    return popup.catch(function (e) {
      if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) {
        return auth.signInWithRedirect(provider);
      }
      throw e;
    });
  }

  // Linking does not fire the auth state listener, and the old token still says guest.
  function afterLink(cred) {
    var u = cred.user;
    var google = (u.providerData || [])[0] || {};
    var named = !u.displayName && google.displayName && u.updateProfile
      ? u.updateProfile({ displayName: google.displayName }) : Promise.resolve();
    return named.then(function () { return u.getIdToken(true); }).then(function () {
      var signed = current();
      listeners.forEach(function (cb) { try { cb(signed); } catch (e) { /* ignore listener errors */ } });
      return cred;
    });
  }

  function signOut() { return init() ? auth.signOut() : Promise.resolve(); }

  function validHandle(raw) {
    var h = String(raw == null ? '' : raw).trim().slice(0, 16);
    return HANDLE_RE.test(h) ? h : '';
  }

  function randomHandle() {
    var adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
    var noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
    var num = 10 + Math.floor(Math.random() * 90);
    return adj + noun + num;
  }

  function readStoredHandle() {
    try {
      return validHandle(root.localStorage && root.localStorage.getItem(HANDLE_KEY));
    } catch (e) { return ''; }
  }

  function writeStoredHandle(handle) {
    try {
      if (root.localStorage) root.localStorage.setItem(HANDLE_KEY, handle);
    } catch (e) { /* private mode */ }
  }

  // Local chosen/random handle used on score posts and the homepage editor.
  function localHandle() {
    var existing = readStoredHandle();
    if (existing) return existing;
    var made = randomHandle();
    writeStoredHandle(made);
    return made;
  }

  function setLocalHandle(raw) {
    var handle = validHandle(raw);
    if (!handle) return '';
    writeStoredHandle(handle);
    return handle;
  }

  function authHeaders(idToken) {
    var headers = { 'Content-Type': 'text/plain;charset=utf-8', Authorization: 'Bearer ' + idToken };
    return headers;
  }

  // Loads the server handle when signed in (Google or anonymous); falls back to local.
  function loadHandle() {
    var u = session();
    if (!u || !root.fetch) return Promise.resolve(localHandle());
    return u.getIdToken().then(function (token) {
      return root.fetch(PROFILE_API, { headers: { Authorization: 'Bearer ' + token } });
    }).then(function (res) { return res.ok ? res.json() : null; })
      .then(function (body) {
        var remote = body && body.ok ? validHandle(body.handle) : '';
        if (remote) { writeStoredHandle(remote); return remote; }
        return localHandle();
      }, function () { return localHandle(); });
  }

  // Saves a chosen handle for Google (or anonymous) players. Updates today's board row on the server.
  function saveHandle(raw) {
    var handle = validHandle(raw);
    if (!handle) return Promise.reject(new Error('bad handle'));
    return ensurePlayer().then(function (u) {
      return u.getIdToken().then(function (token) {
        return root.fetch(PROFILE_API, {
          method: 'POST',
          headers: authHeaders(token),
          body: JSON.stringify({ handle: handle }),
        });
      });
    }).then(function (res) { return res.json(); })
      .then(function (body) {
        if (!(body && body.ok && body.handle)) throw new Error((body && body.error) || 'save failed');
        writeStoredHandle(body.handle);
        return body.handle;
      });
  }

  // Saves one daily score for the signed-in user. Resolves with { ok, message } so the results card can say what happened.
  function saveDailyScore(date, a, b, score) {
    if (!init()) return Promise.resolve({ ok: false, message: 'Account saving isn’t set up on this device.' });
    // Wait for Firebase to finish restoring the saved sign-in before deciding.
    return ready().then(function () { return saveOnce(date, a, b, score); });
  }

  function saveOnce(date, a, b, score) {
    var raw = auth.currentUser;
    if (root.console && console.info) console.info('[Entendre account]', { signedIn: !!raw, anonymous: !!(raw && raw.isAnonymous), uid: raw ? raw.uid : null, providers: raw ? (raw.providerData || []).map(function (p) { return p.providerId; }) : [] });
    if (!raw) return Promise.resolve({ ok: false, message: 'This page doesn’t see your Google sign-in. Reload the page, then play again.' });
    if (raw.isAnonymous) return Promise.resolve({ ok: false, message: 'This page is using a guest session, not your Google account.' });
    // Account scores not kept in the database (staging): the score API records the score for this account.
    if (!db) return Promise.resolve({ ok: true, message: 'Saved to your account.' });
    var u = raw;
    var stamp = root.firebase.database.ServerValue.TIMESTAMP;
    var ref = db.ref('scores/' + u.uid + '/' + date);
    // The first finished daily on the account counts. Later plays on other devices do not replace it.
    return ref.once('value').then(function (snap) {
      if (snap.exists()) return { ok: false, message: 'Your account already has a score for today.' };
      return ref.set({ score: score, a: a, b: b, at: stamp }).then(function () {
        return { ok: true, message: 'Saved to your account.' };
      });
    }).catch(function (e) {
      return { ok: false, message: 'Couldn’t save to your account' + (e && e.code ? ' (' + e.code + ')' : '') + '.' };
    });
  }

  // Staging: the account's scores from the score API, using the player's sign-in token.
  function loadScoresFromApi(u, gameId) {
    var url = MY_SCORES_API + (gameId ? '?game=' + encodeURIComponent(gameId) : '');
    return u.getIdToken().then(function (idToken) {
      return root.fetch(url, { headers: { Authorization: 'Bearer ' + idToken } });
    }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (body) {
      return body && body.ok && body.scores ? body.scores : null;
    }).catch(function () { return null; });
  }

  // Resolves with { 'YYYY-MM-DD': score } for the signed-in user, or null if nobody is signed in or the read fails.
  // gameId picks another game's history (score API only); without it this reads Entendre.
  function loadScores(gameId) {
    var u = current();
    if (!u || !init()) return Promise.resolve(null);
    if (scoresFromApi()) return loadScoresFromApi(u, gameId);
    if (gameId) return Promise.resolve(null); // the database copy only holds Entendre
    if (!db) return Promise.resolve(null);
    return db.ref('scores/' + u.uid).once('value').then(function (snap) {
      var v = snap.val() || {}, out = {};
      Object.keys(v).forEach(function (d) { if (v[d] && typeof v[d].score === 'number') out[d] = v[d].score; });
      return out;
    }, function () { return null; });
  }

  root.EntendreAccount = {
    init: init, ready: ready, current: current, session: session, ensurePlayer: ensurePlayer,
    onChange: onChange, signIn: signIn, signOut: signOut,
    localHandle: localHandle, setLocalHandle: setLocalHandle, loadHandle: loadHandle, saveHandle: saveHandle,
    saveDailyScore: saveDailyScore, loadScores: loadScores
  };
})(window);
