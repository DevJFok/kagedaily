const test = require('node:test');
const assert = require('node:assert');
const room = require('../lib/orderupRoom');
const { stackOf, buildDay, readyTopics } = require('../lib/orderupService');
const seed = require('../data/orderup-topics.json').topics.map((t, i) => ({ ...t, seq: i + 1 }));

const today = { date: '2026-12-27', topics: [{ topic_id: seed[0].id }] };

test('room topics leave out this week\'s puzzles', async () => {
  const free = await room.pool(seed, today, async (date) => (date === '2026-12-28' ? [seed[1].id, seed[2].id] : undefined));
  const ids = free.map((t) => t.id);
  assert.ok(ids.length > 0);
  for (const i of [0, 1, 2]) assert.ok(!ids.includes(seed[i].id));
});

test('everyone in a room gets the same blocks, scored like the daily game', () => {
  const topics = readyTopics(seed).slice(0, 3);
  const pick = room.handle({ today, body: null, topics, random: () => 0.5 }).body;
  const ask = (state, extra) => room.handle({ today, topics, body: { room: state, ...extra } }).body;
  const start = { topic: pick.topic, seed: pick.seed, placed: 0, lives: 5, correct: 0, streak: 0, points: 0 };
  const first = ask(start);
  assert.deepStrictEqual(ask(start).next, first.next);
  const day = buildDay([topics.find((t) => t.id === pick.topic)], today.date, room.seeded(pick.seed));
  let state = start;
  let out;
  for (let step = 1; step <= 3; step++) {
    const block = day.topics[0].items[step];
    const index = stackOf(day.topics[0], step - 1).filter((i) => i.value > block.value).length;
    out = ask(state, { step, index });
    assert.strictEqual(out.correct, true);
    state = out.room;
  }
  assert.strictEqual(out.score, 6);
  const block = day.topics[0].items[4];
  const right = stackOf(day.topics[0], 3).filter((i) => i.value > block.value).length;
  const miss = ask(state, { step: 4, index: right === 0 ? 1 : 0 });
  assert.strictEqual(miss.room.lives, 4);
  assert.strictEqual(miss.over, false);
  assert.strictEqual(miss.score, 6);
});

test('a topic outside the room list is refused', () => {
  const out = room.handle({ today, topics: readyTopics(seed).slice(0, 2), body: { room: { topic: seed[5].id, seed: 1, placed: 0 } } });
  assert.strictEqual(out.status, 400);
});
