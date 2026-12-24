// MadeHere product catalog. Staging admin creates and edits these records.
// The seed file is the current products.json catalog, so existing ids keep working.

const seed = require('../data/madehere-products.json');

const PRODUCT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CONTINENTS = [
  'Africa', 'Antarctica', 'Asia', 'Europe', 'North America', 'Oceania', 'South America',
];
const MIN_SITES = 1;
const MAX_SITES = 4;

function continentOf(lat, lon) {
  if (lat < -60) return 'Antarctica';
  if (lon >= 110 && lon <= 180 && lat < -8) return 'Oceania';
  if (lon >= -170 && lon <= -30 && lat >= 7) return 'North America';
  if (lon >= -92 && lon <= -30 && lat < 13 && lat >= -56) return 'South America';
  if (lon >= -25 && lon <= 45 && lat >= 35 && lat <= 72) return 'Europe';
  if (lon >= -20 && lon <= 55 && lat < 36 && lat >= -35) return 'Africa';
  if (lon >= 25 && lon <= 180 && lat >= -12) return 'Asia';
  if (lon >= -20 && lon < 25 && lat >= 35) return 'Europe';
  return 'Asia';
}

function seedProducts() {
  return (seed.products || []).map(normalizeStored).filter(Boolean);
}

function normalizeStored(raw) {
  const checked = validateProduct(raw, { requireId: true });
  return checked.ok ? checked.value : null;
}

function finiteNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function validateSite(raw, index) {
  const site = raw || {};
  const lat = finiteNumber(site.lat);
  const lon = finiteNumber(site.lon);
  const city = String(site.city || '').trim();
  const country = String(site.country || '').trim();
  if (lat == null || lat < -90 || lat > 90) {
    return { ok: false, error: 'site ' + (index + 1) + ' needs a latitude from -90 to 90' };
  }
  if (lon == null || lon < -180 || lon > 180) {
    return { ok: false, error: 'site ' + (index + 1) + ' needs a longitude from -180 to 180' };
  }
  if (lat === 0 && lon === 0) {
    return { ok: false, error: 'site ' + (index + 1) + ' needs a real manufacturing coordinate' };
  }
  if (!city) return { ok: false, error: 'site ' + (index + 1) + ' needs a city' };
  if (!country) return { ok: false, error: 'site ' + (index + 1) + ' needs a country' };
  let continent = String(site.continent || '').trim();
  if (continent && !CONTINENTS.includes(continent)) {
    return { ok: false, error: 'site ' + (index + 1) + ' has an unknown continent' };
  }
  if (!continent) continent = continentOf(lat, lon);
  return { ok: true, value: { lat, lon, city, country, continent } };
}

// body.product or the product fields themselves. create requires a new id; edit keeps the id.
function validateProduct(body, opts) {
  opts = opts || {};
  const src = body && body.product && typeof body.product === 'object' ? body.product : (body || {});
  const id = String(src.id || '').trim();
  const name = String(src.name || '').trim();
  const fact = String(src.fact || '').trim();
  const emoji = String(src.emoji || '').trim();
  if (!PRODUCT_ID.test(id)) return { ok: false, error: 'id must be lowercase letters, numbers, and hyphens' };
  if (!name) return { ok: false, error: 'name is required' };
  if (name.length > 80) return { ok: false, error: 'name is too long' };
  if (fact.length < 21) return { ok: false, error: 'fact must be a sentence about where it is made' };
  if (fact.length > 500) return { ok: false, error: 'fact is too long' };
  const locations = Array.isArray(src.locations) ? src.locations : [];
  if (locations.length < MIN_SITES || locations.length > MAX_SITES) {
    return { ok: false, error: 'add 1 to 4 manufacturing sites' };
  }
  const sites = [];
  for (let i = 0; i < locations.length; i++) {
    const site = validateSite(locations[i], i);
    if (!site.ok) return site;
    sites.push(site.value);
  }
  const value = {
    id,
    name,
    fact,
    locations: sites,
    practiceOnly: src.practiceOnly === true,
  };
  if (emoji) value.emoji = emoji.slice(0, 8);
  if (opts.requireId && !value.id) return { ok: false, error: 'id is required' };
  return { ok: true, value };
}

function publicProduct(doc) {
  if (!doc || !doc.id) return null;
  const out = {
    id: doc.id,
    name: doc.name || doc.id,
    fact: doc.fact || '',
    locations: Array.isArray(doc.locations) ? doc.locations : [],
  };
  if (doc.emoji) out.emoji = doc.emoji;
  if (doc.practiceOnly) out.practiceOnly = true;
  return out;
}

function dailyIds(products) {
  const ids = new Set();
  (products || []).forEach((p) => {
    if (p && p.id && !p.practiceOnly) ids.add(p.id);
  });
  return ids;
}

module.exports = {
  PRODUCT_ID,
  CONTINENTS,
  MIN_SITES,
  MAX_SITES,
  continentOf,
  seedProducts,
  validateProduct,
  publicProduct,
  dailyIds,
};
