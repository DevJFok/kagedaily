// MadeHere: which five products a date plays, and the cached catalog.
//   kagedaily_madehere_days/{date}          the day's five products, chosen once and never recomputed
//   kagedaily_madehere_snapshot/catalog     the whole catalog as served, rebuilt when an admin edits it
// The admin schedule (kagedaily_madehere_archive) wins when a day is first chosen.
const { dailyIds } = require('./madeHereCatalog');
const hq = require('./madeHereHq');

// Days picked ahead in the code. An admin entry for the same date wins.
const PLAN = require('../data/madehere-schedule.json');
const CARS = new Set(['\u{1F697}', '\u{1F699}', '\u{1F698}', '\u{1F695}', '\u{1F3CE}\uFE0F', '\u{1F6FB}', '\u{1F40E}']);

const DAYS = 'kagedaily_madehere_days';
const ARCHIVE = 'kagedaily_madehere_archive';
const SNAPSHOT = 'kagedaily_madehere_snapshot/catalog';
const ROUNDS = 5;
const NO_REPEAT_DAYS = 7;
const CATALOG_TTL_MS = 60000;

const shiftDate = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);

function hashDate(dateStr) {
  let h = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle(list, seed) {
  let a = seed >>> 0;
  const rand = () => {
    a |= 0;
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// The pick the browser used before days were stored (madehere/daily.js). Kept so the first stored day
// matches what players already saw that day.
function legacyPick(products, date) {
  return seededShuffle(products.filter((p) => !p.practiceOnly), hashDate(date)).slice(0, ROUNDS);
}

// Admin ids, if they name five different daily products.
function scheduledPick(products, ids) {
  if (!Array.isArray(ids) || ids.length !== ROUNDS || new Set(ids).size !== ROUNDS) return null;
  const ok = dailyIds(products);
  if (!ids.every((id) => ok.has(id))) return null;
  return ids.map((id) => products.find((p) => p.id === id));
}

// Five products not used nearby, with at most one car. If the pool is too small for that, the rest fill in.
function freshPick(products, date, recent) {
  const pool = seededShuffle(products.filter((p) => !p.practiceOnly), hashDate(date));
  const fresh = pool.filter((p) => !recent.has(p.id));
  const ordered = fresh.concat(pool.filter((p) => recent.has(p.id)));
  let cars = 0;
  const picked = ordered.filter((p) => !CARS.has(p.emoji) || ++cars === 1).slice(0, ROUNDS);
  return picked.concat(ordered.filter((p) => !picked.includes(p))).slice(0, ROUNDS);
}

function createMadeHereStore(db, { build, seedKey, plan = PLAN, now = () => Date.now(), twoPins = hq.hqDay }) {
  let cached = null;
  const knownDays = new Map();

  // Reads the source records once and saves the result as one document.
  async function rebuild() {
    const products = await build();
    await db.doc(SNAPSHOT).set({ products, seed_key: seedKey, built_at: new Date(now()) });
    cached = { products, at: now() };
    return products;
  }

  async function catalog() {
    if (cached && now() - cached.at < CATALOG_TTL_MS) return cached.products;
    const snap = await db.doc(SNAPSHOT).get();
    // A deploy that changes the seed list makes the saved copy out of date.
    if (!snap.exists || snap.data().seed_key !== seedKey) return rebuild();
    cached = { products: snap.data().products, at: now() };
    return cached.products;
  }

  const read = async (col, date) => {
    const snap = await db.doc(`${col}/${date}`).get();
    return snap.exists ? snap.data() : null;
  };

  // The admin's entry for a date, or the one picked ahead in the code.
  const planned = async (date) => (await read(ARCHIVE, date)) || (plan[date] ? { date, product_ids: plan[date] } : null);

  // Returns the stored day. Only `today` is ever chosen; other dates are returned only if already stored.
  async function day(date, today) {
    // Today can still be replaced by an admin, so only past days are remembered.
    if (date !== today && knownDays.has(date)) return knownDays.get(date);
    let found = await read(DAYS, date);
    if (!found && date === today) found = await choose(date);
    if (found) knownDays.set(date, found);
    return found;
  }

  async function choose(date) {
    const all = await catalog();
    // A two-pin day only plays products whose headquarters is somewhere else than every factory.
    const two = twoPins(date);
    const products = two ? hq.twoPinProducts(all) : all;
    const first = await db.collection(DAYS).orderBy('date').limit(1).get();
    const firstStored = first.empty ? date : first.docs[0].data().date;
    const own = await planned(date);
    let picked = own ? scheduledPick(products, own.product_ids) : null;
    const scheduled = !!picked;
    // Picks made ahead keep the products that qualify for two pins; the rest are filled in below.
    const kept = !picked && two && own && scheduledPick(all, own.product_ids)
      ? own.product_ids.map((id) => products.find((p) => p.id === id)).filter(Boolean) : [];
    // With nothing stored yet, today may already have been played with the old pick.
    if (!picked && first.empty) picked = legacyPick(products, date);
    if (!picked) {
      const recent = new Set();
      const add = (ids) => (ids || []).forEach((id) => recent.add(id));
      for (let i = 1; i < NO_REPEAT_DAYS; i++) {
        const back = shiftDate(date, -i);
        const [stored, before, ahead] = await Promise.all([
          read(DAYS, back), planned(back), planned(shiftDate(date, i)),
        ]);
        add(ahead && ahead.product_ids);
        if (stored) add(stored.products.map((p) => p.id));
        else if (before) add(before.product_ids);
        else if (back < firstStored) add(legacyPick(products, back).map((p) => p.id));
      }
      kept.forEach((p) => recent.add(p.id));
      picked = kept.length ? kept.concat(freshPick(products.filter((p) => !kept.includes(p)), date, recent)).slice(0, ROUNDS) : freshPick(products, date, recent);
    }
    const value = { date, products: picked, scheduled, ...(two ? { two_pins: true } : {}), created_at: new Date(now()) };
    const ref = db.doc(`${DAYS}/${date}`);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) return snap.data();
      tx.set(ref, value);
      return value;
    });
  }

  const isStored = async (date) => !!(await read(DAYS, date));
  const stored = (date) => read(DAYS, date);

  // An admin's deliberate change to a day that has already started. False if the ids are not five daily products.
  async function replace(date, ids) {
    const two = twoPins(date);
    const picked = scheduledPick(two ? hq.twoPinProducts(await catalog()) : await catalog(), ids);
    if (!picked) return false;
    await db.doc(`${DAYS}/${date}`).set({ date, products: picked, scheduled: true, ...(two ? { two_pins: true } : {}), created_at: new Date(now()) });
    knownDays.delete(date);
    return true;
  }

  return { rebuild, catalog, day, isStored, stored, replace };
}

module.exports = { PLAN, createMadeHereStore, legacyPick, freshPick, scheduledPick, shiftDate, NO_REPEAT_DAYS, DAYS, SNAPSHOT };
