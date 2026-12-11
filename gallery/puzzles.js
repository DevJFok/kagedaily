/* Gallery puzzle store. Loads gallery/puzzles.json (or embedded fallback).
 * Daily content is a theme pack: 3 subjects × 6 associated item/location cards. */
(function (root) {
  'use strict';

  var FALLBACK = {
    packs: [
      {
        id: 'presidents-v1',
        theme: {
          name: 'President',
          aliases: [
            'presidents', 'us president', 'u.s. president', 'american president',
            'the president', 'potus', 'us presidents', 'american presidents'
          ]
        },
        reveal: 'Theme: President. Three subjects, easiest first: Donald Trump → Barack Obama → Theodore Roosevelt.',
        funFact: 'One office, three wildly different souvenir trails. Trump’s ladder ends at a red hat; Obama’s at Hope-era campaign merch; Theodore Roosevelt’s at the teddy bear that still wears his nickname — with a Bull Moose detour in between. Same job title; the objects tell you which desk.',
        subjects: [
          {
            id: 'donald-trump',
            name: 'Donald Trump',
            aliases: ['trump', 'donald j trump', 'donald j. trump', 'president trump', 'djt'],
            reveal: 'Donald Trump — golf → Trump Tower → White House → Mar-a-Lago → border wall → MAGA hat.',
            funFact: 'From fairway to MAGA — a brand that treats the presidency like the flagship property.',
            images: [
              { src: 'images/trump-items/trump-golf.jpg', label: 'Golf course', variance: 'golf' },
              { src: 'images/trump-items/trump-tower.jpg', label: 'Trump Tower', variance: 'trump-tower' },
              { src: 'images/trump-items/trump-white-house.jpg', label: 'White House', variance: 'white-house' },
              { src: 'images/trump-items/trump-mar-a-lago.jpg', label: 'Mar-a-Lago', variance: 'mar-a-lago' },
              { src: 'images/trump-items/trump-border-wall.jpg', label: 'Border wall', variance: 'border-wall' },
              { src: 'images/trump-items/trump-maga-hat.jpg', label: 'MAGA hat', variance: 'maga-hat' }
            ]
          },
          {
            id: 'barack-obama',
            name: 'Barack Obama',
            aliases: ['obama', 'barack hussein obama', 'president obama', 'barack h obama'],
            reveal: 'Barack Obama — UChicago Law → Harvard Law → basketball → Chicago → Nobel Peace Prize → campaign merch.',
            funFact: 'Law school → pickup ball → Chicago → Nobel → the O logo. A climb from seminar rooms to slogan merch.',
            images: [
              { src: 'images/obama-items/obama-uchicago-law.jpg', label: 'UChicago Law', variance: 'uchicago-law' },
              { src: 'images/obama-items/obama-harvard-law.jpg', label: 'Harvard Law', variance: 'harvard-law' },
              { src: 'images/obama-items/obama-basketball.jpg', label: 'Basketball', variance: 'basketball' },
              { src: 'images/obama-items/obama-chicago.jpg', label: 'Chicago', variance: 'chicago' },
              { src: 'images/obama-items/obama-nobel.jpg', label: 'Nobel Peace Prize', variance: 'nobel-peace-prize' },
              { src: 'images/obama-items/obama-campaign.jpg', label: 'Campaign merch', variance: 'campaign-merch' }
            ]
          },
          {
            id: 'theodore-roosevelt',
            name: 'Theodore Roosevelt',
            aliases: [
              'teddy roosevelt', 'teddy', 't roosevelt', 't. roosevelt', 'tr',
              'president roosevelt', 'theo roosevelt', 'colonel roosevelt'
            ],
            reveal: 'Theodore Roosevelt — Panama Canal → NPS → Rough Riders → Bull Moose → pince-nez → teddy bear.',
            funFact: 'Canal digger, park champion, Rough Rider, Bull Moose — and the only president with a plush animal named after him.',
            images: [
              { src: 'images/roosevelt-items/roosevelt-panama.jpg', label: 'Panama Canal', variance: 'panama-canal' },
              { src: 'images/roosevelt-items/roosevelt-nps.jpg', label: 'National Park Service', variance: 'nps' },
              { src: 'images/roosevelt-items/roosevelt-rough-riders.jpg', label: 'Rough Riders', variance: 'rough-riders' },
              { src: 'images/roosevelt-items/roosevelt-bull-moose.jpg', label: 'Bull Moose', variance: 'bull-moose' },
              { src: 'images/roosevelt-items/roosevelt-pince-nez.jpg', label: 'Pince-nez', variance: 'pince-nez' },
              { src: 'images/roosevelt-items/roosevelt-teddy-bear.jpg', label: 'Teddy bear', variance: 'teddy-bear' }
            ]
          }
        ]
      }
    ],
    schedule: { '2026-12-09': 'presidents-v1' }
  };

  var store = FALLBACK;
  var packById = Object.create(null);
  var subjectById = Object.create(null);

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
      return { src: entry, label: '', variance: '' };
    }
    if (!entry || typeof entry !== 'object' || !entry.src) return null;
    return {
      src: String(entry.src),
      label: String(entry.label || entry.medium || ''),
      variance: String(entry.variance || '')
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
      funFact: s.funFact || '',
      images: images
    };
  }

  function normalizeTheme(theme) {
    if (!theme || !theme.name) return null;
    return {
      name: String(theme.name),
      aliases: Array.isArray(theme.aliases) ? theme.aliases.map(String) : []
    };
  }

  function normalizePack(raw) {
    if (!raw || !raw.id) return null;
    var theme = normalizeTheme(raw.theme);
    if (!theme) return null;
    if (!Array.isArray(raw.subjects) || raw.subjects.length !== 3) return null;
    var subjects = [];
    for (var i = 0; i < raw.subjects.length; i++) {
      var s = normalizeSubject(raw.subjects[i]);
      if (!s) return null;
      subjects.push(s);
    }
    return {
      id: String(raw.id),
      theme: theme,
      reveal: raw.reveal || '',
      funFact: raw.funFact || '',
      subjects: subjects
    };
  }

  function indexStore(packs) {
    packById = Object.create(null);
    subjectById = Object.create(null);
    (packs || []).forEach(function (pack) {
      if (!pack || !pack.id) return;
      packById[pack.id] = pack;
      (pack.subjects || []).forEach(function (s) {
        if (s && s.id) subjectById[s.id] = s;
      });
    });
  }

  function setStore(data) {
    var packs = [];
    (data && data.packs || []).forEach(function (raw) {
      var p = normalizePack(raw);
      if (p) packs.push(p);
    });
    if (!packs.length) {
      packs = FALLBACK.packs.map(normalizePack).filter(Boolean);
    }
    store = {
      packs: packs,
      schedule: (data && data.schedule && typeof data.schedule === 'object') ? data.schedule : {}
    };
    indexStore(store.packs);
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

  function packs() { return store.packs.slice(); }

  function getPackById(id) { return packById[id] || null; }

  function getById(id) { return subjectById[id] || getPackById(id); }

  function schedule() { return store.schedule || {}; }

  function subjects() {
    var out = [];
    store.packs.forEach(function (p) {
      (p.subjects || []).forEach(function (s) { out.push(s); });
    });
    return out;
  }

  function imageAt(subject, index1) {
    if (!subject || !Array.isArray(subject.images)) return null;
    return subject.images[index1 - 1] || null;
  }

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

  function matchTheme(pack, guess) {
    if (!pack || !pack.theme) return false;
    var g = norm(guess);
    if (!g) return false;
    if (g === norm(pack.theme.name)) return true;
    var aliases = pack.theme.aliases || [];
    for (var i = 0; i < aliases.length; i++) {
      if (g === norm(aliases[i])) return true;
    }
    return false;
  }

  var api = {
    load: load,
    setStore: setStore,
    packs: packs,
    subjects: subjects,
    getPackById: getPackById,
    getById: getById,
    schedule: schedule,
    imageAt: imageAt,
    matchGuess: matchGuess,
    matchTheme: matchTheme,
    norm: norm,
    normalizePack: normalizePack,
    FALLBACK: FALLBACK,
  };
  root.GalleryPuzzles = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
