// MadeHere product catalog. Staging admin creates and edits these records.
// The seed file is the current products.json catalog, so existing ids keep working.

const crypto = require('crypto');

const seed = require('../data/madehere-products.json');

// Factory data that the seed has since corrected. A stored record still holding
// exactly the old fact and sites takes the seed's; an edited record is left alone.
const superseded = require('../data/madehere-superseded.json');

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

// Ids replaced by a specific model (iphone -> iphone-17). Old Firestore docs stay but are not served.
const RETIRED_IDS = new Set(seed.retired || []);

const IMAGE_HOSTS = /^https:\/\/(commons\.wikimedia\.org|upload\.wikimedia\.org|thumb\.wikimedia\.org)\//;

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
  const image = String(src.image || '').trim();
  if (image) {
    if (image.length > 600 || !IMAGE_HOSTS.test(image)) {
      return { ok: false, error: 'photo must be a Wikimedia Commons address' };
    }
    const credit = String(src.image_credit || '').trim();
    if (!credit) return { ok: false, error: 'add the photo credit (author and licence)' };
    value.image = image;
    value.image_credit = credit.slice(0, 160);
    const page = String(src.image_page || '').trim();
    if (page && page.length <= 600 && IMAGE_HOSTS.test(page)) value.image_page = page;
  }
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
  if (doc.image) {
    out.image = doc.image;
    out.image_credit = doc.image_credit || '';
    if (doc.image_page) out.image_page = doc.image_page;
  }
  return out;
}

function isSuperseded(doc) {
  const old = superseded[doc.id];
  return Boolean(old) && doc.fact === old.fact
    && (doc.locations || []).map((l) => l.city).join('|') === old.cities.join('|');
}

// Names the data the saved catalog copy was built from. A deploy that changes any of it rebuilds the copy.
function catalogSeedKey(records) {
  return crypto.createHash('sha1').update(JSON.stringify([seedProducts(), records, superseded])).digest('hex');
}

// Catalog as served: retired ids are dropped, and records saved before photos
// existed pick up the seed photo.
function liveProducts(docs) {
  const seedById = new Map(seedProducts().map((p) => [p.id, p]));
  return (docs || []).filter((d) => d && !RETIRED_IDS.has(d.id)).map((d) => {
    const s = seedById.get(d.id);
    const photo = !d.image && s && s.image
      ? { image: s.image, image_credit: s.image_credit, image_page: s.image_page } : {};
    const fix = s && isSuperseded(d) ? { fact: s.fact, locations: s.locations } : {};
    return publicProduct({ ...d, ...photo, ...fix });
  }).filter(Boolean).sort((a, b) => (a.id < b.id ? -1 : 1));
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
  liveProducts,
  catalogSeedKey,
  RETIRED_IDS,
  dailyIds,
};
