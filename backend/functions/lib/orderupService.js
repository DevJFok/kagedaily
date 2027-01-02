// OrderUp: days built from now have three rounds (rules: 'rounds', see orderupRounds.js): three topics, each with one
// free block and four guesses, no lives. The rest of this note is the format before that, which saved days keep:
// one ranking, one free block, then 20 more, highest value at the top, with 5 lives. A miss costs a life and the block moves to its place; 3 right in a row earns one back.
// The server holds the day's order and the values, and judges each placement. A value reaches the browser only
// after its block has been placed (or the game has ended).
// Days opened before the lives rules (no rules: 'lives') keep their two rankings and the old rules.
// No Firebase imports here, so the rules can be tested with an in-memory store.
const FACTS = require('./orderupFacts');
const media = require('./media');
const { slug: itemSlug, topicKeys, themeOf } = require('./orderupPool');
const { projectId, STAGING_PROJECT, PROD_PROJECT } = require('./instanceLimits');

const { iconFor } = require('./orderupIcons');

const PLACEMENTS = 20;
const BLOCKS = PLACEMENTS + 1;
const PER_DAY = 1;
const LIVES = 5;
const STREAK_FOR_LIFE = 3;
const ROUND_SIZE = 5;
const ROUNDS = 3;
const GUESSES = 4;
// What each guess is worth, by round. 100 in all.
const ROUND_POINTS = [[5, 7, 9, 12], [5, 7, 9, 12], [5, 7, 9, 13]];
const usesRounds = (day) => day.rules === 'rounds';
// Right or wrong for each guess made, in order; null for the ones still to come.
const marksOf = (r) => Array.from({ length: GUESSES }, (_, k) => (k < r.placed ? !(((r.misses || 0) >> (k + 1)) & 1) : null));

function orderUpEnabled(env = process.env) {
  return [STAGING_PROJECT, PROD_PROJECT].includes(projectId(env));
}

// Our copy of the topic's photo, with its credit (see scripts/fetch-photos.py).
function factPhoto(topicId, records = media.records) {
  const m = records[`topic:${topicId}`];
  if (!media.complete(m)) return null;
  return { src: m.path, credit: `${m.author} \u00b7 ${m.licence} \u00b7 resized`, page: m.source_url,
    ...(m.licence_url ? { licenceUrl: m.licence_url.replace(/^http:/, 'https:') } : {}) };
}

// What placement n (1 to 20) is worth: 2, 4, 6 then 8 points by round of five. 100 in all.
const pointsFor = (n) => 2 * Math.ceil(n / ROUND_SIZE);

// The old rules, for days opened before lives: 2 points for each of the first ten correct placements, 3 for the next ten.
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

// An item shown in a theme rests from that theme for APART_DAYS. In other themes it only has to wait
// FIGURE_DAYS, and only where they would show the same figure for it.
const APART_DAYS = 30;
const FIGURE_DAYS = 3;
// How far back to look so that a topic which keeps losing its turn gets one.
const LOOK_BACK = 400;
const dayNumber = (date) => Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
const keysOf = (t) => topicKeys(t.id || t.topic_id, t.items.map((i) => i.name));

// '*:name' (a topic made in the admin page) matches that name under any kind.
function sharesItem(a, b) {
  const names = (keys) => new Set(keys.map((k) => k.slice(k.indexOf(':') + 1)));
  const all = new Set(b);
  const anyName = names(b);
  const anyKind = names(b.filter((k) => k.startsWith('*:')));
  return a.some((k) => {
    const name = k.slice(k.indexOf(':') + 1);
    return all.has(k) || anyKind.has(name) || (k.startsWith('*:') && anyName.has(name));
  });
}

const figuresOf = (t) => t.items.map((i) => `${itemSlug(i.name)}|${i.value}`);

// Whether this topic may not run `gap` days from the day in a history entry.
function clashes(topic, entry, gap) {
  if (gap < APART_DAYS && entry.themes.includes(themeOf(topic.id || topic.topic_id)) && sharesItem(keysOf(topic), entry.keys)) return true;
  return gap < FIGURE_DAYS && figuresOf(topic).some((f) => entry.figures.includes(f));
}

// How near (in days) the closest date this topic clashes with; Infinity if none.
function nearestClash(topic, date, history) {
  const gaps = history.filter((h) => h.date !== date)
    .map((h) => ({ gap: Math.abs(dayNumber(date) - dayNumber(h.date)), h }))
    .filter(({ gap, h }) => clashes(topic, h, gap)).map((x) => x.gap);
  return gaps.length ? Math.min(...gaps) : Infinity;
}

