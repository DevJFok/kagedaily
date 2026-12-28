// OrderUp: two rankings a day, played one after another. In each, the player gets one block for free, then places 20 more, highest value at the top.
// The server holds the day's order and the values, and judges each placement. A value reaches the browser only
// after its block has been placed (or that topic has ended). A mistake ends only that topic. 
// The day opens with an easy ranking, then a medium or hard one, and each topic opens with blocks that are far apart.
// No Firebase imports here, so the rules can be tested with an in-memory store.
const FACTS = require('./orderupFacts');
const media = require('./media');
const { projectId, STAGING_PROJECT, PROD_PROJECT } = require('./instanceLimits');

const { iconFor } = require('./orderupIcons');

const PLACEMENTS = 20;
const BLOCKS = PLACEMENTS + 1;
const PER_DAY = 2;

function orderUpEnabled(env = process.env) {
  return [STAGING_PROJECT, PROD_PROJECT].includes(projectId(env));
}

// Our copy of the topic's photo, with its credit (see scripts/fetch-photos.py).
function factPhoto(topicId, records = media.records) {
  const m = records[`topic:${topicId}`];
  if (!media.complete(m)) return null;
  return { src: m.path, credit: `${m.author} \u00b7 ${m.licence} \u00b7 resized`, page: m.source_url };
}

// 2 points for each of the first ten correct placements, 3 for each of the next ten: 50 a topic, 100 a day.
function scoreFor(placed) {
  return Math.min(placed, 10) * 2 + Math.max(0, placed - 10) * 3;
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

// How well people know each ranking: 1 easy, 2 medium, 3 hard. A topic not listed here counts as medium.
const LEVELS = {
  'country-population': 1, 'country-area': 1, 'us-state-population': 1, 'us-state-area': 1,
  'tallest-buildings': 3, 'highest-mountains': 3, 'busiest-airports': 3, 'spotify-streams': 3, 'youtube-views': 3,
  'nfl-passing': 3, 'nfl-rushing': 3, 'nba-rebounds': 3, 'planet-moons': 3, 'suspension-bridges': 3,
  'coffee-production': 3, 'forest-area': 3, 'rail-tunnels': 3, 'deserts': 3, 'deepest-lakes': 3, 'lake-volume': 3, 'tallest-statues': 3, 'nba-assists': 3, 'nhl-points': 3,
};
const levelOf = (topic) => LEVELS[topic.id] || 2;
const easiestFirst = (list) => list.slice().sort((a, b) => levelOf(a) - levelOf(b));

// The admin's picks for a date win. Otherwise each day takes one easy topic, then a medium or a hard one on
// alternate days, each level taking turns in its listed order. Either way the day is played easiest first.
function topicsForDate(topics, date, picks) {
  const ready = readyTopics(topics);
  if (ready.length < PER_DAY) return null;
  // Picks saved when a day had three topics use the first two.
  const chosen = [...new Set(picks || [])].map((id) => ready.find((t) => t.id === id)).filter(Boolean).slice(0, PER_DAY);
  if (chosen.length === PER_DAY) return easiestFirst(chosen);
  const day = Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
  const byLevel = [1, 2, 3].map((level) => ready.filter((t) => levelOf(t) === level));
  if (byLevel.every((list) => list.length)) {
    const second = byLevel[1 + (day % 2)];
    return [byLevel[0][day % byLevel[0].length], second[Math.floor(day / 2) % second.length]];
  }
  const start = (day * PER_DAY) % ready.length;
  return easiestFirst(Array.from({ length: PER_DAY }, (_, i) => ready[(start + i) % ready.length]));
}

// The order blocks are dealt in. The free block comes from one end of the ranking and the first placement from
// the other; each later block is one of those furthest (by rank) from everything dealt, so gaps narrow as you go.
function rampOrder(items, random = Math.random) {
  const ranked = items.slice().sort((a, b) => b.value - a.value);
  const last = ranked.length - 1;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const top = random() < 0.5;
  const dealt = [pick(top ? [0, 1] : [last - 1, last])];
  dealt.push(pick(top ? [last - 1, last] : [0, 1]));
  while (dealt.length < ranked.length) {
    const rest = ranked.map((_, i) => i).filter((i) => !dealt.includes(i));
    const gap = rest.map((i) => Math.min(...dealt.map((d) => Math.abs(d - i))));
    const most = Math.max(...gap);
    // One rank of slack keeps the order from being predictable.
    dealt.push(pick(rest.filter((i, n) => gap[n] >= Math.max(1, most - 1))));
  }
  return dealt.map((i) => ranked[i]);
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
      items: rampOrder(topic.items, random).map((i) => ({ name: i.name, value: i.value, display: i.display, ...(i.icon ? { icon: i.icon } : {}) })),
    })),
  };
}

