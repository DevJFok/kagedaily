// Firestore side of OrderUp.
//   kagedaily_orderup_topics/{id}       title, value_label, as_of, source_url, status (draft|approved), seq, items[21]
//   kagedaily_orderup_picks/{date}      the admin's topics for a date (optional)
//   kagedaily_orderup_schedule/{date}   the day's topics and block order, fixed once the first player arrives
//   kagedaily_orderup_runs/{date_uid}   how far one player got (one run per player per day)
// Finished scores are saved like every other game, under scores/orderup/{uid}/{date}.
const { PER_DAY, APART_DAYS, LOOK_BACK, topicsForDate, historyEntry, buildDay, freshRun, judge, usesLives } = require('./orderupService');
const { seedTopics } = require('./orderupPool');
const SUPERSEDED = require('../data/orderup-superseded.json');

// A stored topic that still holds a figure the seed has since replaced takes the seed's item. Other edits stay.
function refreshed(topic, seed) {
  const old = SUPERSEDED[topic.id];
  if (!old || !seed) return topic;
  return { ...topic, items: topic.items.map((item) => (old.includes(item.value) && seed.items.find((s) => s.name === item.name)) || item) };
}
const items = require('./items');

const TOPICS = 'kagedaily_orderup_topics';
const SCHEDULE = 'kagedaily_orderup_schedule';
// Topics picked ahead in the code. An admin pick for the same date wins.
const PLAN = require('../data/orderup-schedule.json');
const RUNS = 'kagedaily_orderup_runs';
const PICKS = 'kagedaily_orderup_picks';
const SYNCED = 'kagedaily_items_sync/orderup';
let checked = false; // once per running instance

// Days and runs saved by the old one-topic version are treated as not there.
const runOf = (snap, day) => (snap.exists && Array.isArray(snap.data().rounds) && snap.data().rounds.length === day.topics.length
  ? snap.data() : freshRun(day.topics.length, usesLives(day)));
const isDay = (snap) => snap.exists && Array.isArray(snap.data().topics);