const historyEntry = (date, topics) => ({
  date, ids: topics.map((t) => t.id || t.topic_id), themes: topics.map((t) => themeOf(t.id || t.topic_id)),
  keys: topics.flatMap(keysOf), figures: topics.flatMap(figuresOf),
});

// How long (in days) each topic has waited, as far as the history we hold goes back.
function waits(date, history) {
  const before = history.map((h) => ({ ago: dayNumber(date) - dayNumber(h.date), ids: h.ids || [] })).filter((h) => h.ago > 0);
  const oldest = Math.max(0, ...before.map((h) => h.ago));
  return { oldest, waited: (t) => Math.min(oldest + 1, ...before.filter((h) => h.ids.includes(t.id)).map((h) => h.ago)) };
}

// Turns for topics that keep losing theirs. One that has waited a cycle and a half goes first once it is clean;
// one that has waited two cycles also holds back the topics that would clash with it, so that it can become clean.
function fairest(clean, ready, date, history) {
  const { oldest, waited } = waits(date, history);
  const late = Math.floor(ready.length * 1.5);
  if (oldest < late) return clean[0];
  const held = oldest < ready.length * 2 ? [] : ready.filter((t) => !clean.includes(t) && waited(t) > ready.length * 2)
    .sort((a, b) => waited(b) - waited(a)).slice(0, 1);
  const free = clean.filter((t) => !held.some((h) => clashes(t, historyEntry(date, [h]), 1)));
  const list = free.length ? free : clean;
  const longest = list.reduce((a, b) => (waited(b) > waited(a) ? b : a), list[0]);
  return waited(longest) > late ? longest : list[0];
}

