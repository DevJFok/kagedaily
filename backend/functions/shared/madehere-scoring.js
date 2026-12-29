/* MadeHere scoring: great-circle km to the nearest valid manufacturing site. */
(function (root) {
  'use strict';

  var EARTH_KM = 6371;
  var FULL_KM = 25;
  // Closeness falls off exponentially: about 82/100 at 500 km, 55 at 1,500 km, 30 at 3,000 km.
  var FALLOFF_KM = 2500;
  // Share emoji by closeness out of 100 (distance only, before bonuses). Keep in sync
  // with the project note "kage-daily-scoring-notes".
  var BANDS = [[100, '🎯'], [95, '🔥'], [85, '👑'], [70, '👏'], [50, '👍'], [25, '😐'], [0, '😬']];
  // A round is worth up to 17 (distance, helped by continent/country), or 20 for a perfect pin.
  // Five rounds: 100.
  var MAX_ROUND = 17;
  var PERFECT_BONUS = 3;
  var CONTINENT_BONUS = 1;
  var COUNTRY_BONUS = 2;
  var MAX_GAME = 100;
  var OLD_MAX_GAME = 26200;

  function toRad(d) { return d * Math.PI / 180; }

  function haversineKm(a, b) {
    var lat1 = toRad(a.lat);
    var lat2 = toRad(b.lat);
    var dLat = lat2 - lat1;
    var dLon = toRad(b.lon - a.lon);
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2)
      + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function nearestSite(pin, locations) {
    var best = null;
    var bestKm = Infinity;
    (locations || []).forEach(function (loc) {
      var km = haversineKm(pin, loc);
      if (km < bestKm) {
        bestKm = km;
        best = loc;
      }
    });
    return { site: best, km: bestKm };
  }

  // 0 to 100. 100 only within 25 km, so 🎯 is never reached by rounding up.
  function closeness(km) {
    if (!(km >= 0)) return 0;
    if (km <= FULL_KM) return 100;
    return Math.floor(100 * Math.exp(-(km - FULL_KM) / FALLOFF_KM));
  }

  function distanceScore(km) {
    if (!(km >= 0)) return 0;
    if (km <= FULL_KM) return MAX_ROUND;
    return Math.floor(MAX_ROUND * Math.exp(-(km - FULL_KM) / FALLOFF_KM));
  }

  // Scores saved before the 200-point scale ran into the thousands; bring those onto the new scale.
  function toCurrentScale(total) {
    return total > MAX_GAME ? Math.min(MAX_GAME, Math.round(total * MAX_GAME / OLD_MAX_GAME)) : total;
  }

  function emojiFor(points) {
    for (var i = 0; i < BANDS.length; i++) if (points >= BANDS[i][0]) return BANDS[i][1];
    return BANDS[BANDS.length - 1][1];
  }

  function continentOf(lat, lon) {
    if (lat < -60) return 'Antarctica';
    if (lon >= 110 && lon <= 180 && lat < -8) return 'Oceania';
    if (lon >= 110 && lon <= 180 && lat >= -50 && lat < -8) return 'Oceania';
    if (lon >= -170 && lon <= -30 && lat >= 7) return 'North America';
    if (lon >= -92 && lon <= -30 && lat < 13 && lat >= -56) return 'South America';
    if (lon >= -25 && lon <= 45 && lat >= 35 && lat <= 72) return 'Europe';
    if (lon >= -20 && lon <= 55 && lat < 36 && lat >= -35) return 'Africa';
    if (lon >= 25 && lon <= 180 && lat >= -12) return 'Asia';
    if (lon >= -20 && lon < 25 && lat >= 35) return 'Europe';
    return 'Asia';
  }

  function scorePin(pin, product) {
    var near = nearestSite(pin, product.locations);
    var base = distanceScore(near.km);
    var bonus = 0;
    var bonusWhy = '';
    if (near.site) {
      var pinContinent = pin.continent || continentOf(pin.lat, pin.lon);
      if (pinContinent && near.site.continent && pinContinent === near.site.continent) {
        bonus += CONTINENT_BONUS;
        bonusWhy = 'continent';
      }
      if (near.km <= 400 && pin.country && near.site.country
        && String(pin.country) === String(near.site.country)) {
        bonus += COUNTRY_BONUS;
        bonusWhy = bonusWhy ? 'country+continent' : 'country';
      } else if (near.km <= 400) {
        bonus += COUNTRY_BONUS;
        bonusWhy = bonusWhy ? 'near-site+continent' : 'near-site';
      }
    }
    var total = Math.min(MAX_ROUND, base + bonus);
    if (near.km <= FULL_KM) {
      total = MAX_ROUND + PERFECT_BONUS;
      bonus = PERFECT_BONUS;
      bonusWhy = 'perfect';
    }
    return {
      km: near.km,
      site: near.site,
      base: base,
      bonus: bonus,
      bonusWhy: bonusWhy,
      score: total,
    };
  }

  function formatKm(km) {
    if (!(km >= 0) || !isFinite(km)) return '—';
    if (km < 10) return km.toFixed(1);
    return String(Math.round(km));
  }

  // The answer line runs green, light green, yellow, orange, then red for a guess 6,000 km or more out.
  // The same colours are on the How to play scoring page (assets/tutorial.js).
  var LINE_STOPS = [[25, [63, 214, 106]], [500, [168, 211, 95]], [1500, [242, 194, 92]], [3000, [232, 132, 63]], [6000, [229, 72, 77]]];
  function lineColor(km) {
    var i = 0;
    while (i < LINE_STOPS.length - 1 && km > LINE_STOPS[i][0]) i++;
    var to = LINE_STOPS[i], from = LINE_STOPS[Math.max(0, i - 1)];
    var t = to === from ? 0 : Math.max(0, Math.min(1, (km - from[0]) / (to[0] - from[0])));
    if (!(km >= 0)) { from = to = LINE_STOPS[LINE_STOPS.length - 1]; t = 0; }
    return 'rgb(' + from[1].map(function (c, n) { return Math.round(c + (to[1][n] - c) * t); }).join(', ') + ')';
  }

  function formatDistance(km) {
    if (!(km >= 0) || !isFinite(km)) return '—';
    return formatKm(km * 0.621371) + ' miles / ' + formatKm(km) + ' km';
  }

  var api = {
    lineColor: lineColor,
    formatDistance: formatDistance,
    EARTH_KM: EARTH_KM,
    FULL_KM: FULL_KM,
    FALLOFF_KM: FALLOFF_KM,
    BANDS: BANDS,
    closeness: closeness,
    toCurrentScale: toCurrentScale,
    PERFECT_BONUS: PERFECT_BONUS,
    MAX_GAME: MAX_GAME,
    emojiFor: emojiFor,
    MAX_ROUND: MAX_ROUND,
    CONTINENT_BONUS: CONTINENT_BONUS,
    COUNTRY_BONUS: COUNTRY_BONUS,
    haversineKm: haversineKm,
    nearestSite: nearestSite,
    distanceScore: distanceScore,
    continentOf: continentOf,
    scorePin: scorePin,
    formatKm: formatKm,
  };
  root.MadeHereScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
