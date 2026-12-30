/* Staircase daily category. Separate from Entendre's archive pair: pick one playable category
 * from the shared word list by hashing the game date (America/New_York). Prefer categories that
 * are not Entendre's A or B for that day when the archive is available. */
(function (root) {
  'use strict';

  var GAME_TZ = 'America/New_York';
  var MAX_LEN = 12;
  var MIN_LEN = 3;
  // Steps above MAX_LEN are a bonus: they carry on while each next length has a word, up to TOP_LEN.
  var TOP_LEN = 30;
  // Full ladder = one answerable rung for every length from MIN_LEN through MAX_LEN.
  var LADDER_RUNGS = MAX_LEN - MIN_LEN + 1;
  // Stored as category_b on score docs so Staircase stats paths stay distinct from Entendre.
  var SCORE_B = 'staircase';

  function gameDate(d) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: GAME_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d || new Date());
  }

  function hashDate(dateStr) {
    var h = 0;
    for (var i = 0; i < dateStr.length; i++) h = ((h << 5) - h + dateStr.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  // Only lengths that have at least one playable word (a–z, in range). Never invent
  // empty rungs for gaps — e.g. words of length 3,4,6 → [3,4,6], not [3,4,5,6].
  function lengthsFor(words) {
    var have = {};
    var list = words && typeof words.forEach === 'function' ? words : [];
    list.forEach(function (raw) {
      var w = String(raw || '').trim().toLowerCase();
      if (!/^[a-z]+$/.test(w)) return;
      var n = w.length;
      if (n >= MIN_LEN && n <= TOP_LEN) have[n] = true;
    });
    var out = [];
    var full = true;
    for (var len = MIN_LEN; len <= MAX_LEN; len++) {
      if (have[len]) out.push(len);
      else full = false;
    }
    for (var up = MAX_LEN + 1; full && have[up]; up++) out.push(up);
    return out;
  }

  // Lengths on the 3–12 ladder that have no valid word yet.
  function missingLadderLengths(words) {
    var have = {};
    lengthsFor(words).forEach(function (n) { have[n] = true; });
    var missing = [];
    for (var n = MIN_LEN; n <= MAX_LEN; n++) {
      if (!have[n]) missing.push(n);
    }
    return missing;
  }

  function hasFullLadder(words) {
    return missingLadderLengths(words).length === 0;
  }

  // Only categories with a valid answer for every rung length (3–12) are playable.
  function playableCategories(curated) {
    var out = [];
    Object.keys(curated || {}).forEach(function (cat) {
      var set = curated[cat];
      if (!set || !set.size) return;
      var lengths = lengthsFor(set);
      if (lengths.length < LADDER_RUNGS || !hasFullLadder(set)) return;
      out.push({ name: cat, lengths: lengths, words: set });
    });
    out.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    return out;
  }

  function dailyFrom(pick, dateStr) {
    if (!pick) return null;
    return {
      date: dateStr,
      category: pick.name,
      lengths: pick.lengths,
      words: pick.words,
      scoreB: SCORE_B,
    };
  }

  // Use an admin-scheduled category when it is still playable; otherwise null (caller falls back to pickDaily).
  function forCategory(curated, dateStr, categoryName) {
    var want = String(categoryName || '').trim().toLowerCase();
    if (!want) return null;
    var all = playableCategories(curated);
    for (var i = 0; i < all.length; i++) {
      if (all[i].name === want) return dailyFrom(all[i], dateStr);
    }
    return null;
  }

  // The same theme list as Word Chain (word-chain/daily.js).
  var THEMES = ['animal', 'plants', 'city', 'body part', 'color', 'food', 'occupation', 'things in space',
    'emotion', 'school', 'ocean', 'building', 'music',
    'fruit', 'sport', 'vehicle', 'tree', 'clothing', 'bird', 'country', 'instrument', 'vegetable', 'fish',
    'flower', 'drink', 'furniture', 'insect', 'weather'];

  // Categories picked ahead. An admin entry for the same date wins.
  var PLAN = {
    '2026-12-28': 'fruit',
    '2026-12-29': 'sport',
    '2026-12-30': 'vehicle',
    '2026-12-31': 'tree',
    '2027-01-01': 'clothing',
    '2027-01-02': 'bird',
    '2027-01-03': 'country',
    '2027-01-04': 'instrument',
    '2027-01-05': 'vegetable',
    '2027-01-06': 'fish',
    '2027-01-07': 'flower',
    '2027-01-08': 'drink',
    '2027-01-09': 'furniture',
    '2027-01-10': 'insect',
    '2027-01-11': 'weather'
  };

  // Playable categories from the shared list; every playable one only if none of those is.
  function sharedCategories(curated) {
    var all = playableCategories(curated);
    var shared = all.filter(function (c) { return THEMES.indexOf(c.name) !== -1; });
    return shared.length ? shared : all;
  }

  function themeIndex(dateStr) {
    var n = Math.round((Date.parse(dateStr) - Date.parse('2027-01-12')) / 86400000) || 0;
    return ((n % THEMES.length) + THEMES.length) % THEMES.length;
  }

  // The category a date gets when nobody has scheduled one.
  function autoCategory(dateStr) {
    return PLAN[dateStr] || THEMES[(themeIndex(dateStr) + THEMES.length / 2) % THEMES.length];
  }

  // exclude: optional { a, b } from Entendre's archive for the same date.
  function pickDaily(curated, dateStr, exclude) {
    var all = sharedCategories(curated);
    if (!all.length) return null;
    var planned = PLAN[dateStr] && forCategory(curated, dateStr, PLAN[dateStr]);
    if (planned) return planned;
    var byName = {};
    all.forEach(function (c) { byName[c.name] = c; });
    // Start at today's place in the list and walk on past anything not playable yet.
    var start = (themeIndex(dateStr) + THEMES.length / 2) % THEMES.length;
    var wordChain = THEMES[themeIndex(dateStr)];
    var excluded = function (name) { return !!exclude && (name === exclude.a || name === exclude.b); };
    for (var i = 0; i < THEMES.length * 2; i++) {
      var name = THEMES[(start + i) % THEMES.length];
      // First time round also avoids Entendre's pair for the day.
      if (byName[name] && name !== wordChain && (i >= THEMES.length || !excluded(name))) return dailyFrom(byName[name], dateStr);
    }
    var preferred = all.filter(function (c) {
      return !exclude || (c.name !== exclude.a && c.name !== exclude.b);
    });
    var pool = preferred.length ? preferred : all;
    return dailyFrom(pool[hashDate(dateStr) % pool.length], dateStr);
  }

  function label(cat) {
    return String(cat || '').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  // Rows from /api/archive?game=staircase → { 'YYYY-MM-DD': 'category', ... }.
  // Rejects Entendre-shaped archives (category_a / category_b) so a wrong/cached payload
  // cannot be mistaken for an admin Staircase schedule.
  function parseSchedule(archiveRows) {
    var out = Object.create(null);
    if (!archiveRows || !archiveRows.length) return out;
    var start = 0;
    var header = archiveRows[0];
    if (header && String(header[0]).trim().toLowerCase() === 'date') {
      var col = String(header[1] == null ? '' : header[1]).trim().toLowerCase();
      if (col !== 'category') return out;
      start = 1;
    }
    for (var i = start; i < archiveRows.length; i++) {
      var row = archiveRows[i];
      if (!row || !row[0] || !row[1]) continue;
      var date = String(row[0]).trim();
      var cat = String(row[1]).trim().toLowerCase().replace(/\s+/g, ' ');
      if (!date || !cat) continue;
      out[date] = cat;
    }
    return out;
  }

  // Admin schedule wins when that day is set. Hash pick only for days with no admin row.
  // Returns { daily, scheduled, missing } — missing means admin named a category that is not playable.
  function resolveDaily(curated, dateStr, schedule, exclude) {
    var scheduled = schedule && schedule[dateStr] ? String(schedule[dateStr]) : '';
    if (scheduled) {
      var picked = forCategory(curated, dateStr, scheduled);
      if (picked) return { daily: picked, scheduled: scheduled, missing: false };
      return { daily: null, scheduled: scheduled, missing: true };
    }
    return {
      daily: pickDaily(curated, dateStr, exclude),
      scheduled: '',
      missing: false,
    };
  }

  var api = {
    SCORE_B: SCORE_B, MIN_LEN: MIN_LEN, MAX_LEN: MAX_LEN, LADDER_RUNGS: LADDER_RUNGS,
    gameDate: gameDate, hashDate: hashDate, lengthsFor: lengthsFor,
    missingLadderLengths: missingLadderLengths, hasFullLadder: hasFullLadder,
    playableCategories: playableCategories, sharedCategories: sharedCategories,
    THEMES: THEMES, autoCategory: autoCategory, forCategory: forCategory, pickDaily: pickDaily,
    parseSchedule: parseSchedule, resolveDaily: resolveDaily, label: label,
  };
  root.StaircaseDaily = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
