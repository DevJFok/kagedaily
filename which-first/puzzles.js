/* Which First puzzle packs. Loads puzzles.json when available; embeds FALLBACK for file://. */
(function (root) {
  'use strict';

  var FALLBACK = {
    packs: [
      {
        id: 'inventors-v1',
        theme: 'Inventors',
        title: 'Inventors',
        blurb: 'Five pairs of inventions and inventor milestones — one theme for the day. Tap which came first; gaps shrink from centuries to months.',
        pairs: [
          {
            id: 'print-and-phone',
            a: {
              src: 'images/gutenberg-1455.jpg',
              caption: 'Gutenberg Bible (Lenox Copy)',
              variance: 'gutenberg-bible',
              date: '1455-01-01',
              datePrecision: 'year',
              year: 1455,
            },
            b: {
              src: 'images/telephone-1876.jpg',
              caption: 'Early Bell telephone',
              variance: 'bell-telephone',
              date: '1880-01-01',
              datePrecision: 'year',
              year: 1880,
            },
            answer: 'a',
          },
          {
            id: 'rail-and-flight',
            a: {
              src: 'images/stephenson-rocket-1829.jpg',
              caption: 'Stephenson’s Rocket locomotive',
              variance: 'stephenson-rocket',
              date: '1829-10-01',
              datePrecision: 'month',
              year: 1829,
            },
            b: {
              src: 'images/wright-1903.jpg',
              caption: 'Wright Flyer first flight, Kitty Hawk',
              variance: 'wright-flyer',
              date: '1903-12-17',
              datePrecision: 'day',
              year: 1903,
            },
            answer: 'a',
          },
          {
            id: 'bulb-and-tv',
            a: {
              src: 'images/edison-bulb-1879.jpg',
              caption: 'Edison carbon-filament light bulb',
              variance: 'edison-bulb',
              date: '1879-10-21',
              datePrecision: 'day',
              year: 1879,
            },
            b: {
              src: 'images/baird-tv-1928.jpg',
              caption: 'Baird television receiver',
              variance: 'baird-television',
              date: '1928-01-01',
              datePrecision: 'year',
              year: 1928,
            },
            answer: 'a',
          },
          {
            id: 'transistor-and-orbit',
            a: {
              src: 'images/transistor-1947.jpg',
              caption: 'First point-contact transistor (Bell Labs)',
              variance: 'first-transistor',
              date: '1947-12-23',
              datePrecision: 'day',
              year: 1947,
            },
            b: {
              src: 'images/sputnik.jpg',
              caption: 'Sputnik 1',
              variance: 'sputnik',
              date: '1957-10-04',
              datePrecision: 'day',
              year: 1957,
            },
            answer: 'a',
          },
          {
            id: 'hubble-and-web',
            a: {
              src: 'images/hubble-1990.jpg',
              caption: 'Hubble Space Telescope in orbit',
              variance: 'hubble-telescope',
              date: '1990-04-25',
              datePrecision: 'day',
              year: 1990,
            },
            b: {
              src: 'images/www-1990.jpg',
              caption: 'First World Wide Web server (CERN)',
              variance: 'first-web-server',
              date: '1990-12-20',
              datePrecision: 'day',
              year: 1990,
            },
            answer: 'a',
          },
        ],
      },
    ],
    schedule: {
      '2026-12-10': 'inventors-v1',
      '2026-12-11': 'inventors-v1',
      '2026-12-12': 'inventors-v1',
      '2026-12-13': 'inventors-v1',
      '2026-12-14': 'inventors-v1',
      '2026-12-15': 'inventors-v1',
      '2026-12-16': 'inventors-v1',
      '2026-12-17': 'inventors-v1',
    },
  };

  var data = FALLBACK;

  function packs() {
    return (data && data.packs) || [];
  }

  function schedule() {
    return (data && data.schedule) || {};
  }

  function getPackById(id) {
    var want = String(id || '');
    var list = packs();
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === want) return list[i];
    }
    return null;
  }

  function load() {
    return fetch('puzzles.json', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('puzzles.json ' + r.status);
        return r.json();
      })
      .then(function (json) {
        if (json && json.packs && json.packs.length) data = json;
        return api;
      })
      .catch(function () {
        data = FALLBACK;
        return api;
      });
  }

  var api = {
    load: load,
    packs: packs,
    schedule: schedule,
    getPackById: getPackById,
  };
  root.WhichFirstPuzzles = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
