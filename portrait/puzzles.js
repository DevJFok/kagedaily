/* Portrait puzzle store. Loads portrait/puzzles.json (or embedded fallback) and
 * exposes subject lookup + guess matching as global PortraitPuzzles. */
(function (root) {
  'use strict';

  var FALLBACK = {
    subjects: [
      {
        id: 'monkey-king',
        name: 'Monkey King',
        aliases: [
          'sun wukong', '孫悟空', '孙悟空', 'the monkey king', 'wukong',
          '孫行者', '孙行者', '齊天大聖', '齐天大圣', 'mei hou wang', '美猴王',
          'son goku', 'journey to the west monkey'
        ],
        reveal: 'Sun Wukong (孫悟空), the Monkey King from Journey to the West — shown here across opera makeup, woodblock, ukiyo-e, classic illustration, sculpture, and stage performance.',
        bonus: {
          prompt: 'What classic Chinese novel is he from?',
          answers: [
            'journey to the west', 'xi you ji', 'xiyouji', '西遊記', '西游记',
            'the journey to the west'
          ]
        },
        images: [
          'images/monkey-king-1.jpg', 'images/monkey-king-2.jpg', 'images/monkey-king-3.jpg',
          'images/monkey-king-4.jpg', 'images/monkey-king-5.jpg', 'images/monkey-king-6.jpg'
        ]
      }
    ],
    schedule: { '2026-12-09': 'monkey-king' }
  };

  var store = FALLBACK;
  var byId = Object.create(null);

  // Normalize for matching: case-fold Latin, strip diacritics, keep CJK / letters / digits.
  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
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

  // Exact match against name or aliases (normalized). Free-text only — no autocomplete.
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
    matchGuess: matchGuess,
    matchBonus: matchBonus,
    norm: norm,
    FALLBACK: FALLBACK,
  };
  root.PortraitPuzzles = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
