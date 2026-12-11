/* Which First puzzle packs. Loads puzzles.json when available; embeds FALLBACK for file://. */
(function (root) {
  'use strict';

  var FALLBACK = {
    packs: [
      {
        id: 'milestones-v1',
        title: 'Milestones',
        blurb: 'Five pairs of well-known moments, easy to hard. For each pair, decide whether image B came before or after image A.',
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
            answer: 'after',
          },
          {
            id: 'walls-and-ships',
            a: {
              src: 'images/berlin-wall-1989.jpg',
              caption: 'Berlin Wall, Brandenburg Gate',
              variance: 'berlin-wall-fall',
              date: '1989-11-09',
              datePrecision: 'day',
              year: 1989,
            },
            b: {
              src: 'images/titanic-1912.jpg',
              caption: 'RMS Titanic',
              variance: 'titanic',
              date: '1912-04-15',
              datePrecision: 'day',
              year: 1912,
            },
            answer: 'before',
          },
          {
            id: 'flight',
            a: {
              src: 'images/wright-1903.jpg',
              caption: 'Wright Flyer first flight, Kitty Hawk',
              variance: 'wright-flyer',
              date: '1903-12-17',
              datePrecision: 'day',
              year: 1903,
            },
            b: {
              src: 'images/apollo11-1969.jpg',
              caption: 'Apollo 11 on the Moon',
              variance: 'apollo11-moon',
              date: '1969-07-20',
              datePrecision: 'day',
              year: 1969,
            },
            answer: 'after',
          },
          {
            id: 'war-and-orbit',
            a: {
              src: 'images/pearl-harbor.jpg',
              caption: 'Attack on Pearl Harbor',
              variance: 'pearl-harbor',
              date: '1941-12-07',
              datePrecision: 'day',
              year: 1941,
            },
            b: {
              src: 'images/sputnik.jpg',
              caption: 'Sputnik 1',
              variance: 'sputnik',
              date: '1957-10-04',
              datePrecision: 'day',
              year: 1957,
            },
            answer: 'after',
          },
          {
            id: 'same-year-disasters',
            a: {
              src: 'images/challenger.jpg',
              caption: 'Space Shuttle Challenger disaster',
              variance: 'challenger',
              date: '1986-01-28',
              datePrecision: 'day',
              year: 1986,
            },
            b: {
              src: 'images/chernobyl.jpg',
              caption: 'Chernobyl Reactor 4 after the disaster',
              variance: 'chernobyl',
              date: '1986-04-26',
              datePrecision: 'day',
              year: 1986,
            },
            answer: 'after',
          },
        ],
      },
    ],
    schedule: {},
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