const freshRound = () => ({ placed: 0, over: false, won: false, forgiven: false });
// A forgiven first block counts as placed but earns nothing.
const roundScore = (r) => scoreFor(r.placed) - (r.forgiven && r.placed > 0 ? scoreFor(1) : 0) - (r.lost || 0); // lost: practice misses
// A day already opened keeps the number of topics it was built with.
function freshRun(count = PER_DAY) {
  return { rounds: Array.from({ length: count }, freshRound), recorded: false };
}

// The topic being played: the first unfinished one, or the last once the day is done.
function currentRound(run) {
  const i = run.rounds.findIndex((r) => !r.over);
  return i < 0 ? run.rounds.length - 1 : i;
}
const dayOver = (run) => run.rounds.every((r) => r.over);
const totalScore = (run) => run.rounds.reduce((sum, r) => sum + roundScore(r), 0);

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
  const stack = stackOf(topic, r.placed);
  const icon = (i) => iconFor(topic.topic_id, i);
  return {
    ok: true,
    date: day.date,
    round,
    topics: day.topics.length,
    rounds: run.rounds.map((x, i) => ({
      title: x.over ? day.topics[i].title : null, placed: x.placed, over: x.over, won: x.won, score: roundScore(x),
      forgiven: !!x.forgiven,
      // Where the numbers came from, once that topic is finished.
      source_url: x.over ? day.topics[i].source_url : null, as_of: x.over ? day.topics[i].as_of : null,
    })),
    day_over: dayOver(run),
    day_score: totalScore(run),
    title: topic.title,
    value_label: topic.value_label,
    fact: r.over ? FACTS[topic.topic_id] || null : null,
    fact_photo: r.over ? factPhoto(topic.topic_id) : null,
    as_of: topic.as_of,
    source_url: topic.source_url,
    total: PLACEMENTS,
    placed: r.placed,
    over: r.over,
    won: r.won,
    score: roundScore(r),
    stack: stack.map((i) => ({ name: i.name, display: reveal ? i.display : null, given: i === topic.items[0], icon: icon(i) })),
    next: next ? { name: next.name, icon: icon(next) } : null,
    missed: missed ? { name: missed.name, display: missed.display, icon: icon(missed), correct_index: stack.filter((i) => i.value > missed.value).length } : null,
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
  // A miss on a topic's first placement is forgiven: the block goes where it belongs and play continues.
  const forgiven = !correct && step === 1 && !r.forgiven;
  const stays = correct || forgiven;
  const placed = stays ? r.placed + 1 : r.placed;
  const done = placed === PLACEMENTS;
  const rounds = run.rounds.slice();
  rounds[round] = { placed, over: !stays || done, won: stays && done, forgiven: !!r.forgiven || forgiven };
  const slip = forgiven ? { name: block.name, display: block.display, icon: iconFor(topic.topic_id, block), correct_index: right } : null;
  return { status: 200, run: { ...run, rounds }, correct, slip };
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
      ...(text(i && i.icon, 8) ? { icon: text(i && i.icon, 8) } : {}),
    })),
  };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(topic.id)) return { ok: false, error: 'give the topic a title' };
  if (!topic.title || !topic.value_label) return { ok: false, error: 'title and value label are required' };
  if (topic.source_url && !/^https?:\/\//.test(topic.source_url)) return { ok: false, error: 'source must be a web address' };
  if (!validTopic(topic)) return { ok: false, error: `needs exactly ${BLOCKS} items, each with a different name and a different number` };
  return { ok: true, topic };
}

module.exports = {
  PLACEMENTS, BLOCKS, PER_DAY, orderUpEnabled, scoreFor, shuffle, validTopic, readyTopics, topicsForDate, levelOf, rampOrder, buildDay, freshRun,
  currentRound, dayOver, roundScore, totalScore, stackOf, view, judge, checkTopic,
};
