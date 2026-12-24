// OrderUp: one ranking a day. The player gets one block for free, then places 20 more, highest value at the top.
// The server holds the day's order and the values, and judges each placement. A value reaches the browser only
// after its block has been placed (or the run has ended). Staging only for now.
// No Firebase imports here, so the rules can be tested with an in-memory store.
const { projectId, STAGING_PROJECT } = require('./instanceLimits');

const PLACEMENTS = 20;
const BLOCKS = PLACEMENTS + 1;

function orderUpEnabled(env = process.env) {
  return projectId(env) === STAGING_PROJECT;
}

// 1 point for the first correct placement, 2 for the second, up to 20: 210 in all.
function scoreFor(placed) {
  return (placed * (placed + 1)) / 2;
}

function shuffle(list, random = Math.random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function validTopic(t) {
  return !!(t && t.title && Array.isArray(t.items) && t.items.length === BLOCKS
    && t.items.every((i) => i.name && Number.isFinite(i.value) && i.display)
    && new Set(t.items.map((i) => i.value)).size === BLOCKS
    && new Set(t.items.map((i) => i.name)).size === BLOCKS);
}

// Topics take turns by calendar day, in their listed order.
function topicForDate(topics, date) {
  const ready = topics.filter((t) => t.status === 'approved' && validTopic(t))
    .sort((a, b) => (a.seq - b.seq) || (a.id < b.id ? -1 : 1));
  if (!ready.length) return null;
  const day = Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
  return ready[day % ready.length];
}

// A copy of the whole day, so later edits to a topic never change a day people have played.
function buildDay(topic, date, random) {
  return {
    date,
    topic_id: topic.id,
    title: topic.title,
    value_label: topic.value_label,
    as_of: topic.as_of,
    source_url: topic.source_url,
    items: shuffle(topic.items, random).map((i) => ({ name: i.name, value: i.value, display: i.display })),
  };
}

function freshRun() {
  return { placed: 0, over: false, won: false, recorded: false };
}

// The placed blocks, highest first.
function stackOf(day, placed) {
  return day.items.slice(0, placed + 1).sort((a, b) => b.value - a.value);
}

// What the browser may see.
function view(day, run) {
  const reveal = run.placed > 0 || run.over;
  const next = !run.over ? day.items[run.placed + 1] : null;
  const missed = run.over && !run.won ? day.items[run.placed + 1] : null;
  return {
    ok: true,
    date: day.date,
    title: day.title,
    value_label: day.value_label,
    as_of: day.as_of,
    source_url: day.source_url,
    total: PLACEMENTS,
    placed: run.placed,
    over: run.over,
    won: run.won,
    score: scoreFor(run.placed),
    stack: stackOf(day, run.placed).map((i) => ({ name: i.name, display: reveal ? i.display : null, given: i === day.items[0] })),
    next: next ? { name: next.name } : null,
    missed: missed ? { name: missed.name, display: missed.display } : null,
  };
}

// index is where the player put the new block, counted from the top of the stack.
function judge(day, run, step, index) {
  if (run.over) return { status: 200, run, correct: null };
  if (step !== run.placed + 1) return { status: 409, run, correct: null };
  if (!Number.isInteger(index) || index < 0 || index > run.placed + 1) return { status: 400, run, correct: null };
  const block = day.items[step];
  const right = stackOf(day, run.placed).filter((i) => i.value > block.value).length;
  if (index !== right) return { status: 200, run: { ...run, over: true }, correct: false };
  const placed = run.placed + 1;
  const done = placed === PLACEMENTS;
  return { status: 200, run: { ...run, placed, over: done, won: done }, correct: true };
}

module.exports = {
  PLACEMENTS, BLOCKS, orderUpEnabled, scoreFor, shuffle, validTopic, topicForDate, buildDay, freshRun, stackOf, view, judge,
};
