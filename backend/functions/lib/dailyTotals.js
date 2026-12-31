// Totals for the owner's report: how many daily rounds were started and finished on a New York date.
// Numbers only leave this file: no names, user ids or times.
//   Staircase, Word Chain, MadeHere: started = a kagedaily_starts record (Play on the daily round);
//     finished = a saved daily score.
//   OrderUp: started = a run with at least one block placed; finished = a run that has ended.
// Test accounts (the test robot and admins) are left out, except the players the owner has named below.
const GAMES = ['staircase', 'word-chain', 'madehere', 'orderup'];
const MAX_AGE_DAYS = 60;
// Real players who count even if their account or an earlier round is marked as a test one.
const COUNTED_PLAYERS = ['happyman'];

// A real date, not in the future and not older than the report ever needs, so one address can't run up reads.
function validDate(date, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const at = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== date) return false;
  const age = (Date.parse(today + 'T00:00:00Z') - at) / 86400000;
  return age >= 0 && age <= MAX_AGE_DAYS;
}

// The uids of those players: the owner of each name, and anyone on that day's board under it.
function countedUids(rows, owners) {
  const uids = new Set(owners.filter(Boolean));
  for (const r of rows) if (COUNTED_PLAYERS.includes(String(r.name || '').toLowerCase())) uids.add(r.uid);
  return uids;
}

// starts: kagedaily_starts records; runs: OrderUp runs; rows: that day's board rows; admins: Set of uids.
function countTotals({ starts = [], runs = [], rows = [], admins = new Set(), counted = new Set() }) {
  const test = new Set(admins);
  for (const list of [starts, runs]) for (const d of list) if (d.test) test.add(d.uid);
  for (const r of rows) if (r.robot) test.add(r.uid);
  for (const uid of counted) test.delete(uid);
  const started = Object.fromEntries(GAMES.map((g) => [g, new Set()]));
  const finished = Object.fromEntries(GAMES.map((g) => [g, new Set()]));
  for (const s of starts) if (started[s.game] && s.game !== 'orderup' && !test.has(s.uid)) started[s.game].add(s.uid);
  for (const r of rows) {
    if (test.has(r.uid)) continue;
    for (const g of GAMES) if (g !== 'orderup' && r[g] !== null && r[g] !== undefined) finished[g].add(r.uid);
  }
  for (const r of runs) {
    if (test.has(r.uid)) continue;
    started.orderup.add(r.uid);
    if (Array.isArray(r.rounds) && r.rounds.length && r.rounds.every((x) => x.over)) finished.orderup.add(r.uid);
  }
  return Object.fromEntries(GAMES.map((g) => [g, { started: started[g].size, finished: finished[g].size }]));
}

// The day Word Chain got a theme, and the first day Staircase's automatic list was in use. Earlier days
// only report what was stored, never a theme worked out after the fact.
const THEMES_FROM = { staircase: '2026-12-28', 'word-chain': '2026-12-27' };

// The part of a results-curve id ("2026-12-30_city_staircase_100") that names what was played, most played first.
function playedFrom(docs, date, second) {
  return docs.filter((d) => d.id.startsWith(date + '_'))
    .map((d) => ({ count: d.count || 0, parts: d.id.slice(date.length + 1).split('_') }))
    .filter((d) => d.parts[1] === second && d.parts[0])
    .sort((a, b) => b.count - a.count)
    .map((d) => d.parts[0])[0] || null;
}

// What each game ran on a date that has started: themes and titles only, never answers or values.
// stairStats and chainStats are the results-curve records for that date; the rest is what is stored.
function themesFor({ date, stairStats = [], stairScheduled, chainStats = [], chain = {}, orderUp, madeHere, autoStaircase, autoWordChain, autoLetter }) {
  const clean = (v) => String(v || '').trim().toLowerCase() || null;
  const theme = clean(chain.theme) || (date >= THEMES_FROM['word-chain'] ? autoWordChain(date) : null);
  const letter = playedFrom(chainStats, date, 'word chain') || clean(chain.letter)
    || (autoLetter && date >= THEMES_FROM['word-chain'] ? autoLetter(date) : null);
  return {
    staircase: playedFrom(stairStats, date, 'staircase') || clean(stairScheduled)
      || (date >= THEMES_FROM.staircase ? autoStaircase(date) : null),
    'word-chain': { letter, theme },
    orderup: ((orderUp && orderUp.topics) || []).map((t) => t.title).filter(Boolean),
    // MadeHere has no categories, so these are the product names, which players see in the game.
    madehere: ((madeHere && madeHere.products) || []).map((p) => p.name).filter(Boolean),
  };
}

module.exports = { GAMES, MAX_AGE_DAYS, validDate, COUNTED_PLAYERS, countedUids, countTotals, themesFor };
