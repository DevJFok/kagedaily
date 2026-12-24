// Adds OrderUp, a staging-only fourth game, to the staging homepage and leaderboard.
// The production build never calls this.
module.exports = function addOrderUp({ edit, mustReplace }) {
  edit('index.html', (s) => {
    const add = (from, to, label) => { s = mustReplace(s, from, to, 'OrderUp: ' + label); };
    add("short: 'Pin the factory', logo: 'assets/madehere-logo.svg', played: 'madehere_played', scores: 'madehere_scores' }",
      "short: 'Pin the factory', logo: 'assets/madehere-logo.svg', played: 'madehere_played', scores: 'madehere_scores' },\n      { id: 'orderup', name: 'OrderUp', blurb: 'Three rankings a day. Stack the blocks in order, highest to lowest.', short: 'Stack the ranking', logo: 'orderup/logo.svg', played: 'orderup_played', scores: 'orderup_scores' }",
      'game list');
    // One big card and three small ones; five tabs need tighter text.
    add('</style>', `  .theme-orderup { background: linear-gradient(165deg, #3b2a52, #231931); }
  .pair { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
  .pair .card { padding: 10px 8px; }
  .pair .card h3 { font-size: 14px; }
  .pair .card p { font-size: 12px; }
  .pair .pill { padding: 9px 4px; font-size: 14px; }
  .tabs { gap: 4px; }
  .tabs button { flex: 1 1 auto; font-size: 11px; }
  .tabs button:first-child { flex: 0 0 34px; }
</style>`, 'styles');
    add('<p>Three short puzzles, new every day', '<p>Four short puzzles, new every day', 'intro');
    add('Kage Daily: three daily puzzles', 'Kage Daily: four daily puzzles', 'heading');
    add('<div class="how" data-how="madehere" hidden>', `<div class="how" data-how="orderup" hidden>
        <h2 class="label">How to play OrderUp</h2>
        <p>Three rankings a day. Drag each new block to its place, highest at the top. A mistake ends that topic only. Later blocks are worth more, up to 630 points a day.</p>
      </div>
      <div class="how" data-how="madehere" hidden>`, 'how to play');
    return s;
  });
  edit('leaderboard.html', (s) => {
    s = mustReplace(s, 'data-view="madehere" aria-selected="false">MadeHere</button>',
      'data-view="madehere" aria-selected="false">MadeHere</button>\n        <button type="button" class="board-tab" role="tab" id="tab-orderup" data-view="orderup" aria-selected="false">OrderUp</button>',
      'OrderUp: leaderboard tab');
    return mustReplace(s, "      { id: 'madehere', label: 'MadeHere' },",
      "      { id: 'madehere', label: 'MadeHere' },\n      { id: 'orderup', label: 'OrderUp' },",
      'OrderUp: leaderboard games');
  });
  // The OrderUp tool is in the admin page only on staging.
  edit('admin/index.html', (s) => mustReplace(s, '<button id="pickOrderUp" type="button" hidden>', '<button id="pickOrderUp" type="button">', 'OrderUp: admin button'));
};
