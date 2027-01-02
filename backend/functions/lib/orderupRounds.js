// OrderUp, three rounds a day: three topics of different themes, each with one free block and four guesses.
// Blocks get harder within a round: each new block sits closer in value to the stack than the one before.
const { readyTopics, rulesConstants } = require('./orderupService');
const { slug, themeOf, topicKeys } = require('./orderupPool');
const { seeded, seedOf } = require('./orderupRandom');

const { ROUNDS, GUESSES, ROUND_POINTS, APART_DAYS, FIGURE_DAYS, sharesItem } = rulesConstants;
const FLOOR = 0.05;
// The gap each guess aims for, as a share of the larger value.
const TARGETS = [0.5, 0.3, 0.15, 0.07];
// Round 1 is always one of these: rankings most people know, dealt with wide gaps.
const EASY = ['country-population', 'country-area', 'us-state-population', 'us-state-area', 'us-cities',
  'animated-films', 'video-games', 'game-consoles', 'instagram-followers',
  'youtube-subscribers', 'restaurant-chains', 'europe-population', 'spotify-followers',
  'switch-games', 'visited-countries', 'languages'];
const EASY_GAPS = { floor: 0.15, targets: [0.6, 0.45, 0.35, 0.25] };
const USUAL_GAPS = { floor: FLOOR, targets: TARGETS };
const gapsFor = (topic, round) => (round === 0 && EASY.includes(topic.id) ? EASY_GAPS : USUAL_GAPS);

const gap = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), Number.MIN_VALUE);
const gapTo = (item, stack) => Math.min(...stack.map((s) => gap(item.value, s.value)));
// The gap of each guess, in the order dealt.
const gapsOf = (dealt) => dealt.slice(1).map((item, k) => gapTo(item, dealt.slice(0, k + 1)));

function search(items, floor, random, trials, targets = TARGETS) {
  const found = [];
  for (let t = 0; t < trials; t++) {
    const rest = items.slice();
    const dealt = rest.splice(Math.floor(random() * rest.length), 1);
    let last = Infinity;
    let cost = 0;
    while (dealt.length <= GUESSES) {
      const target = targets[dealt.length - 1];
      const options = rest.map((item) => [item, gapTo(item, dealt)]).filter(([, g]) => g < last && g >= floor && g > 0);
      if (!options.length) break;
      // Mostly the option nearest the target, sometimes another.
      const weights = options.map(([, g]) => Math.exp(-2 * Math.log(g / target) ** 2) + 1e-9);
      let at = random() * weights.reduce((a, b) => a + b, 0);
      let n = 0;
      while (n < options.length - 1 && (at -= weights[n]) > 0) n++;
      const [item, g] = options[n];
      dealt.push(item);
      rest.splice(rest.indexOf(item), 1);
      cost += Math.log(g / target) ** 2;
      last = g;
    }
    if (dealt.length === GUESSES + 1) found.push({ dealt, cost });
  }
  return found;
}

// Five of the items in the order they are dealt: the free block, then guesses 1 to 4. Every gap shrinks and none is
// under the floor (5%, or 15% for an easy opener). Where a topic cannot do that, the best shrinking order it has is used (meets is false). null if the items
// can't make a shrinking order at all.
function pickBlocks(items, random = Math.random, trials = 1500, { floor, targets } = USUAL_GAPS) {
  if (items.length < GUESSES + 1) return null;
  let meets = true;
  let found = search(items, floor, random, trials, targets);
  if (!found.length) {
    meets = false;
    found = search(items, 0, random, trials, targets);
  }
  if (!found.length) return null;
  const best = Math.min(...found.map((f) => f.cost));
  // Any order close to the best, so a topic coming back doesn't repeat the same five.
  const near = found.filter((f) => f.cost <= best + 1);
  return { items: near[Math.floor(random() * near.length)].dealt, meets };
}

const dayNumber = (date) => Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);

// The topic's items that are not resting: an item shown in a theme rests from it for APART_DAYS, and one figure
// is not shown again anywhere for FIGURE_DAYS.
function rested(topic, date, history) {
  const theme = themeOf(topic.id);
  const keys = topicKeys(topic.id, topic.items.map((i) => i.name));
  const near = history.map((h) => ({ h, gap: Math.abs(dayNumber(date) - dayNumber(h.date)) })).filter((x) => x.h.date !== date);
  return topic.items.filter((item, n) => !near.some(({ h, gap: days }) => (
    (days < APART_DAYS && h.themes.includes(theme) && sharesItem([keys[n]], h.keys))
    || (days < FIGURE_DAYS && h.figures.includes(`${slug(item.name)}|${item.value}`)))));
}

const kindOf = (id) => topicKeys(id, ['x'])[0].split(':')[0];

