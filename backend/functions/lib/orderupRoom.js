// OrderUp private rooms: three topics that are not in this week's puzzles, the same blocks for everyone in the room
// (from a shared seed), judged like the daily game. The browser holds its run, so a room writes nothing.
const { view, judge, readyTopics, historyEntry, rulesConstants } = require('./orderupService');
const { chooseDay, buildRoundsDay, pickBlocks, gapsFor, heldRound, kept } = require('./orderupRounds');
const { seeded } = require('./orderupRandom');

const { ROUNDS } = rulesConstants;
const ID = /^[a-z0-9-]{1,60}$/;
const DAYS_HELD_BACK = 8; // today and the next seven

function datesFrom(today, count) {
  const start = Date.parse(today + 'T00:00:00Z');
  return Array.from({ length: count }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10));
}

// Topics a room may use. picks(date) gives the admin's topics for a date, if any; past is the history of days played.
async function pool(topics, today, picks, past = []) {
  const all = readyTopics(topics);
  const banned = new Set((today.topics || []).map((t) => t.topic_id));
  const held = new Set(banned);
  const seen = past.filter((h) => h.date < today.date);
  seen.push(historyEntry(today.date, today.topics || []));
  for (const date of datesFrom(today.date, DAYS_HELD_BACK).slice(1)) {
    const chosen = chooseDay(all, date, await picks(date), seen) || [];
    const built = buildRoundsDay(chosen, date);
    seen.push(historyEntry(date, built.topics));
    built.topics.forEach((t) => held.add(t.topic_id));
  }
  const free = all.filter((t) => !held.has(t.id));
  // A small topic list falls back to leaving out only today's.
  return free.length >= ROUNDS ? free : all.filter((t) => !banned.has(t.id));
}

// The room's three rounds, the same for the same topics and seed.
function roomDay(ids, seed, topics, date) {
  const random = seeded(seed);
  const chosen = ids.map((id, round) => {
    const topic = topics.find((t) => t.id === id);
    const blocks = topic && pickBlocks(topic.items, random, 600, gapsFor(topic, round));
    return blocks && { topic, items: blocks.items };
  });
  return chosen.length === ROUNDS && chosen.every(Boolean) ? buildRoundsDay(chosen, date) : null;
}

// body is null for a new room; otherwise { room: { topic, seed, rounds }, step?, index? }. topic is the three topic
// ids joined by commas.
function handle({ today, body, topics, random = Math.random }) {
  if (!body) {
    const chosen = chooseDay(topics, today.date, null, [], random);
    if (!chosen) return { status: 404, body: { ok: false, error: 'no room topic yet' } };
    return { status: 200, body: { ok: true, topic: chosen.map((c) => c.topic.id).join(','), seed: Math.floor(random() * 2147483647) } };
  }
  const input = body.room || {};
  const ids = String(input.topic || '').split(',');
  const day = ids.length === ROUNDS && new Set(ids).size === ROUNDS && ids.every((id) => ID.test(id))
    && Number.isInteger(input.seed) && input.seed >= 0 && roomDay(ids, input.seed, topics, today.date);
  if (!day) return { status: 400, body: { ok: false, error: 'bad room game' } };
  let run = { rounds: day.topics.map((_, i) => heldRound(input.rounds && input.rounds[i], i)) };
  let correct = null;
  let slip = null;
  let round;
  if (body.step !== undefined) {
    round = Number(body.round);
    const out = judge(day, run, round, Number(body.step), Number(body.index));
    if (out.status === 400) return { status: 400, body: { ok: false, error: 'bad placement' } };
    if (out.status !== 200) return { status: out.status, body: { ok: false, error: 'out of step' } };
    ({ run, correct } = out);
    slip = out.slip || null;
  }
  const room = { topic: input.topic, seed: input.seed, rounds: run.rounds.map(kept) };
  return { status: 200, body: { ...view(day, run, round), correct, slip, life: false, room } };
}

module.exports = { pool, handle, datesFrom, roomDay, seeded };
