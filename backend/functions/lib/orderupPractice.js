// OrderUp practice: three topics from past days, played by the daily rules, nothing saved. The browser holds the
// run and sends it back each turn, so practice costs no writes.
const { ROUNDS, shuffle, view, judge } = require('./orderupService');
const { themeOf } = require('./orderupPool');
const { asRound, heldRound, kept, EASY } = require('./orderupRounds');

const REF = /^(\d{4}-\d{2}-\d{2}):([a-z0-9-]{1,60})$/;

// days: past schedule documents. Never a topic that is in today's puzzle; three different themes.
function pick(days, today, random = Math.random) {
  const out = new Map();
  const banned = new Set((today.topics || []).map((t) => t.topic_id));
  days.filter((d) => d && d.date < today.date && Array.isArray(d.topics)).forEach((d) => d.topics.forEach((t) => {
    if (!banned.has(t.topic_id) && !out.has(t.topic_id)) out.set(t.topic_id, `${d.date}:${t.topic_id}`);
  }));
  const themes = new Set();
  const mixed = shuffle([...out.keys()], random);
  // An easy one goes first, as in the daily game, when any past day has one.
  const opener = mixed.find((id) => EASY.includes(id));
  return (opener ? [opener, ...mixed.filter((id) => id !== opener)] : mixed).filter((id) => {
    if (themes.has(themeOf(id))) return false;
    themes.add(themeOf(id));
    return true;
  }).slice(0, ROUNDS).map((id) => out.get(id));
}

// Rebuilds the game from what the browser sent. Anything malformed gives null.
async function load(input, today, readDay) {
  const refs = input && Array.isArray(input.refs) ? input.refs : [];
  if (!refs.length || refs.length > ROUNDS) return null;
  const banned = new Set(today.topics.map((t) => t.topic_id));
  const topics = [];
  for (const ref of refs) {
    const m = REF.exec(typeof ref === 'string' ? ref : '');
    if (!m || m[1] >= today.date || banned.has(m[2])) return null;
    const day = await readDay(m[1]);
    const topic = day && Array.isArray(day.topics) && day.topics.find((t) => t.topic_id === m[2]);
    const round = topic && asRound(topic, ref);
    if (!round) return null;
    topics.push(round);
  }
  const rounds = topics.map((_, i) => heldRound(input.rounds && input.rounds[i], i));
  return { refs, day: { date: today.date, rules: 'rounds', topics }, run: { rounds, recorded: true } };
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
    ({ run, status, correct, slip = null } = judge(game.day, run, round, Number(body.step), Number(body.index)));
    if (status === 400) return { status, body: { ok: false, error: 'bad placement' } };
  }
  const practice = { refs: game.refs, rounds: run.rounds.map(kept) };
  return { status, body: { ...view(game.day, run, status === 200 ? round : undefined), correct, slip, life: false, practice } };
}

module.exports = { pick, load, handle };
