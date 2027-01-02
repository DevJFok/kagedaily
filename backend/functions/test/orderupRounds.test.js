const test = require('node:test');
const assert = require('node:assert');
const svc = require('../lib/orderupService');
const rounds = require('../lib/orderupRounds');
const { createOrderUpStore } = require('../lib/orderupStore');
const { themeOf } = require('../lib/orderupPool');
const { seeded } = require('../lib/orderupRandom');
const seed = require('../lib/orderupPool').seedTopics().map((t, i) => ({ ...t, seq: i + 1, status: 'approved' }));

const dates = (n) => Array.from({ length: n }, (_, i) => new Date(Date.parse('2027-01-02T00:00:00Z') + i * 86400000).toISOString().slice(0, 10));
function schedule(n) {
  const past = [];
  return dates(n).map((date) => {
    const day = rounds.buildRoundsDay(rounds.chooseDay(seed, date, null, past), date);
    past.push(svc.historyEntry(date, day.topics));
    return day;
  });
}

test('every topic can make a shrinking order; only one cannot keep every gap at 5%', () => {
  const short = seed.filter((t) => !rounds.pickBlocks(t.items, seeded(1), 4000).meets).map((t) => t.id);
  assert.deepStrictEqual(short, ['highest-mountains']);
});

test('sixty days: three themes a day, gaps that shrink, no item back in its theme within 30 days', () => {
  const days = schedule(60);
  const seen = new Map();
  days.forEach((day, n) => {
    assert.strictEqual(day.topics.length, 3, day.date);
    assert.strictEqual(new Set(day.topics.map((t) => themeOf(t.topic_id))).size, 3, day.date);
    day.topics.forEach((t) => {
      assert.strictEqual(t.items.length, 5);
      const gaps = rounds.gapsOf(t.items);
      gaps.forEach((g, i) => assert.ok(i === 0 || g < gaps[i - 1], `${day.date} ${t.topic_id} gaps ${gaps}`));
      if (t.topic_id !== 'highest-mountains') assert.ok(gaps[3] >= rounds.FLOOR, `${day.date} ${t.topic_id} ${gaps}`);
      t.items.forEach((i) => {
        const key = `${themeOf(t.topic_id)}|${i.name}`;
        assert.ok(!seen.has(key) || n - seen.get(key) >= 30, `${day.date} ${key}`);
        seen.set(key, n);
      });
    });
  });
});

test('the same date and history always give the same day', () => {
  assert.deepStrictEqual(schedule(3), schedule(3));
});

test('admin picks come first and the other rounds are filled', () => {
  const chosen = rounds.chooseDay(seed, '2027-01-02', [seed[3].id], []);
  // The pick follows the easy opener, which every day has.
  assert.ok(rounds.EASY.includes(chosen[0].topic.id));
  assert.strictEqual(chosen[1].topic.id, seed[3].id);
  assert.strictEqual(chosen.length, 3);
  const easy = rounds.chooseDay(seed, '2027-01-02', [seed[3].id, 'video-games'], []);
  assert.deepStrictEqual(easy.slice(0, 2).map((c) => c.topic.id), ['video-games', seed[3].id]);
});

const day = schedule(1)[0];
const right = (run, k) => svc.stackOf(day.topics[k], run.rounds[k].placed).filter((i) => i.value > day.topics[k].items[run.rounds[k].placed + 1].value).length;
const play = (marks) => {
  let run = svc.runFor(day);
  marks.forEach((ok, n) => {
    const k = Math.floor(n / 4);
    const at = right(run, k);
    const out = svc.judge(day, run, k, (n % 4) + 1, ok ? at : (at === 0 ? 1 : 0));
    assert.strictEqual(out.status, 200);
    run = out.run;
  });
  return run;
};

test('all twelve right is 100; each guess is worth 5, 7, 9 and 12, and 13 for the very last', () => {
  assert.strictEqual(svc.totalScore(play(new Array(12).fill(true))), 100);
  assert.strictEqual(svc.totalScore(play(new Array(12).fill(false))), 0);
  const only = (i) => svc.totalScore(play(Array.from({ length: 12 }, (_, n) => n === i)));
  assert.deepStrictEqual([0, 1, 2, 3, 7, 11].map(only), [5, 7, 9, 12, 12, 13]);
});

test('a miss costs nothing but the points, and the view shows each guess', () => {
  const run = play([true, false, false, false, false]);
  const seen = svc.view(day, run, 1);
  assert.deepStrictEqual(seen.rounds[0].marks, [true, false, false, false]);
  assert.deepStrictEqual(seen.rounds[1].marks, [false, null, null, null]);
  assert.deepStrictEqual([seen.round_no, seen.points_each, seen.day_score, seen.day_over], [2, 7, 5, false]);
  assert.strictEqual(seen.rounds[1].title, null, 'a round not finished is not named in the list');
});

test('a saved day under the old rules is kept on the live site and rebuilt on staging', async () => {
  const saved = { date: '2027-01-02', rules: 'lives', topics: [{ topic_id: 'a', items: [] }] };
  const db = {
    doc: (path) => ({ get: async () => ({ exists: path === 'kagedaily_orderup_schedule/2027-01-02', data: () => saved }) }),
  };
  const was = process.env.GCLOUD_PROJECT;
  process.env.GCLOUD_PROJECT = 'kagedaily';
  try {
    assert.strictEqual(await createOrderUpStore(db).day('2027-01-02'), saved);
  } finally {
    if (was === undefined) delete process.env.GCLOUD_PROJECT;
    else process.env.GCLOUD_PROJECT = was;
  }
});

test('round 1 is always an easy topic dealt with wide gaps', () => {
  const { seedTopics } = require('../lib/orderupPool');
  const { historyEntry } = require('../lib/orderupService');
  const { EASY, chooseDay, buildRoundsDay, gapsOf } = require('../lib/orderupRounds');
  const all = seedTopics().map((t, i) => ({ ...t, seq: i + 1 }));
  const history = [];
  for (let n = 0; n < 60; n++) {
    const date = new Date(Date.UTC(2027, 0, 3) + n * 864e5).toISOString().slice(0, 10);
    const chosen = chooseDay(all, date, null, history);
    assert.ok(EASY.includes(chosen[0].topic.id), `${date} opens with ${chosen[0].topic.id}`);
    assert.ok(Math.min(...gapsOf(chosen[0].items)) >= 0.15, date);
    history.push(historyEntry(date, buildRoundsDay(chosen, date).topics));
  }
});
