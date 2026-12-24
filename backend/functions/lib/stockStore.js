// Firestore side of the stock game.
//   kagedaily_stock_schedule/{date}     the day's five stocks and price paths, fixed when the first player arrives
//   kagedaily_stock_runs/{date_uid}     one player's locked guesses
// Finished scores are saved like every other game, under scores/stock/{uid}/{date}.
const { buildDay, freshRun, judge } = require('./stockService');

const SCHEDULE = 'kagedaily_stock_schedule';
const RUNS = 'kagedaily_stock_runs';

const runOf = (snap) => (snap.exists && Array.isArray(snap.data().guesses) ? snap.data() : freshRun());

function createStockStore(db) {
  const runRef = (date, uid) => db.doc(`${RUNS}/${date}_${uid}`);

  async function day(date) {
    const ref = db.doc(`${SCHEDULE}/${date}`);
    const found = await ref.get();
    if (found.exists) return found.data();
    const built = buildDay(date);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) return snap.data();
      tx.set(ref, built);
      return built;
    });
  }

  async function run(date, uid) {
    return runOf(await runRef(date, uid).get());
  }

  async function guess(today, uid, round, value) {
    const ref = runRef(today.date, uid);
    return db.runTransaction(async (tx) => {
      const start = today.rounds[round] ? today.rounds[round].closes[0] : 0;
      const result = judge(runOf(await tx.get(ref)), round, value, start);
      if (result.saved) tx.set(ref, { ...result.run, date: today.date, uid, updated_at: new Date() });
      return result;
    });
  }

  async function markRecorded(date, uid) {
    await runRef(date, uid).set({ recorded: true }, { merge: true });
  }

  return { day, run, guess, markRecorded };
}

module.exports = { createStockStore };
