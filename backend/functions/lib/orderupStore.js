// Firestore side of OrderUp.
//   kagedaily_orderup_topics/{id}       title, value_label, as_of, source_url, status (draft|approved), seq, items[21]
//   kagedaily_orderup_schedule/{date}   the day's topic and the order its blocks appear, the same for everyone
//   kagedaily_orderup_runs/{date_uid}   how far one player got (one run per player per day)
// Finished scores are saved like every other game, under scores/orderup/{uid}/{date}.
const { topicForDate, buildDay, freshRun, judge } = require('./orderupService');

const TOPICS = 'kagedaily_orderup_topics';
const SCHEDULE = 'kagedaily_orderup_schedule';
const RUNS = 'kagedaily_orderup_runs';

function createOrderUpStore(db) {
  const runRef = (date, uid) => db.doc(`${RUNS}/${date}_${uid}`);

  // Adds topics from the seed file that are not in Firestore yet. Edits made in Firestore are kept.
  async function topics() {
    const col = db.collection(TOPICS);
    let snap = await col.get();
    const have = new Set(snap.docs.map((d) => d.id));
    const seed = require('../data/orderup-topics.json').topics;
    const missing = seed.map((t, i) => ({ ...t, seq: i + 1 })).filter((t) => !have.has(t.id));
    if (missing.length) {
      const batch = db.batch();
      missing.forEach((t) => batch.set(col.doc(t.id), { ...t, updated_at: new Date() }));
      await batch.commit();
      snap = await col.get();
    }
    return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  }

  async function day(date) {
    const ref = db.doc(`${SCHEDULE}/${date}`);
    const found = await ref.get();
    if (found.exists) return found.data();
    const topic = topicForDate(await topics(), date);
    if (!topic) return null;
    const built = buildDay(topic, date);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) return snap.data();
      tx.set(ref, built);
      return built;
    });
  }

  async function run(date, uid) {
    const snap = await runRef(date, uid).get();
    return snap.exists ? snap.data() : freshRun();
  }

  async function place(today, uid, step, index) {
    const ref = runRef(today.date, uid);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const result = judge(today, snap.exists ? snap.data() : freshRun(), step, index);
      if (result.correct !== null) tx.set(ref, { ...result.run, date: today.date, uid, updated_at: new Date() });
      return result;
    });
  }

  async function markRecorded(date, uid) {
    await runRef(date, uid).set({ recorded: true }, { merge: true });
  }

  return { day, run, place, markRecorded };
}

module.exports = { createOrderUpStore };
