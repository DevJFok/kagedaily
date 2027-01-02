// MadeHere with two pins a product: the maker's headquarters, then where it is made. Each is graded out of 10.
// A day uses two pins from HQ_FROM on; earlier days keep the one-pin game and their scores.
const scoring = require('../shared/madehere-scoring');
const { projectId, STAGING_PROJECT } = require('./instanceLimits');

// Production gets a date here only when the owner approves the change.
const HQ_FROM = { [STAGING_PROJECT]: '2027-01-02' };
// A headquarters this close to a factory counts as the same city, so the product sits out.
const MIN_APART_KM = 30;

let data = {};
try { data = require('../data/madehere-hq.json'); } catch (e) { data = {}; }

const hqDay = (date, env = process.env) => {
  const from = HQ_FROM[projectId(env)];
  return !!from && String(date) >= from;
};

function hqOf(product, table = data) {
  const hq = product && table[product.id];
  if (!hq) return null;
  const near = (product.locations || []).some((l) => scoring.haversineKm(hq, l) < MIN_APART_KM);
  return near ? null : { company: hq.company, lat: hq.lat, lon: hq.lon, city: hq.city, country: hq.country, continent: hq.continent };
}

const twoPinProducts = (products, table = data) => (products || []).filter((p) => hqOf(p, table));

// One pin out of 10: the one-pin curve (0 to 17, 20 when perfect), halved.
const grade = (pin, locations) => {
  const r = scoring.scorePin(pin, { locations });
  return { km: r.km, score: Math.round(r.score / 2) };
};

module.exports = { HQ_FROM, MIN_APART_KM, data, hqDay, hqOf, twoPinProducts, grade };
