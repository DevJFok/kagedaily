const test = require('node:test');
const assert = require('node:assert');
const room = require('../lib/orderupRoom');
const { stackOf, readyTopics } = require('../lib/orderupService');
const seed = require('../lib/orderupPool').seedTopics().map((t, i) => ({ ...t, seq: i + 1, status: 'approved' }));

const today = { date: '2027-01-01', topics: [{ topic_id: seed[0].id, items: seed[0].items.slice(0, 5) }] };

test('room topics leave out this week\'s puzzles', async () => {
  const free = await room.pool(seed, today, async (date) => (date === '2027-01-02' ? [seed[1].id] : null));
  const ids = free.map((t) => t.id);
  assert.ok(ids.length > 3);
  assert.ok(!ids.includes(seed[0].id) && !ids.includes(seed[1].id));
  assert.ok(ids.length <= seed.length - 22, 'today and seven days of three topics are held back');
});

test('everyone in a room gets the same three rounds, scored like the daily game', () => {
  const topics = readyTopics(seed).slice(0, 12);
  const made = room.handle({ today, body: null, topics, random: Math.random }).body;
  const ids = made.topic.split(',');
  assert.strictEqual(new Set(ids).size, 3);
  assert.ok(made.topic.length <= 200, 'fits the database rule');
  const day = room.roomDay(ids, made.seed, topics, today.date);
  assert.deepStrictEqual(room.roomDay(ids, made.seed, topics, today.date), day);
  const ask = (state, extra) => room.handle({ today, topics, body: { room: state, ...extra } }).body;
  let state = { topic: made.topic, seed: made.seed, rounds: [] };
  let out = ask(state);
  assert.strictEqual(out.total, 4);
  assert.ok(out.stack[0].display === null, 'the free block has no value before the first placement');
  for (let round = 0; round < 3; round++) {
    for (let step = 1; step <= 4; step++) {
      const block = day.topics[round].items[step];
      const right = stackOf(day.topics[round], step - 1).filter((i) => i.value > block.value).length;
      // Miss the last guess of the second round.
      const miss = round === 1 && step === 4;
      out = ask(state, { round, step, index: miss ? (right === 0 ? 1 : 0) : right });
      assert.strictEqual(out.correct, !miss);
      state = out.room;
    }
  }
  assert.strictEqual(out.day_over, true);
  assert.strictEqual(out.day_score, 100 - 12);
});

test('a run the browser made up is worked out again', () => {
  const topics = readyTopics(seed).slice(0, 12);
  const made = room.handle({ today, body: null, topics }).body;
  const out = room.handle({ today, topics, body: { room: { topic: made.topic, seed: made.seed, rounds: [{ placed: 2, points: 999, correct: 9 }] } } }).body;
  assert.strictEqual(out.day_score, 12);
});

test('a topic outside the room list is refused', () => {
  const topics = readyTopics(seed).slice(0, 3);
  const body = { room: { topic: [topics[0].id, topics[1].id, seed[10].id].join(','), seed: 1, rounds: [] } };
  assert.strictEqual(room.handle({ today, topics, body }).status, 400);
});
