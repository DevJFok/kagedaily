// OrderUp private rooms: one topic that is not in this week's puzzles, the same block order for everyone in the
// room (from a shared seed), judged like the daily game. The browser holds its run, so a room writes nothing.
const { view, judge, buildDay, readyTopics, topicsForDate } = require('./orderupService');
const { heldRound } = require('./orderupPractice');

const ID = /^[a-z0-9-]{1,60}$/;
const DAYS_HELD_BACK = 8; // today and the next seven

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function datesFrom(today, count) {
  const start = Date.parse(today + 'T00:00:00Z');
  return Array.from({ length: count }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10));
}

// Topics a room may use. planned(date) gives the admin's or the code's picks, or the fixed day's topic ids.
async function pool(topics, today, planned) {
  const all = readyTopics(topics);
  const held = new Set();
  for (const date of datesFrom(today.date, DAYS_HELD_BACK)) {
    const picks = await planned(date);
    // Every pick is held back, including the second one on a day that still has two.
    (picks && picks.length ? picks : (topicsForDate(all, date) || []).map((t) => t.id)).forEach((id) => held.add(id));
  }
  const banned = new Set((today.topics || []).map((t) => t.topic_id));
  const free = all.filter((t) => !held.has(t.id) && !banned.has(t.id));
  // A small topic list falls back to leaving out only today's.
  return free.length ? free : all.filter((t) => !banned.has(t.id));
}

// body is null for a new room topic; otherwise { room: { topic, seed, placed, lives, correct, streak, points }, step?, index? }.
function handle({ today, body, topics, random = Math.random }) {
  if (!body) {
    if (!topics.length) return { status: 404, body: { ok: false, error: 'no room topic yet' } };
    const topic = topics[Math.floor(random() * topics.length)];
    return { status: 200, body: { ok: true, topic: topic.id, seed: Math.floor(random() * 2147483647) } };
  }
  const input = body.room || {};
  const topic = ID.test(input.topic || '') && topics.find((t) => t.id === input.topic);
  if (!topic || !Number.isInteger(input.seed) || input.seed < 0) return { status: 400, body: { ok: false, error: 'bad room game' } };
  const day = buildDay([topic], today.date, seeded(input.seed));
  let run = { rounds: [heldRound(input)] };
  let correct = null;
  let slip = null;
  let life = false;
  if (body.step !== undefined) {
    const out = judge(day, run, 0, Number(body.step), Number(body.index));
    if (out.status === 400) return { status: 400, body: { ok: false, error: 'bad placement' } };
    ({ run, correct } = out);
    slip = out.slip || null;
    life = !!out.life;
    if (out.status !== 200) return { status: out.status, body: { ok: false, error: 'out of step' } };
  }
  const r = run.rounds[0];
  const room = { topic: topic.id, seed: input.seed, placed: r.placed, lives: r.lives, correct: r.correct, streak: r.streak, points: r.points, ...(r.misses ? { misses: r.misses } : {}) };
  return { status: 200, body: { ...view(day, run, 0), correct, slip, life, room } };
}

module.exports = { pool, handle, datesFrom, seeded };
