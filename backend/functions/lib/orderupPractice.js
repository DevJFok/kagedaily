// OrderUp practice: a past day's topic, played by the daily rules, nothing saved. The browser holds the run and
// sends it back each turn, so practice costs no writes.
const { PLACEMENTS, PER_DAY, LIVES, shuffle, view, judge } = require('./orderupService');
const { addHints } = require('./orderupHints');
const { seeded, seedOf } = require('./orderupRandom');

const REF = /^(\d{4}-\d{2}-\d{2}):([a-z0-9-]{1,60})$/;
const whole = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : 0);

// days: past schedule documents. Never a topic that is in today's puzzle.
function pick(days, today, random = Math.random) {
  const out = new Map();
  const banned = new Set((today.topics || []).map((t) => t.topic_id));
  days.filter((d) => d && d.date < today.date && Array.isArray(d.topics)).forEach((d) => d.topics.forEach((t) => {
    if (!banned.has(t.topic_id) && !out.has(t.topic_id)) out.set(t.topic_id, `${d.date}:${t.topic_id}`);
  }));
  return shuffle([...out.values()], random).slice(0, PER_DAY);
}

// A run as the browser sent it back, held inside what the rules allow. Also used by private rooms.
function heldRound(input) {
  const r = input || {};
  const placed = whole(r.placed, PLACEMENTS);
  const lives = Number.isInteger(r.lives) && r.lives >= 0 && r.lives <= LIVES ? r.lives : LIVES;
  const correct = whole(r.correct, placed);
  return { placed, lives, correct, streak: whole(r.streak, 2), points: whole(r.points, 100),
    ...(whole(r.misses, 2 ** 22) ? { misses: whole(r.misses, 2 ** 22) } : {}),
    over: lives === 0 || placed === PLACEMENTS, won: placed === PLACEMENTS && lives > 0 };
}

// Rebuilds the game from what the browser sent. Anything malformed gives null.
async function load(input, today, readDay) {
  const refs = input && Array.isArray(input.refs) ? input.refs : [];
  if (!refs.length || refs.length > PER_DAY) return null;
  const banned = new Set(today.topics.map((t) => t.topic_id));
  const topics = [];
  for (const ref of refs) {
    const m = REF.exec(typeof ref === 'string' ? ref : '');
    if (!m || m[1] >= today.date || banned.has(m[2])) return null;
    const day = await readDay(m[1]);
    const topic = day && Array.isArray(day.topics) && day.topics.find((t) => t.topic_id === m[2]);
    if (!topic) return null;
    // Days played before hints get them here, the same on every turn.
    topics.push(topic.items.some((i) => i.hint) ? topic : { ...topic, items: addHints(topic.items, seeded(seedOf(ref))) });
  }
  const rounds = topics.map((_, i) => heldRound(input.rounds && input.rounds[i]));
  return { refs, day: { date: today.date, rules: 'lives', topics }, run: { rounds, recorded: true } };
}

// One request. body is null for a new practice game; with no step it only redraws the current one.
async function handle({ today, body, readDay, pastDays, random }) {
  const input = body ? body.practice : { refs: pick(await pastDays(today.date), today, random) };
  if (!body && !input.refs.length) return { status: 404, body: { ok: false, error: 'no past rankings yet' } };
  const game = await load(input, today, readDay);
  if (!game) return { status: 400, body: { ok: false, error: 'bad practice game' } };
  let { run } = game;
  let status = 200;
  let correct = null;
  let slip = null;
  let life = false;
  let round;
  if (body && body.step !== undefined) {
    round = Number(body.round);
    ({ run, status, correct, slip = null, life = false } = judge(game.day, run, round, Number(body.step), Number(body.index)));
    if (status === 400) return { status, body: { ok: false, error: 'bad placement' } };
  }
  const practice = { refs: game.refs, rounds: run.rounds.map(({ placed, lives, correct: right, streak, points, misses }) => ({ placed, lives, correct: right, streak, points, ...(misses ? { misses } : {}) })) };
  return { status, body: { ...view(game.day, run, status === 200 ? round : undefined), correct, slip, life, practice } };
}

module.exports = { pick, load, handle, heldRound };