// The admin's pick for a date wins. Otherwise days alternate an easy ranking with a medium or hard one, each level
// taking turns in its listed order, passing over any topic that clashes with another day (see clashes).
// history is [historyEntry] for days already played and picks already made. If every topic clashes, the one
// whose clash is furthest away runs.
function topicsForDate(topics, date, picks, history = []) {
  const ready = readyTopics(topics);
  if (ready.length < PER_DAY) return null;
  // Picks saved when a day had more topics use the first.
  const chosen = (picks || []).map((id) => ready.find((t) => t.id === id)).filter(Boolean);
  if (chosen.length) return chosen.slice(0, PER_DAY);
  const day = dayNumber(date);
  const byLevel = [1, 2, 3].map((level) => ready.filter((t) => levelOf(t) === level));
  const rotate = (list, turn) => list.map((_, i) => list[(turn + i) % list.length]);
  let order = rotate(ready, day % ready.length);
  if (byLevel.every((list) => list.length)) {
    const level = [0, 1, 0, 2][day % 4];
    const turn = level === 0 ? Math.floor(day / 2) : Math.floor(day / 4);
    const wanted = rotate(byLevel[level], turn % byLevel[level].length);
    order = wanted.concat(order.filter((t) => !wanted.includes(t)));
  }
  const gaps = order.map((t) => nearestClash(t, date, history));
  const clean = order.filter((t, i) => gaps[i] === Infinity);
  if (clean.length) return [fairest(clean, ready, date, history)];
  return [order[gaps.indexOf(Math.max(...gaps))]];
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
    rules: 'lives',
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

const usesLives = (day) => day.rules === 'lives';
// placed counts every placement made, right or wrong; correct and points count the right ones.
const freshRound = (lives = true) => {
  if (lives === 'rounds') return { placed: 0, over: false, won: false, correct: 0, points: 0 };
  return lives
    ? { placed: 0, over: false, won: false, correct: 0, points: 0, lives: LIVES, streak: 0 }
    : { placed: 0, over: false, won: false, forgiven: false };
};
// Old rules: a forgiven first block counts as placed but earns nothing.
const roundScore = (r) => (r.points !== undefined ? r.points
  : scoreFor(r.placed) - (r.forgiven && r.placed > 0 ? scoreFor(1) : 0) - (r.lost || 0));
// A day already opened keeps the number of topics and the rules it was built with.
function freshRun(count = PER_DAY, lives = true) {
  return { rounds: Array.from({ length: count }, () => freshRound(lives)), recorded: false };
}
const runFor = (day) => freshRun(day.topics.length, usesRounds(day) ? 'rounds' : usesLives(day));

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
  const lives = usesLives(day);
  const rounds = usesRounds(day);
  const next = !r.over ? topic.items[r.placed + 1] : null;
  // Under the old rules the block that ended a topic is shown; with lives every block ends up in the stack.
  const missed = !lives && !rounds && r.over && !r.won ? topic.items[r.placed + 1] : null;
  const stack = stackOf(topic, r.placed);
  const icon = (i) => iconFor(topic.topic_id, i);
  return {
    ok: true,
    date: day.date,
    round,
    topics: day.topics.length,
    rounds: run.rounds.map((x, i) => ({
      title: x.over ? day.topics[i].title : null, placed: x.placed, over: x.over, won: x.won, score: roundScore(x),
      forgiven: !!x.forgiven, correct: lives || rounds ? x.correct : x.placed,
      ...(rounds ? { marks: marksOf(x), points: ROUND_POINTS[i] } : {}),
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
    total: rounds ? GUESSES : PLACEMENTS,
    placed: r.placed,
    over: r.over,
    won: r.won,
    score: roundScore(r),
    ...(rounds ? {
      rules: 'rounds', round_no: round + 1, correct_count: r.correct,
      points_each: ROUND_POINTS[round][Math.min(GUESSES - 1, r.placed)],
    } : {}),
    ...(lives ? {
      lives: r.lives, max_lives: LIVES, streak: r.streak, correct_count: r.correct,
      round_no: Math.min(4, Math.floor(r.placed / ROUND_SIZE) + 1), points_each: pointsFor(Math.min(PLACEMENTS, r.placed + 1)),
    } : {}),
    stack: stack.map((i) => ({ name: i.name, display: reveal ? i.display : null, given: i === topic.items[0], icon: icon(i),
      // Placed wrongly: it keeps its own mark for the rest of the topic.
      ...((r.misses >> topic.items.indexOf(i)) & 1 ? { miss: true } : {}) })),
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
  const where = () => ({ name: block.name, display: block.display, icon: iconFor(topic.topic_id, block), correct_index: right });
  if (usesRounds(day)) {
    const placed = r.placed + 1;
    const hits = r.correct + (correct ? 1 : 0);
    const next = {
      placed,
      correct: hits,
      points: r.points + (correct ? ROUND_POINTS[round][step - 1] : 0),
      over: placed === GUESSES,
      won: placed === GUESSES && hits === GUESSES,
      ...(!correct || r.misses ? { misses: (r.misses || 0) | (correct ? 0 : 1 << step) } : {}),
    };
    const rounds = run.rounds.slice();
    rounds[round] = next;
    return { status: 200, run: { ...run, rounds }, correct, slip: correct ? null : where(), life: false };
  }
  if (usesLives(day)) {
    let { lives, streak } = r;
    let gained = false;
    if (correct) {
      streak += 1;
      if (streak === STREAK_FOR_LIFE) {
        streak = 0;
        if (lives < LIVES) { lives += 1; gained = true; }
      }
    } else {
      lives -= 1;
      streak = 0;
    }
    const placed = r.placed + 1;
    const next = {
      placed, lives, streak,
      correct: r.correct + (correct ? 1 : 0),
      points: r.points + (correct ? pointsFor(step) : 0),
      over: lives === 0 || placed === PLACEMENTS,
      won: placed === PLACEMENTS && lives > 0,
      // One bit per step that was placed wrongly.
      ...(!correct || r.misses ? { misses: (r.misses || 0) | (correct ? 0 : 1 << step) } : {}),
    };
    const rounds = run.rounds.slice();
    rounds[round] = next;
    return { status: 200, run: { ...run, rounds }, correct, slip: correct ? null : where(), life: gained };
  }
  // A miss on a topic's first placement is forgiven: the block goes where it belongs and play continues.
  const forgiven = !correct && step === 1 && !r.forgiven;
  const stays = correct || forgiven;
  const placed = stays ? r.placed + 1 : r.placed;
  const done = placed === PLACEMENTS;
  const rounds = run.rounds.slice();
  rounds[round] = { placed, over: !stays || done, won: stays && done, forgiven: !!r.forgiven || forgiven };
  const slip = forgiven ? where() : null;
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
  ROUNDS, GUESSES, ROUND_POINTS, usesRounds, marksOf, runFor,
  rulesConstants: { ROUNDS, GUESSES, ROUND_POINTS, APART_DAYS, FIGURE_DAYS, sharesItem },
  PLACEMENTS, BLOCKS, PER_DAY, LIVES, pointsFor, usesLives, orderUpEnabled, scoreFor, shuffle, validTopic, readyTopics, topicsForDate, APART_DAYS, FIGURE_DAYS, LOOK_BACK, nearestClash, historyEntry, levelOf, rampOrder, buildDay, freshRun,
  currentRound, dayOver, roundScore, totalScore, stackOf, view, judge, checkTopic,
};
