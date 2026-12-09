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
        reveal: 'Sun Wukong (孫悟空), the Monkey King — six depictions climbing from niche to widely known: opera face album, shadow puppet, Ming woodblock, sculpture, Havoc in Heaven animation cel, and a live-action Shao opera film still.',
        images: [
          {
            src: 'images/monkey-king-1.jpg',
            medium: 'Opera face painting',
            mediumAnswers: [
              'opera face painting', 'opera face', 'face painting', 'opera makeup',
              'makeup chart', 'face chart', 'jingju face', 'peking opera face',
              'beijing opera face', 'opera album'
            ]
          },
          {
            src: 'images/monkey-king-2.jpg',
            medium: 'Shadow puppet',
            mediumAnswers: [
              'shadow puppet', 'shadow puppets', 'shadow play', 'shadow theatre',
              'shadow theater', 'piying', 'pi ying', 'leather puppet', 'puppet shadow',
              'chinese shadow puppet'
            ]
          },
          {
            src: 'images/monkey-king-3.jpg',
            medium: 'Woodblock print',
            mediumAnswers: [
              'woodblock', 'woodblock print', 'wood block', 'wood cut', 'woodcut',
              'woodcut print', 'ming woodblock', 'print', 'block print', 'comic print'
            ]
          },
          {
            src: 'images/monkey-king-4.jpg',
            medium: 'Sculpture',
            mediumAnswers: [
              'sculpture', 'statue', 'bronze sculpture', 'bronze statue',
              'statue photo', 'figurine', '3d sculpture'
            ]
          },
          {
            src: 'images/monkey-king-5.jpg',
            medium: 'Animation cel',
            mediumAnswers: [
              'animation cel', 'animation', 'animated', 'cel animation', 'cel',
              'cartoon', 'animated film', 'animation still', 'animated still',
              'havoc in heaven', '2d animation'
            ]
          },
          {
            src: 'images/monkey-king-6.jpg',
            medium: 'Live-action film still',
            mediumAnswers: [
              'live-action film still', 'live action film still', 'live-action',
              'live action', 'film still', 'movie still', 'live-action still',
              'live action still', 'live-action movie', 'live action movie',
              'live-action tv', 'live action tv', 'photograph', 'photo',
              'shao opera', 'opera film', 'filmed opera'
            ]
          }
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

  function normalizeImageEntry(entry) {
    if (typeof entry === 'string') {
      return { src: entry, medium: '', mediumAnswers: [] };
    }
    if (!entry || typeof entry !== 'object' || !entry.src) return null;
    return {
      src: String(entry.src),
      medium: String(entry.medium || ''),
      mediumAnswers: Array.isArray(entry.mediumAnswers)
        ? entry.mediumAnswers.map(function (a) { return String(a); })
        : []
    };
  }

  function normalizeSubject(s) {
    if (!s || !s.id || !s.name) return null;
    if (!Array.isArray(s.images) || s.images.length !== 6) return null;
    var images = [];
    for (var i = 0; i < s.images.length; i++) {
      var img = normalizeImageEntry(s.images[i]);
      if (!img) return null;
      images.push(img);
    }
    return {
      id: s.id,
      name: s.name,
      aliases: Array.isArray(s.aliases) ? s.aliases.slice() : [],
      reveal: s.reveal || '',
      images: images
    };
  }

  function indexSubjects(subjects) {
    byId = Object.create(null);
    (subjects || []).forEach(function (s) {
      if (s && s.id) byId[s.id] = s;
    });
  }

  function setStore(data) {
    var subjects = [];
    (data && data.subjects || []).forEach(function (raw) {
      var s = normalizeSubject(raw);
      if (s) subjects.push(s);
    });
    if (!subjects.length) {
      subjects = FALLBACK.subjects.map(function (s) { return normalizeSubject(s); }).filter(Boolean);
    }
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

  function imageAt(subject, index1) {
    if (!subject || !Array.isArray(subject.images)) return null;
    return subject.images[index1 - 1] || null;
  }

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

  // Match a free-text medium guess for one gallery card.
  function matchMedium(imageEntry, guess) {
    if (!imageEntry) return false;
    var g = norm(guess);
    if (!g) return false;
    if (imageEntry.medium && g === norm(imageEntry.medium)) return true;
    var answers = imageEntry.mediumAnswers || [];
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
    imageAt: imageAt,
    matchGuess: matchGuess,
    matchMedium: matchMedium,
    norm: norm,
    FALLBACK: FALLBACK,
  };
  root.PortraitPuzzles = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
