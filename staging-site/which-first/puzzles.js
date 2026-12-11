/* Which First puzzle packs. Loads puzzles.json when available; embeds FALLBACK for file://. */
(function (root) {
  'use strict';

  var FALLBACK = {
    packs: [
      {
        id: 'milestones-v1',
        title: 'Milestones',
        blurb: 'Three pairs of well-known moments. For each pair, decide whether image B came before or after image A.',
        pairs: [
          {
            id: 'flight',
            a: { src: 'images/wright-1903.jpg', caption: 'Wright Flyer first flight, Kitty Hawk', year: 1903 },
            b: { src: 'images/apollo11-1969.jpg', caption: 'Apollo 11 on the Moon', year: 1969 },
            answer: 'after',
          },
          {
            id: 'walls-and-ships',
            a: { src: 'images/berlin-wall-1989.jpg', caption: 'Berlin Wall, Brandenburg Gate', year: 1989 },
            b: { src: 'images/titanic-1912.jpg', caption: 'RMS Titanic', year: 1912 },
            answer: 'before',
          },
          {
            id: 'print-and-phone',
            a: { src: 'images/telephone-1876.jpg', caption: 'Early Bell telephone', year: 1880 },
            b: { src: 'images/gutenberg-1455.jpg', caption: 'Gutenberg Bible (Lenox Copy)', year: 1455 },
            answer: 'before',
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
