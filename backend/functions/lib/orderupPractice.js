// OrderUp practice: past days' topics, nothing saved. The browser holds the run and sends it back each turn,
// so practice costs no writes. A miss keeps the block (the player chooses to carry on) but earns nothing for it.
const { PLACEMENTS, PER_DAY, scoreFor, shuffle, stackOf, view, currentRound, dayOver } = require('./orderupService');
const { iconFor } = require('./orderupIcons');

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

// Rebuilds the two topics from what the browser sent. Anything malformed gives null.
async function load(input, today, readDay) {
  const refs = input && Array.isArray(input.refs) ? input.refs : [];
  if (!refs.length || refs.length > PER_DAY || new Set(refs).size !== refs.length) return null;
  const banned = new Set(today.topics.map((t) => t.topic_id));
  const topics = [];
  for (const ref of refs) {
    const m = REF.exec(typeof ref === 'string' ? ref : '');
    if (!m || m[1] >= today.date || banned.has(m[2])) return null;
    const day = await readDay(m[1]);
    const topic = day && Array.isArray(day.topics) && day.topics.find((t) => t.topic_id === m[2]);
    if (!topic) return null;
    topics.push(topic);
  }
  const rounds = topics.map((_, i) => {
    const r = (input.rounds && input.rounds[i]) || {};
    const placed = whole(r.placed, PLACEMENTS);
    return { placed, lost: whole(r.lost, scoreFor(placed)), over: placed === PLACEMENTS, won: placed === PLACEMENTS, forgiven: false };
  });
  return { refs, day: { date: today.date, topics }, run: { rounds, recorded: true } };
}

function judge(day, run, round, step, index) {
  if (dayOver(run)) return { status: 200, run, correct: null, slip: null };
  if (round !== currentRound(run) || step !== run.rounds[round].placed + 1) return { status: 409, run, correct: null, slip: null };
  const r = run.rounds[round];
  if (!Number.isInteger(index) || index < 0 || index > r.placed + 1) return { status: 400, run, correct: null, slip: null };
  const topic = day.topics[round];
  const block = topic.items[step];
  const right = stackOf(topic, r.placed).filter((i) => i.value > block.value).length;
  const correct = index === right;
  const placed = r.placed + 1;
  const done = placed === PLACEMENTS;
  const rounds = run.rounds.slice();
  rounds[round] = { placed, lost: (r.lost || 0) + (correct ? 0 : placed), over: done, won: done, forgiven: false };
  const slip = correct ? null : { name: block.name, display: block.display, icon: iconFor(topic.topic_id, block), correct_index: right };
  return { status: 200, run: { ...run, rounds }, correct, slip };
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
  let round;
  if (body && body.step !== undefined) {
    round = Number(body.round);
    ({ run, status, correct, slip } = judge(game.day, run, round, Number(body.step), Number(body.index)));
    if (status === 400) return { status, body: { ok: false, error: 'bad placement' } };
  }
  const practice = { refs: game.refs, rounds: run.rounds.map((r) => ({ placed: r.placed, lost: r.lost || 0 })) };
  return { status, body: { ...view(game.day, run, status === 200 ? round : undefined), correct, slip, practice } };
}

module.exports = { pick, load, judge, handle };