// Topics for a date, each with its five blocks. The admin's picks come first; the rest are the topics that have
// waited longest, with different themes (and different kinds where possible). The same date, topics and history
// always give the same answer, so a coming week can be listed in advance.
function chooseDay(all, date, picks, history = [], rng = null) {
  const ready = readyTopics(all);
  if (ready.length < ROUNDS) return null;
  const random = rng || seeded(seedOf('orderup-rounds:' + date));
  const ago = (t) => {
    const runs = history.filter((h) => h.date < date && (h.ids || []).includes(t.id)).map((h) => dayNumber(date) - dayNumber(h.date));
    return runs.length ? Math.min(...runs) : Infinity;
  };
  const mix = new Map(ready.map((t) => [t.id, random()]));
  const queue = ready.map((t) => ({ t, ago: ago(t) })).sort((a, b) => (a.ago === b.ago ? mix.get(a.t.id) - mix.get(b.t.id) : b.ago > a.ago ? 1 : -1)).map((x) => x.t);
  const chosen = [];
  const take = (topic, items) => chosen.push({ topic, items });
  const clashes = (t) => chosen.some((c) => c.topic.id === t.id || themeOf(c.topic.id) === themeOf(t.id));

  (picks || []).map((id) => ready.find((t) => t.id === id)).filter(Boolean).slice(0, ROUNDS).forEach((t) => {
    const gaps = gapsFor(t, chosen.length);
    const blocks = pickBlocks(rested(t, date, history), random, undefined, gaps) || pickBlocks(t.items, random, undefined, gaps);
    if (blocks) take(t, blocks.items);
  });
  // An easy one among the admin's picks opens the day; with a round still free, an easy one is added in front.
  const opener = chosen.findIndex((c) => EASY.includes(c.topic.id));
  if (opener > 0) {
    const [c] = chosen.splice(opener, 1);
    const blocks = pickBlocks(rested(c.topic, date, history), random, undefined, EASY_GAPS);
    chosen.unshift(blocks && blocks.meets ? { topic: c.topic, items: blocks.items } : c);
  } else if (opener < 0 && chosen.length < ROUNDS) {
    // First one whose rested items still give wide gaps; failing that, resting items come back.
    for (const resting of [false, true]) {
      const found = queue.filter((q) => EASY.includes(q.id) && !clashes(q)).map((q) => [q, pickBlocks(resting ? q.items : rested(q, date, history), random, undefined, EASY_GAPS)])
        .find(([, b]) => b && b.meets);
      if (!found) continue;
      chosen.unshift({ topic: found[0], items: found[1].items });
      break;
    }
  }
  // First with different kinds, then any; then, only if the list runs short, with resting items allowed back.
  // The easy ones are kept for opening days, so their items have time to rest; they fill later rounds only if needed.
  const later = [...queue.filter((t) => !EASY.includes(t.id)), ...queue.filter((t) => EASY.includes(t.id))];
  for (const [sameKind, resting] of [[false, false], [true, false], [true, true]]) {
    for (const t of later) {
      if (chosen.length === ROUNDS) break;
      if (clashes(t) || (!sameKind && chosen.some((c) => kindOf(c.topic.id) === kindOf(t.id)))) continue;
      const blocks = pickBlocks(resting ? t.items : rested(t, date, history), random);
      if (!blocks) continue;
      // Short of the 5% floor only because of resting items: wait for them. A topic that never meets it runs anyway.
      if (!blocks.meets && !resting && pickBlocks(t.items, seeded(seedOf(t.id)), 600).meets) continue;
      take(t, blocks.items);
    }
  }
  return chosen.length === ROUNDS ? chosen : null;
}

// The stored day: a copy, so later edits to a topic never change a day people have played.
function buildRoundsDay(chosen, date) {
  return {
    date,
    rules: 'rounds',
    topics: chosen.map(({ topic, items }) => ({
      topic_id: topic.id,
      title: topic.title,
      value_label: topic.value_label,
      as_of: topic.as_of,
      source_url: topic.source_url,
      items: items.map((i) => ({ name: i.name, value: i.value, display: i.display, ...(i.icon ? { icon: i.icon } : {}) })),
    })),
  };
}

// A topic of a saved day as a round. Days saved under the old rules held 21 items, so five are picked, the same
// five every time for the same reference.
function asRound(topic, ref) {
  if (topic.items.length === GUESSES + 1) return topic;
  const picked = pickBlocks(topic.items, seeded(seedOf(ref)), 600);
  return picked && { ...topic, items: picked.items };
}

// A run the browser holds (practice, private rooms), held inside what the rules allow. Points and the count of
// right answers are worked out again from which guesses were wrong.
function heldRound(input, round) {
  const r = input || {};
  const placed = Number.isInteger(r.placed) && r.placed >= 0 && r.placed <= GUESSES ? r.placed : 0;
  const sent = Number.isInteger(r.misses) && r.misses > 0 ? r.misses : 0;
  let misses = 0;
  let correct = 0;
  let points = 0;
  for (let step = 1; step <= placed; step++) {
    if ((sent >> step) & 1) misses |= 1 << step;
    else {
      correct++;
      points += ROUND_POINTS[round][step - 1];
    }
  }
  return { placed, correct, points, over: placed === GUESSES, won: placed === GUESSES && correct === GUESSES, ...(misses ? { misses } : {}) };
}

const kept = ({ placed, correct, points, misses }) => ({ placed, correct, points, ...(misses ? { misses } : {}) });

module.exports = { asRound, heldRound, kept, EASY, EASY_GAPS, gapsFor, FLOOR, TARGETS, gap, gapsOf, pickBlocks, rested, chooseDay, buildRoundsDay };
