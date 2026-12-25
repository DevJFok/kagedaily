// OrderUp: three rankings a day, played one after another. In each, the player gets one block for free, then places 20 more, highest value at the top.
// The server holds the day's order and the values, and judges each placement. A value reaches the browser only
// after its block has been placed (or that topic has ended). A mistake ends only that topic. Staging only for now.
// No Firebase imports here, so the rules can be tested with an in-memory store.
const { projectId, STAGING_PROJECT, PROD_PROJECT } = require('./instanceLimits');

const PLACEMENTS = 20;
const BLOCKS = PLACEMENTS + 1;
const PER_DAY = 3;

function orderUpEnabled(env = process.env) {
  return [STAGING_PROJECT, PROD_PROJECT].includes(projectId(env));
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

const readyTopics = (topics) => topics.filter((t) => t.status === 'approved' && validTopic(t))
  .sort((a, b) => (a.seq - b.seq) || (a.id < b.id ? -1 : 1));

// The admin's three picks for a date win. Otherwise topics take turns, three per day, in their listed order.
function topicsForDate(topics, date, picks) {
  const ready = readyTopics(topics);
  if (ready.length < PER_DAY) return null;
  const chosen = (picks || []).map((id) => ready.find((t) => t.id === id)).filter(Boolean);
  if (chosen.length === PER_DAY && new Set(picks).size === PER_DAY) return chosen;
  const start = (Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000) * PER_DAY) % ready.length;
  return Array.from({ length: PER_DAY }, (_, i) => ready[(start + i) % ready.length]);
}

// A copy of the whole day, so later edits to a topic never change a day people have played.
function buildDay(topics, date, random) {
  return {
    date,
    topics: topics.map((topic) => ({
      topic_id: topic.id,
      title: topic.title,
      value_label: topic.value_label,
      as_of: topic.as_of,
      source_url: topic.source_url,
      items: shuffle(topic.items, random).map((i) => ({ name: i.name, value: i.value, display: i.display })),
    })),
  };
}

const freshRound = () => ({ placed: 0, over: false, won: false });
function freshRun() {
  return { rounds: Array.from({ length: PER_DAY }, freshRound), recorded: false };
}

// The topic being played: the first unfinished one, or the last once the day is done.
function currentRound(run) {
  const i = run.rounds.findIndex((r) => !r.over);
  return i < 0 ? run.rounds.length - 1 : i;
}
const dayOver = (run) => run.rounds.every((r) => r.over);
const totalScore = (run) => run.rounds.reduce((sum, r) => sum + scoreFor(r.placed), 0);

// The placed blocks, highest first.
function stackOf(day, placed) {
  return day.items.slice(0, placed + 1).sort((a, b) => b.value - a.value);
}

// What the browser may see: one topic in full, and only the progress of the others.
function view(day, run, round = currentRound(run)) {
  const topic = day.topics[round];
  const r = run.rounds[round];
  const reveal = r.placed > 0 || r.over;
  const next = !r.over ? topic.items[r.placed + 1] : null;
  const missed = r.over && !r.won ? topic.items[r.placed + 1] : null;
  return {
    ok: true,
    date: day.date,
    round,
    topics: day.topics.length,
    rounds: run.rounds.map((x, i) => ({
      title: x.over ? day.topics[i].title : null, placed: x.placed, over: x.over, won: x.won, score: scoreFor(x.placed),
    })),
    day_over: dayOver(run),
    day_score: totalScore(run),
    title: topic.title,
    value_label: topic.value_label,
    as_of: topic.as_of,
    source_url: topic.source_url,
    total: PLACEMENTS,
    placed: r.placed,
    over: r.over,
    won: r.won,
    score: scoreFor(r.placed),
    stack: stackOf(topic, r.placed).map((i) => ({ name: i.name, display: reveal ? i.display : null, given: i === topic.items[0] })),
    next: next ? { name: next.name } : null,
    missed: missed ? { name: missed.name, display: missed.display } : null,
  };
}

// index is where the player put the new block, counted from the top of the stack.
function judge(day, run, round, step, index) {
  if (dayOver(run)) return { status: 200, run, correct: null };
  if (round !== currentRound(run) || step !== run.rounds[round].placed + 1) return { status: 409, run, correct: null };
  const r = run.rounds[round];
  if (!Number.isInteger(index) || index < 0 || index > r.placed + 1) return { status: 400, run, correct: null };
  const topic = day.topics[round];
  const block = topic.items[step];
  const right = stackOf(topic, r.placed).filter((i) => i.value > block.value).length;
  const correct = index === right;
  const placed = correct ? r.placed + 1 : r.placed;
  const done = placed === PLACEMENTS;
  const rounds = run.rounds.slice();
  rounds[round] = { placed, over: !correct || done, won: correct && done };
  return { status: 200, run: { ...run, rounds }, correct };
}

const slug = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

// A topic typed into the admin page.
function checkTopic(input) {
  const t = input || {};
  const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
  const topic = {
    id: text(t.id, 60) || slug(t.title),
    title: text(t.title, 80),
    value_label: text(t.value_label, 40),
    as_of: text(t.as_of, 40),
    source_url: text(t.source_url, 300),
    status: t.status === 'approved' ? 'approved' : 'draft',
    items: (Array.isArray(t.items) ? t.items : []).map((i) => ({
      name: text(i && i.name, 60), value: i && i.value !== '' && i.value != null ? Number(i.value) : NaN, display: text(i && i.display, 30),
    })),
  };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(topic.id)) return { ok: false, error: 'give the topic a title' };
  if (!topic.title || !topic.value_label) return { ok: false, error: 'title and value label are required' };
  if (topic.source_url && !/^https?:\/\//.test(topic.source_url)) return { ok: false, error: 'source must be a web address' };
  if (!validTopic(topic)) return { ok: false, error: `needs exactly ${BLOCKS} items, each with a different name and a different number` };
  return { ok: true, topic };
}

module.exports = {
  PLACEMENTS, BLOCKS, PER_DAY, orderUpEnabled, scoreFor, shuffle, validTopic, readyTopics, topicsForDate, buildDay, freshRun,
  currentRound, dayOver, totalScore, stackOf, view, judge, checkTopic,
};
