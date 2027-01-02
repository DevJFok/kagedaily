// MadeHere answers stay on the server. A page gets a product's places and fact only by sending a pin,
// and for a daily round the first pin per player per product per day is the one that counts.
const { shiftDate } = require('./madeHereDays');
const hq = require('./madeHereHq');

const PINS = 'kagedaily_madehere_pins';
const HELD_DAYS = 7;
const ANSWERS = ['locations', 'fact'];

// A product as the page may see it before pinning.
function withoutAnswer(product) {
  const out = { ...product };
  ANSWERS.forEach((k) => delete out[k]);
  return out;
}

function createPinStore(db) {
  const ref = (uid, date) => db.doc(`${PINS}/${date}_${uid}`);
  return {
    async read(uid, date) {
      const snap = await ref(uid, date).get();
      return (snap.exists && snap.data().pins) || {};
    },
    // Keeps the first pin and returns whichever one is kept.
    async first(uid, date, id, pin) {
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref(uid, date));
        const pins = (snap.exists && snap.data().pins) || {};
        if (pins[id]) return pins[id];
        tx.set(ref(uid, date), { date, uid, pins: { ...pins, [id]: pin }, updated_at: new Date() });
        return pin;
      });
    },
  };
}

// Ids that today's and the coming week's daily rounds use. Practice and rooms can't open these.
async function heldIds(store, today, plannedIds) {
  const held = new Set();
  const day = await store.day(today, today);
  ((day && day.products) || []).forEach((p) => held.add(p.id));
  for (let i = 1; i <= HELD_DAYS; i++) {
    (await plannedIds(shiftDate(today, i))).forEach((id) => held.add(id));
  }
  return held;
}

const fail = (status, error) => ({ status, body: { ok: false, error } });
const answer = (product, pin) => ({ status: 200, body: { ok: true, locations: product.locations, fact: product.fact, pin } });
// The headquarters pin gets the headquarters only: where it is made waits for the second pin.
const hqAnswer = (site, pin) => ({ status: 200, body: { ok: true, hq: site, pin } });

// body: { id, lat, lon, date, mode }. mode 'daily' records the pin; 'practice' and 'room' do not.
async function reveal({ body, uid, today, store, pins, plannedIds }) {
  const { id, lat, lon, date, mode, part } = body || {};
  if (typeof id !== 'string' || typeof lat !== 'number' || typeof lon !== 'number'
    || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return fail(400, 'bad pin');
  if (mode === 'daily') {
    // Yesterday covers a round still open at midnight.
    if (date !== today && date !== shiftDate(today, -1)) return fail(400, 'wrong date');
    if (!uid) return fail(401, 'sign-in token required');
    const day = await store.day(date, today);
    const product = day && day.products.find((p) => p.id === id);
    if (!product) return fail(400, 'wrong product');
    if (part === 'hq') {
      const site = day.two_pins && hq.hqOf(product);
      if (!site) return fail(400, 'no headquarters round');
      return hqAnswer(site, await pins.first(uid, date, `${id}:hq`, { lat, lon }));
    }
    return answer(product, await pins.first(uid, date, id, { lat, lon }));
  }
  if ((await heldIds(store, today, plannedIds)).has(id)) return fail(403, 'that product is in a daily round');
  const product = (await store.catalog()).find((p) => p.id === id);
  if (!product) return fail(404, 'no such product');
  if (part === 'hq') {
    const site = hq.hqOf(product);
    return site ? hqAnswer(site, { lat, lon }) : fail(400, 'no headquarters round');
  }
  return answer(product, { lat, lon });
}

module.exports = { PINS, withoutAnswer, createPinStore, heldIds, reveal };
