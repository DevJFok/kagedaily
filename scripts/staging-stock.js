// Adds Call the Close (the stock game) to the staging homepage and leaderboard. Runs after staging-orderup.js.
// The production build never calls this.
const NAME = 'Call the Close';

module.exports = function addStock({ edit, mustReplace }) {
  edit('index.html', (s) => {
    const add = (from, to, label) => { s = mustReplace(s, from, to, 'stock game: ' + label); };
    add("played: 'orderup_played', scores: 'orderup_scores' }",
      "played: 'orderup_played', scores: 'orderup_scores' },\n      { id: 'stock', name: '" + NAME + "', blurb: 'Five stocks. You get one old closing price; drag to guess where it closed yesterday.', short: 'Guess the close', logo: 'stock/logo.svg', played: 'stock_played', scores: 'stock_scores' }",
      'game list');
    add("orderup: '#ffd54a' }", "orderup: '#ffd54a', stock: '#2ee6c5' }", 'chart colour');
    // One big card and four small ones in two columns.
    add('</style>', `  .theme-stock { background: linear-gradient(165deg, #14423c, #0b2522); }
  .pair { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tabs { flex-wrap: wrap; }
</style>`, 'styles');
    add('<p>Four short puzzles, new every day', '<p>Five short puzzles, new every day', 'intro');
    add('Kage Daily: four daily puzzles', 'Kage Daily: five daily puzzles', 'heading');
    add('<div class="how" data-how="madehere" hidden>', `<div class="how" data-how="stock" hidden>
        <h2 class="label">How to play ${NAME}</h2>
        <p>Five stocks a day. You see one old closing price. Drag the line to where you think it closed on the last trading day, then lock it in. Closer guesses score more, and later rounds are worth more, up to 1,000.</p>
      </div>
      <div class="how" data-how="madehere" hidden>`, 'how to play');
    return s;
  });
  edit('leaderboard.html', (s) => {
    s = mustReplace(s, 'data-view="orderup" aria-selected="false">OrderUp</button>',
      'data-view="orderup" aria-selected="false">OrderUp</button>\n        <button type="button" class="board-tab" role="tab" id="tab-stock" data-view="stock" aria-selected="false">' + NAME + '</button>',
      'stock game: leaderboard tab');
    s = mustReplace(s, "orderup: '#ffd54a' }", "orderup: '#ffd54a', stock: '#2ee6c5' }", 'stock game: leaderboard colour');
    return mustReplace(s, "      { id: 'orderup', label: 'OrderUp' },",
      "      { id: 'orderup', label: 'OrderUp' },\n      { id: 'stock', label: '" + NAME + "' },",
      'stock game: leaderboard games');
  });
};
