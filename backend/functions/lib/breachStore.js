// Firestore side of Breach.
//   kagedaily_breach_sets/{id}        theme, chips, seed weights, status (draft|approved), seq
//   kagedaily_breach_picks/{date}     the admin's day for a date (optional)
//   kagedaily_breach_schedule/{date}  the day's content, saved once and never recomputed
//   kagedaily_breach_counts/{date_r}  players, chip picks and exact codes locked in round r
//   kagedaily_breach_runs/{date_uid}  one player's locked rounds (one run per player per day)
const rules = require('./breachService');

const SETS = 'kagedaily_breach_sets';
const PICKS = 'kagedaily_breach_picks';
const SCHEDULE = 'kagedaily_breach_schedule';
const COUNTS = 'kagedaily_breach_counts';
const RUNS = 'kagedaily_breach_runs';
const SEED = () => require('../data/breach-days.json').sets;

function createBreachStore(db) {
  const runRef = (date, uid) => db.doc(`${RUNS}/${date}_${uid}`);
  const countRef = (date, round) => db.doc(`${COUNTS}/${date}_${round}`);

  // Adds days from the seed file that are not in Firestore yet. Edits made in Firestore are kept.
  async function sets() {
    const col = db.collection(SETS);
    let snap = await col.get();
    const have = new Set(snap.docs.map((d) => d.id));
    const missing = SEED().map((s, i) => ({ ...s, seq: i + 1 })).filter((s) => !have.has(s.id));
    if (missing.length) {
      const batch = db.batch();
      missing.forEach((s) => batch.set(col.doc(s.id), { ...s, updated_at: new Date() }));
      await batch.commit();
      snap = await col.get();
    }
    return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  }

  async function savedDay(date) {
    const snap = await db.doc(`${SCHEDULE}/${date}`).get();
    return snap.exists ? snap.data() : null;
  }

  async function day(date) {
    const found = await savedDay(date);
    if (found) return found;
    const [all, picked] = await Promise.all([sets(), db.doc(`${PICKS}/${date}`).get()]);
    const set = rules.setForDate(all, date, picked.exists ? picked.data().set_id : null);
    if (!set) return null;
    const ref = db.doc(`${SCHEDULE}/${date}`);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) return snap.data();
      const built = rules.buildDay(set, date);
      tx.set(ref, built);
      return built;
    });
  }

  async function run(date, uid) {
    const snap = await runRef(date, uid).get();
    return snap.exists ? snap.data() : { rounds: [] };
  }

  // Scores the code against everyone who locked before, then adds it to the counts.
  async function lock(today, uid, round, code) {
    const ref = runRef(today.date, uid);
    return db.runTransaction(async (tx) => {
      const [mine, tally] = await Promise.all([tx.get(ref), tx.get(countRef(today.date, round))]);
      const before = mine.exists ? mine.data() : { rounds: [] };
      if (round !== before.rounds.length) return { status: 409, run: before };
      if (!rules.validCode(today, round, code)) return { status: 400, run: before };
      const counts = tally.exists ? tally.data() : { players: 0, picks: {}, codes: {} };
      const result = rules.score(today, round, counts, code);
      const picks = { ...counts.picks };
      code.forEach((chip, slot) => {
        picks[slot] = { ...picks[slot], [chip]: ((picks[slot] || {})[chip] || 0) + 1 };
      });
      const key = rules.codeKey(code);
      const after = { rounds: before.rounds.concat({ code, ...result }) };
      tx.set(countRef(today.date, round), { players: counts.players + 1, picks, codes: { ...counts.codes, [key]: (counts.codes[key] || 0) + 1 } });
      tx.set(ref, { ...after, date: today.date, uid, recorded: false, updated_at: new Date() });
      return { status: 200, run: after, result, replay: rules.replay(today, round, counts, code, result.rank) };
    });
  }

  async function markRecorded(date, uid) {
    await runRef(date, uid).set({ recorded: true }, { merge: true });
  }

  // The most predictable codes of a finished day.
  async function report(date) {
    const past = await savedDay(date);
    if (!past) return null;
    const rounds = await Promise.all(rules.ROUNDS.map(async (r, i) => {
      const snap = await countRef(date, i).get();
      const counts = snap.exists ? snap.data() : {};
      return {
        players: counts.players || 0,
        top: rules.top(past, i, counts, 5).map((code) => r.slots.map((type, s) => rules.chipsFor(past, i, type)[code[s]])),
      };
    }));
    return { date, theme: past.theme, hack_theme: past.hack_theme, rounds };
  }

  async function saveSet(set) {
    const all = await sets();
    const old = all.find((s) => s.id === set.id);
    const seq = old ? old.seq : all.reduce((max, s) => Math.max(max, s.seq || 0), 0) + 1;
    await db.doc(`${SETS}/${set.id}`).set({ ...set, seq, updated_at: new Date() });
    return { ...set, seq };
  }

  // What the admin page shows for each date: the day, and whether it is already fixed.
  async function schedule(dates) {
    const all = await sets();
    return Promise.all(dates.map(async (date) => {
      const [fixed, picked] = await Promise.all([savedDay(date), db.doc(`${PICKS}/${date}`).get()]);
      const id = picked.exists ? picked.data().set_id : null;
      if (fixed) return { date, set_id: fixed.set_id, theme: fixed.theme, picked: !!id, locked: true };
      const set = rules.setForDate(all, date, id);
      return { date, set_id: set ? set.id : null, theme: set ? set.theme : '', picked: !!id, locked: false };
    }));
  }

  // id = null goes back to the automatic pick. A day someone has already opened cannot change.
  async function setDay(date, id) {
    if (await savedDay(date)) return false;
    const ref = db.doc(`${PICKS}/${date}`);
    if (id) await ref.set({ date, set_id: id, updated_at: new Date() });
    else await ref.delete();
    return true;
  }

  return { sets, day, run, lock, markRecorded, report, saveSet, schedule, setDay };
}

module.exports = { createBreachStore };
