/* Portrait puzzle store. Loads portrait/puzzles.json (or embedded fallback) and
 * exposes subject lookup + autocomplete helpers as global PortraitPuzzles. */
(function (root) {
  'use strict';

  var FALLBACK = {
    subjects: [
      {
        id: 'mona-lisa',
        name: 'Mona Lisa',
        aliases: ['the mona lisa', 'la gioconda', 'gioconda'],
        reveal: 'Leonardo da Vinci’s Mona Lisa — the Louvre’s most visited portrait.',
        bonus: { prompt: 'In which museum does she hang?', answers: ['louvre', 'the louvre', 'musee du louvre', 'musée du louvre'] },
        images: [
          'images/mona-lisa-1.svg', 'images/mona-lisa-2.svg', 'images/mona-lisa-3.svg',
          'images/mona-lisa-4.svg', 'images/mona-lisa-5.svg', 'images/mona-lisa-6.svg'
        ]
      },
      {
        id: 'eiffel-tower',
        name: 'Eiffel Tower',
        aliases: ['the eiffel tower', 'tour eiffel', 'la tour eiffel'],
        reveal: 'The Eiffel Tower in Paris, built for the 1889 Exposition Universelle.',
        bonus: { prompt: 'In which year was it completed?', answers: ['1889'] },
        images: [
          'images/eiffel-tower-1.svg', 'images/eiffel-tower-2.svg', 'images/eiffel-tower-3.svg',
          'images/eiffel-tower-4.svg', 'images/eiffel-tower-5.svg', 'images/eiffel-tower-6.svg'
        ]
      },
      {
        id: 'statue-of-liberty',
        name: 'Statue of Liberty',
        aliases: ['liberty', 'the statue of liberty', 'lady liberty'],
        reveal: 'The Statue of Liberty on Liberty Island in New York Harbor.',
        bonus: { prompt: 'Which country gifted her to the United States?', answers: ['france', 'the french republic'] },
        images: [
          'images/statue-of-liberty-1.svg', 'images/statue-of-liberty-2.svg', 'images/statue-of-liberty-3.svg',
          'images/statue-of-liberty-4.svg', 'images/statue-of-liberty-5.svg', 'images/statue-of-liberty-6.svg'
        ]
      }
    ],
    schedule: {}
  };

  var store = FALLBACK;
  var byId = Object.create(null);

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function indexSubjects(subjects) {
    byId = Object.create(null);
    (subjects || []).forEach(function (s) {
      if (s && s.id) byId[s.id] = s;
    });
  }

  function validateSubject(s) {
    if (!s || !s.id || !s.name) return false;
    if (!Array.isArray(s.images) || s.images.length !== 6) return false;
    return true;
  }

  function setStore(data) {
    var subjects = (data && data.subjects || []).filter(validateSubject);
    if (!subjects.length) subjects = FALLBACK.subjects;
    store = {
      subjects: subjects,
      schedule: (data && data.schedule && typeof data.schedule === 'object') ? data.schedule : {}
    };
    indexSubjects(store.subjects);
    return store;
  }

  function load() {
    if (typeof fetch !== 'function') {
      setStore(FALLBACK);
      return Promise.resolve(store);
    }
    return fetch('puzzles.json', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('puzzles ' + r.status);
        return r.json();
      })
      .then(function (j) { return setStore(j); })
      .catch(function () { return setStore(FALLBACK); });
  }

  function subjects() { return store.subjects.slice(); }

  function subjectNames() {
    return store.subjects.map(function (s) { return s.name; });
  }

  function getById(id) { return byId[id] || null; }

  function schedule() { return store.schedule || {}; }

  // Autocomplete: names that start with or contain the query (max 8).
  function suggest(query, limit) {
    var q = norm(query);
    var max = typeof limit === 'number' ? limit : 8;
    if (!q) return [];
    var starts = [];
    var contains = [];
    store.subjects.forEach(function (s) {
      var n = norm(s.name);
      if (n.indexOf(q) === 0) starts.push(s.name);
      else if (n.indexOf(q) >= 0) contains.push(s.name);
    });
    return starts.concat(contains).slice(0, max);
  }

  // Exact match against name or aliases (normalized).
  function matchGuess(subject, guess) {
    if (!subject) return false;
    var g = norm(guess);
    if (!g) return false;
    if (g === norm(subject.name)) return true;
    var aliases = subject.aliases || [];
    for (var i = 0; i < aliases.length; i++) {
      if (g === norm(aliases[i])) return true;
    }
    return false;
  }

  function matchBonus(subject, guess) {
    if (!subject || !subject.bonus) return false;
    var g = norm(guess);
    if (!g) return false;
    var answers = subject.bonus.answers || [];
    for (var i = 0; i < answers.length; i++) {
      if (g === norm(answers[i])) return true;
    }
    return false;
  }

  var api = {
    load: load,
    setStore: setStore,
    subjects: subjects,
    subjectNames: subjectNames,
    getById: getById,
    schedule: schedule,
    suggest: suggest,
    matchGuess: matchGuess,
    matchBonus: matchBonus,
    norm: norm,
    FALLBACK: FALLBACK,
  };
  root.PortraitPuzzles = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
