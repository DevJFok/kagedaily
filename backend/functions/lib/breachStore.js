// Firestore side of Breach. Days and their answers are only ever added through the admin page.
//   kagedaily_breach_v3_sets/{id}        target, clues, answer, defend chips and weights, status (draft|approved), seq
//   kagedaily_breach_v3_picks/{date}     the admin's day for a date (optional)
//   kagedaily_breach_v3_schedule/{date}  the day's content, saved once and never recomputed
//   kagedaily_breach_v3_counts/{date}    players, chip picks and exact codes locked in the defend round
//   kagedaily_breach_v3_runs/{date_uid}  one player's run: the marks of each guess (never the typed text) and the locked code
const rules = require('./breachService');

const SETS = 'kagedaily_breach_v3_sets';
const PICKS = 'kagedaily_breach_v3_picks';
const SCHEDULE = 'kagedaily_breach_v3_schedule';
const COUNTS = 'kagedaily_breach_v3_counts';
const RUNS = 'kagedaily_breach_v3_runs';

function createBreachStore(db) {
  const runRef = (date, uid) => db.doc(`${RUNS}/${date}_${uid}`);
  const countRef = (date) => db.doc(`${COUNTS}/${date}`);
  const emptyRun = () => ({ guesses: [], defend: null });

  async function sets() {
    const snap = await db.collection(SETS).get();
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
    return snap.exists ? snap.data() : emptyRun();
  }

  // Round 1: keeps only the marks of a guess. `guess` is already parsed.
  async function guess(today, uid, number, parsed) {
    const ref = runRef(today.date, uid);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const before = snap.exists ? snap.data() : emptyRun();
      if (rules.crackOver(before.guesses) || number !== before.guesses.length) return { status: 409, run: before };
      const marks = rules.markGuess(rules.parseGuess(today.answer), parsed);
      const after = { guesses: before.guesses.concat(marks), defend: null };
      tx.set(ref, { ...after, date: today.date, uid, recorded: false, updated_at: new Date() });
      return { status: 200, run: after };
    });
  }

  // Round 2: scores the code against everyone who locked before, then adds it to the counts.
  async function lock(today, uid, code) {
    const ref = runRef(today.date, uid);
    return db.runTransaction(async (tx) => {
      const [mine, tally] = await Promise.all([tx.get(ref), tx.get(countRef(today.date))]);
      const before = mine.exists ? mine.data() : emptyRun();
      if (!rules.crackOver(before.guesses) || before.defend) return { status: 409, run: before };
      if (!rules.validCode(today, code)) return { status: 400, run: before };
      const counts = tally.exists ? tally.data() : {};
      const result = rules.score(today, counts, code);
      const after = { guesses: before.guesses, defend: { code, ...result, reasons: rules.reasons(today, counts, code) } };
      tx.set(countRef(today.date), rules.addCode(counts, code));
      tx.set(ref, { ...after, date: today.date, uid, recorded: false, updated_at: new Date() });
      return { status: 200, run: after, replay: rules.replay(today, counts, code, result.rank) };
    });
  }

  async function markRecorded(date, uid) {
    await runRef(date, uid).set({ recorded: true }, { merge: true });
  }

  // Yesterday's answer and the most predictable codes.
  async function report(date) {
    const past = await savedDay(date);
    if (!past) return null;
    const snap = await countRef(date).get();
    const counts = snap.exists ? snap.data() : {};
    return {
      date,
      target: past.target,
      answer: past.answer,
      theme: past.defend.theme,
      players: counts.players || 0,
      top: rules.top(past, counts, 5).map((code) => code.map((token) => rules.chipText(past, token))),
    };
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
      if (fixed) return { date, set_id: fixed.set_id, target: fixed.target, picked: !!id, locked: true };
      const set = rules.setForDate(all, date, id);
      return { date, set_id: set ? set.id : null, target: set ? set.target : '', picked: !!id, locked: false };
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

  return { sets, day, run, guess, lock, markRecorded, report, saveSet, schedule, setDay };
}

module.exports = { createBreachStore };
