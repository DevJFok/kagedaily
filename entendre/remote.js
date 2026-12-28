/* Entendre remote data. Loads the word and ban lists from Google Sheets (read-only, link-viewable).
 * Falls back silently to the bundled data if a sheet can't be read.
 * Sets globalThis.EntendreReady, a promise that resolves once loading finishes either way. */
(function (root) {
  'use strict';
  // One spreadsheet holds both the word list and the ban list, as separate tabs.
  // The archive is a separate sheet: one row per daily game (date, category_a, category_b).
  var CONFIG = { sheetId: '12vHqO51gMYOVlvb9UtITqnml6jExnSM6Vk84YYOdKJY', archiveSheetId: '1t81EHCzezSIF8Q1jeZd-gbf0b27fS6DhG-0VT88TpLw', wordsApi: '', wordsPointer: '', archiveApi: '' };
  // wordsApi, when set, returns {wordRows, blockRows} and replaces the two word/ban sheet reads.
  // wordsPointer, when set, is a tiny {hash, bytes, words, file} document. Staging games read it,
  // then fetch the versioned gzip file once and keep the parsed list in IndexedDB keyed by hash.

  function archiveUrl() { return 'https://docs.google.com/spreadsheets/d/' + CONFIG.archiveSheetId + '/gviz/tq?tqx=out:csv&sheet=Archive'; }

  function csvUrl(tab) { return 'https://docs.google.com/spreadsheets/d/' + CONFIG.sheetId + '/gviz/tq?tqx=out:csv&sheet=' + tab; }

  // Minimal CSV parser: handles quoted fields and doubled quotes.
  function parseCsv(text) {
    var rows = [], row = [], field = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') q = false;
        else field += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function norm(w) { return String(w || '').trim().toLowerCase(); }

  var remote = { curated: {}, approved: new Set(), blocked: new Set(), singular: Object.create(null), archive: [], loaded: false, error: null, wordsHash: '', fromCache: false };

  // Accepts 'YYYY-MM-DD' or the sheet's 'M/D/YYYY' and returns 'YYYY-MM-DD' (or '' if neither).
  function isoDate(s) {
    s = String(s == null ? '' : s).trim();
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
    if (m) return m[3] + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
  }

  // Daily categories by date, from the Archive tab: [{date: 'YYYY-MM-DD', a: term, b: term}]. Rows without both categories are skipped.
  function parseArchive(rows) {
    if (!rows.length) return [];
    var h = rows[0].map(function (x) { return norm(x); });
    var di = h.indexOf('date'), ai = h.indexOf('category_a'), bi = h.indexOf('category_b');
    return rows.slice(1).map(function (r) {
      return { date: isoDate(r[di]), a: norm(r[ai]), b: norm(r[bi]) };
    }).filter(function (r) { return r.date && r.a && r.b; });
  }

  // Each word maps to one key per singular/plural pair: the singular form when the sheet lists one, else the word itself.
  function canonicalForm(w) {
    w = norm(w);
    if (remote.singular[w]) return remote.singular[w];
    var base = singulars(w).filter(function (s) { return remote.approved.has(s); })[0];
    return base || w;
  }

  // The singular forms a regular plural could come from: cats, boxes, cherries, wolves.
  function singulars(w) {
    var out = [], n = w.length, sib = /(s|x|z|ch|sh)$/;
    function add(s) { if (s.length >= 3 && out.indexOf(s) === -1) out.push(s); }
    if (n > 4 && w.slice(-3) === 'ies') add(w.slice(0, -3) + 'y');
    if (n > 4 && w.slice(-3) === 'ves') { add(w.slice(0, -3) + 'f'); add(w.slice(0, -3) + 'fe'); }
    if (w.slice(-2) === 'es' && (sib.test(w.slice(0, -2)) || /o$/.test(w.slice(0, -2)))) add(w.slice(0, -2));
    if (w.slice(-1) === 's' && !sib.test(w.slice(0, -1))) add(w.slice(0, -1));
    return out;
  }

  function labelFor(term) { return term.charAt(0).toUpperCase() + term.slice(1); }

  // Starts-with tags stay out of curated play. Length tags ("9 letters", "11 or more letters") are playable
  // daily categories (admin can schedule them under Entendre).
  function isHiddenTag(c) {
    return c === 'starts with letter' || c === 'word length' || /^starts with [a-z]$/.test(c);
  }

  // Category cell is preferably a string[] of ids; legacy Sheets/API cells remain comma-separated strings.
  function parseCategoryCell(cell) {
    if (Array.isArray(cell)) return cell.map(norm).filter(Boolean);
    return String(cell || '').split(',').map(norm).filter(Boolean);
  }

  function buildLists(wordRows, blockRows) {
    var header = wordRows[0].map(function (h) { return h.trim().toLowerCase(); });
    var ci = header.indexOf('category'), wi = header.indexOf('word'), si = header.indexOf('status');
    var pi = header.indexOf('plural form'), sgi = header.indexOf('singular form');
    wordRows.slice(1).forEach(function (r) {
      var cats = parseCategoryCell(r[ci]).filter(function (c) { return c && !isHiddenTag(c); });
      var word = norm(r[wi]), status = norm(r[si]);
      if (!word || status !== 'approved') return;
      // Approved membership is the shared dictionary allowlist (Word Chain and wrapWords).
      // Curated category Sets still require at least one playable (non-hidden) category.
      remote.approved.add(word);
      var plural = pi >= 0 ? norm(r[pi]) : '', singular = sgi >= 0 ? norm(r[sgi]) : '';
      if (singular) remote.singular[word] = singular;
      if (plural) remote.singular[plural] = word;
      if (!cats.length) return;
      // One row per word; membership is multi-value (array preferred; comma string still accepted).
      cats.forEach(function (cat) { (remote.curated[cat] = remote.curated[cat] || new Set()).add(word); });
    });
    var bh = blockRows[0].map(function (h) { return h.trim().toLowerCase(); });
    var bi = bh.indexOf('word');
    blockRows.slice(1).forEach(function (r) { var w = norm(r[bi]); if (w) remote.blocked.add(w); });
  }

  // A plural or -ed/-ing form counts as its base word, for curated lists.
  function curatedHas(set, w) {
    if (set.has(w)) return true;
    if (singulars(w).some(function (s) { return set.has(s); })) return true;
    if (w.length > 4 && w.endsWith('ed') && set.has(w.slice(0, -2))) return true;
    if (w.length > 5 && w.endsWith('ing') && set.has(w.slice(0, -3))) return true;
    return false;
  }

  function registerWithPuzzles() {
    if (!root.Puzzles || !root.Puzzles.addCategories) return;
    var cats = Object.keys(remote.curated).map(function (k) { return { label: labelFor(k), term: k }; });
    root.Puzzles.addCategories(cats, remote.curated);
  }

  // Words.js is only on the Entendre page. Other games (e.g. Staircase) still load this file
  // for curated lists; skip wrapping when Words is not present.
  function wrapWords() {
    var W = root.Words;
    if (!W || typeof W.isDictionaryWord !== 'function' || typeof W.fits !== 'function') return;
    var origDict = W.isDictionaryWord, origFits = W.fits, extra = null;
    W.isDictionaryWord = function (w) {
      w = norm(w);
      if (remote.blocked.has(w)) return Promise.resolve(false);
      if (remote.approved.has(w)) return Promise.resolve(true);
      // Everyday words the database and WordNet miss (word-chain/extra-words.js).
      if (!extra && root.WordChainExtra) extra = new Set(root.WordChainExtra);
      if (extra && extra.has(w)) return Promise.resolve(true);
      return origDict(w);
    };
    W.fits = function (w, term) {
      w = norm(w);
      if (remote.blocked.has(w)) return Promise.resolve(false);
      if (remote.curated[term]) return Promise.resolve(curatedHas(remote.curated[term], w));
      return origFits(w, term);
    };
    W.remote = remote;
  }

  function isWordsPointer(payload) {
    return Boolean(payload && payload.hash && payload.file && payload.wordRows == null);
  }

  function isWordsPayload(payload) {
    return Boolean(payload && payload.wordRows && payload.blockRows);
  }

  var WORDS_DB = 'kagedaily-words';
  var WORDS_STORE = 'snapshots';

  function openWordsDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') return reject(new Error('indexeddb unavailable'));
      var req = indexedDB.open(WORDS_DB, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(WORDS_STORE)) db.createObjectStore(WORDS_STORE, { keyPath: 'hash' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('indexeddb open failed')); };
    });
  }

  async function readCachedPayload(hash) {
    var db = await openWordsDb();
    try {
      return await new Promise(function (resolve, reject) {
        var tx = db.transaction(WORDS_STORE, 'readonly');
        var req = tx.objectStore(WORDS_STORE).get(hash);
        req.onsuccess = function () { resolve(req.result && req.result.payload ? req.result.payload : null); };
        req.onerror = function () { reject(req.error || new Error('indexeddb read failed')); };
      });
    } finally {
      db.close();
    }
  }

  async function writeCachedPayload(hash, payload) {
    var db = await openWordsDb();
    try {
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(WORDS_STORE, 'readwrite');
        tx.objectStore(WORDS_STORE).put({ hash: hash, payload: payload, savedAt: Date.now() });
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error || new Error('indexeddb write failed')); };
      });
    } finally {
      db.close();
    }
  }

  async function sha256Hex(bytes) {
    if (!root.crypto || !root.crypto.subtle) return '';
    var digest = await root.crypto.subtle.digest('SHA-256', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    return Array.prototype.map.call(new Uint8Array(digest), function (b) {
      return ('0' + b.toString(16)).slice(-2);
    }).join('');
  }

  async function decodeWordsBytes(buf) {
    var bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      if (typeof DecompressionStream === 'undefined') throw new Error('gzip decode unavailable');
      var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    return bytes;
  }

  async function fetchPointerPayload(pointer) {
    var file = pointer.file;
    if (!file) throw new Error('words pointer missing file');
    var res = await fetch(file);
    if (!res.ok) throw new Error('words file http ' + res.status);
    var decoded = await decodeWordsBytes(await res.arrayBuffer());
    var got = await sha256Hex(decoded);
    if (got && pointer.hash && got !== pointer.hash) throw new Error('words file hash mismatch');
    var payload = JSON.parse(new TextDecoder().decode(decoded));
    if (!isWordsPayload(payload)) throw new Error('words file returned no lists');
    return payload;
  }

  async function loadFromPointer(pointerUrl) {
    var pointerRes = await fetch(pointerUrl);
    if (!pointerRes.ok) throw new Error('words pointer http ' + pointerRes.status);
    var pointer = await pointerRes.json();
    if (!isWordsPointer(pointer)) throw new Error('words pointer returned no hash');
    remote.wordsHash = pointer.hash;
    var cached = null;
    try { cached = await readCachedPayload(pointer.hash); } catch (err) { cached = null; }
    if (isWordsPayload(cached)) {
      remote.fromCache = true;
      return cached;
    }
    var payload = await fetchPointerPayload(pointer);
    remote.fromCache = false;
    try { await writeCachedPayload(pointer.hash, payload); } catch (err) { /* cache is optional */ }
    return payload;
  }

  async function loadWordsPayload() {
    if (CONFIG.wordsPointer) {
      try {
        return await loadFromPointer(CONFIG.wordsPointer);
      } catch (err) {
        if (!CONFIG.wordsApi) throw err;
      }
    }
    if (!CONFIG.wordsApi) throw new Error('words api missing');
    var wordsRes = await fetch(CONFIG.wordsApi);
    if (!wordsRes.ok) throw new Error('words api http ' + wordsRes.status);
    var payload = await wordsRes.json();
    if (isWordsPointer(payload)) return loadFromPointerPayload(payload);
    if (!isWordsPayload(payload)) throw new Error('words api returned no lists');
    return payload;
  }

  async function loadFromPointerPayload(pointer) {
    remote.wordsHash = pointer.hash;
    var cached = null;
    try { cached = await readCachedPayload(pointer.hash); } catch (err) { cached = null; }
    if (isWordsPayload(cached)) {
      remote.fromCache = true;
      return cached;
    }
    var payload = await fetchPointerPayload(pointer);
    remote.fromCache = false;
    try { await writeCachedPayload(pointer.hash, payload); } catch (err) { /* cache is optional */ }
    return payload;
  }

  async function load() {
    try {
      if (CONFIG.wordsPointer || CONFIG.wordsApi) {
        var payload = await loadWordsPayload();
        buildLists(payload.wordRows, payload.blockRows);
      } else {
        var responses = await Promise.all([fetch(csvUrl('word_list')), fetch(csvUrl('ban_list'))]);
        if (!responses[0].ok || !responses[1].ok) throw new Error('sheet not readable');
        var texts = await Promise.all([responses[0].text(), responses[1].text()]);
        buildLists(parseCsv(texts[0]), parseCsv(texts[1]));
      }
      remote.loaded = true;
    } catch (err) {
      remote.error = String(err && err.message || err); // offline or sheet not shared: use bundled data
    }
    try {
      if (CONFIG.archiveApi) {
        var archivePayload = await (await fetch(CONFIG.archiveApi)).json();
        remote.archive = parseArchive(archivePayload.archiveRows || []);
      } else {
        var ar = await fetch(archiveUrl());
        if (ar.ok) remote.archive = parseArchive(parseCsv(await ar.text()));
      }
    } catch (err) { /* archive is optional: the game still works without it */ }
    wrapWords();
    registerWithPuzzles();
  }

  root.EntendreReady = (typeof document !== "undefined") ? load() : Promise.resolve(); // browser only
  remote.canonical = canonicalForm;
  root.EntendreRemote = remote;
  if (typeof module !== 'undefined' && module.exports) module.exports = { parseCsv: parseCsv, curatedHas: curatedHas, buildLists: buildLists, canonicalForm: canonicalForm, parseArchive: parseArchive, isoDate: isoDate, isWordsPointer: isWordsPointer, isWordsPayload: isWordsPayload, remote: remote };
})(typeof window !== 'undefined' ? window : globalThis);
