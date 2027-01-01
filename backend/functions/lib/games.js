// The one list of games. Server code requires this file; scripts/build-games.js writes assets/games.js
// from it for the pages. Order matters: it is the order of homepage tiles and leaderboard tabs.
const g = (o) => Object.assign({
  short_name: o.name, path: o.id + '/', logo: null, colour: null, status: 'live', on_leaderboard: false,
  max_score: null, par: null, stats_bucket: 100, next_game: null, item_type: null, items_per_day: null,
}, o);

const REGISTRY = [
  g({ id: 'entendre', name: 'Entendre', status: 'archived' }),
  g({
    id: 'staircase', name: 'Staircase', on_leaderboard: true, par: 100, stats_bucket: 5, max_score: 100, colour: '#3ed66b',
    logo: 'assets/staircase-logo.png', tagline: 'Climb the lengths',
    blurb: 'Pick your step. Stretch for more.',
    played_key: 'staircase_played', scores_key: 'staircase_scores', item_type: 'category', items_per_day: 1,
  }),
  g({ id: 'gallery', name: 'Gallery', status: 'archived' }),
  g({ id: 'which-first', name: 'Which First', status: 'archived' }),
  g({
    id: 'word-chain', name: 'Word Chain', on_leaderboard: true, par: 100, stats_bucket: 5, max_score: 100, colour: '#ff7ab6',
    logo: 'assets/word-chain-logo.svg', tagline: 'One minute of words',
    blurb: 'New word, old ending. Keep the chain alive.',
    played_key: 'word_chain_played', scores_key: 'word_chain_scores',
  }),
  g({
    id: 'madehere', name: 'MadeHere', on_leaderboard: true, par: 100, stats_bucket: 5, colour: '#4da3ff', max_score: 100,
    logo: 'assets/madehere-logo.svg', tagline: 'Pin the factory',
    blurb: 'Where’s that made?',
    played_key: 'madehere_played', scores_key: 'madehere_scores', item_type: 'product', items_per_day: 5,
  }),
  g({
    id: 'orderup', name: 'OrderUp', on_leaderboard: true, par: 100, stats_bucket: 5, colour: '#ffd54a', max_score: 100,
    logo: 'orderup/logo.svg', tagline: 'Stack the ranking',
    blurb: 'Rank it like you know it.',
    played_key: 'orderup_played', scores_key: 'orderup_scores', item_type: 'topic', items_per_day: 3,
    // Personal bests count from the first three-round puzzle (New York date); older scores don't compare.
    bests_from: '2027-01-01',
  }),
  g({
    id: 'breach', name: 'Breach', status: 'archived', on_leaderboard: false, par: 300, stats_bucket: 10, colour: '#39ffb0', max_score: 400,
    logo: 'breach/logo.svg', tagline: 'Outthink the crowd',
    blurb: 'Crack a code from clues, then defend your own.',
    played_key: 'breach_played', scores_key: 'breach_scores', items_per_day: 2,
    staging_only: true,
  }),
  g({ id: 'stock', name: 'Call the Close', status: 'archived', stats_bucket: 10 }),
];

const ids = (test) => REGISTRY.filter(test || (() => true)).map((x) => x.id);

// Archived games take no new scores from browsers.
const isArchived = (id) => REGISTRY.some((g) => g.id === id && g.status === 'archived');

module.exports = { REGISTRY, ids, isArchived };