function createOrderUpStore(db) {
  const runRef = (date, uid) => db.doc(`${RUNS}/${date}_${uid}`);

  // Adds topics from the seed file that are not in Firestore yet. Edits made in Firestore are kept.
  async function topics() {
    const col = db.collection(TOPICS);
    let snap = await col.get();
    const have = new Set(snap.docs.map((d) => d.id));
    const seed = seedTopics();
    const missing = seed.map((t, i) => ({ ...t, seq: i + 1 })).filter((t) => !have.has(t.id));
    if (missing.length) {
      const batch = db.batch();
      missing.forEach((t) => batch.set(col.doc(t.id), { ...t, updated_at: new Date() }));
      await batch.commit();
      snap = await col.get();
    }
    const bySeed = new Map(seed.map((t) => [t.id, t]));
    return snap.docs.map((d) => refreshed({ ...d.data(), id: d.id }, bySeed.get(d.id)));
  }

  async function day(date) {
    const ref = db.doc(`${SCHEDULE}/${date}`);
    const found = await ref.get();
    if (isDay(found)) return found.data();
    const [all, picked] = await Promise.all([topics(), db.doc(`${PICKS}/${date}`).get()]);
    const chosen = topicsForDate(all, date, picked.exists ? picked.data().topic_ids : PLAN[date], await history(date, all));
    if (!chosen) return null;
    const built = buildDay(chosen, date);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (isDay(snap)) return snap.data();
      tx.set(ref, built);
      return built;
    });
  }

  // Days already played, newest first, and one of them. Neither builds a day.
  async function pastDays(before, limit = 30) {
    const snap = await db.collection(SCHEDULE).where('date', '<', before).orderBy('date', 'desc').limit(limit).get();
    return snap.docs.map((d) => d.data()).filter((d) => Array.isArray(d.topics));
  }

  async function readDay(date) {
    const snap = await db.doc(`${SCHEDULE}/${date}`).get();
    return isDay(snap) ? snap.data() : null;
  }

  async function run(today, uid) {
    return runOf(await runRef(today.date, uid).get(), today);
  }

  async function place(today, uid, round, step, index, test) {
    const ref = runRef(today.date, uid);
    return db.runTransaction(async (tx) => {
      const result = judge(today, runOf(await tx.get(ref), today), round, step, index);
      if (result.correct !== null) tx.set(ref, { ...result.run, date: today.date, uid, updated_at: new Date(), ...(test ? { test: true } : {}) });
      return result;
    });
  }

  async function markRecorded(date, uid) {
    await runRef(date, uid).set({ recorded: true }, { merge: true });
  }

  async function saveTopic(topic) {
    const all = await topics();
    const old = all.find((t) => t.id === topic.id);
    const seq = old ? old.seq : all.reduce((max, t) => Math.max(max, t.seq || 0), 0) + 1;
    await db.doc(`${TOPICS}/${topic.id}`).set({ ...topic, seq, updated_at: new Date() });
    await copy([{ ...topic, seq }], {});
    return { ...topic, seq };
  }

  // The shared-format copy. A failure here must not stop the game.
  async function copy(list, options) {
    try {
      await items.syncItems(db, 'orderup', list.map(items.topicItem), options);
    } catch (err) {
      console.error('orderup item sync failed', err && err.message);
    }
  }

  // First copy of the topics that existed before the shared format, redone when the seed file changes.
  async function copyOnce() {
    if (checked) return;
    checked = true;
    try {
      const key = require('crypto').createHash('sha1').update(JSON.stringify(seedTopics())).digest('hex');
      const done = await db.doc(SYNCED).get();
      if (done.exists && done.data().seed === key) return;
      await copy((await topics()).map(({ updated_at, ...t }) => t), { full: true });
      await db.doc(SYNCED).set({ seed: key, at: new Date() });
    } catch (err) {
      console.error('orderup first copy failed', err && err.message);
    }
  }

  // What the admin page shows for each date: the picks, and whether the day is already fixed.
  async function schedule(dates) {
    const all = await topics();
    const past = dates.length ? await history(dates[0], all) : [];
    const rows = await Promise.all(dates.map(async (date) => {
      const [fixed, picked] = await Promise.all([db.doc(`${SCHEDULE}/${date}`).get(), db.doc(`${PICKS}/${date}`).get()]);
      const ids = picked.exists ? picked.data().topic_ids : null;
      if (isDay(fixed)) return { date, topic_ids: fixed.data().topics.map((t) => t.topic_id), picked: !!ids, locked: true };
      return { date, picks: ids || PLAN[date], picked: !!ids, locked: false };
    }));
    // Automatic picks are worked out in date order, so each one sees the days before it.
    return rows.map((row) => {
      if (row.locked) return row;
      const { picks, ...rest } = row;
      const chosen = topicsForDate(all, row.date, picks, past) || [];
      past.push(historyEntry(row.date, chosen));
      return { ...rest, topic_ids: chosen.map((t) => t.id) };
    });
  }

  // ids = null goes back to the automatic pick. A day someone has already opened cannot change.
  async function setDay(date, ids) {
    if (isDay(await db.doc(`${SCHEDULE}/${date}`).get())) return false;
    const ref = db.doc(`${PICKS}/${date}`);
    if (ids) await ref.set({ date, topic_ids: ids, updated_at: new Date() });
    else await ref.delete();
    return true;
  }

  // The topic ids a date has, or has been given: fixed day, then the admin's pick, then the code's plan.
  async function planned(date) {
    const [fixed, picked] = await Promise.all([db.doc(`${SCHEDULE}/${date}`).get(), db.doc(`${PICKS}/${date}`).get()]);
    if (isDay(fixed)) return fixed.data().topics.map((t) => t.topic_id);
    const ids = picked.exists ? picked.data().topic_ids : PLAN[date];
    return ids && ids.slice(0, PER_DAY); // picks saved when a day had two topics
  }

  // What the 30-day rule looks at for a date: days played before it, and fixed days or picks after it.
  async function history(date, all) {
    const after = Array.from({ length: APART_DAYS - 1 }, (_, i) => new Date(Date.parse(date + 'T00:00:00Z') + (i + 1) * 86400000).toISOString().slice(0, 10));
    const [before, ahead] = await Promise.all([pastDays(date, LOOK_BACK), Promise.all(after.map(async (d) => ({ d, ids: await planned(d) })))]);
    return before.map((d) => historyEntry(d.date, d.topics))
      .concat(ahead.filter((a) => a.ids).map((a) => historyEntry(a.d, a.ids.map((id) => all.find((t) => t.id === id)).filter(Boolean))));
  }

  return { history, planned, copyOnce, topics, day, pastDays, readDay, run, place, markRecorded, saveTopic, schedule, setDay };
}

module.exports = { createOrderUpStore, refreshed };
