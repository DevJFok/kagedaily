// Site layout shared by the staging and production builds: the MadeHere leaderboard tab and /archive links.
// Both builds call these so the two sites cannot drift apart.
const fs = require('fs');
const path = require('path');

module.exports = function siteLayout({ OUT, edit, copyDir }) {

function mustReplace(s, from, to, label) {
  if (!s.includes(from)) throw new Error('site build could not ' + label);
  return s.replace(from, to);
}

// MadeHere leaderboard tab.
function addMadeHereBoard() {
  return edit('leaderboard.html', (s) => {
  if (s.includes('data-view="madehere"')) return s;
  let out = mustReplace(s,
    '<button type="button" class="board-tab" role="tab" id="tab-word-chain" data-view="word-chain" aria-selected="false">Word Chain</button>',
    '<button type="button" class="board-tab" role="tab" id="tab-word-chain" data-view="word-chain" aria-selected="false">Word Chain</button>\n        <button type="button" class="board-tab" role="tab" id="tab-madehere" data-view="madehere" aria-selected="false">MadeHere</button>',
    'add the MadeHere leaderboard tab');
  out = mustReplace(out,
    "      { id: 'word-chain', label: 'Word Chain', short: 'Chain' },",
    "      { id: 'word-chain', label: 'Word Chain', short: 'Chain' },\n      { id: 'madehere', label: 'MadeHere', short: 'Here' },",
    'add MadeHere to the leaderboard games');
  if (!out.includes('data-view="madehere"') || !out.includes("id: 'madehere'")) {
    throw new Error('site build could not add MadeHere to the leaderboard');
  }
  return out;
});
}

// Menu links to /archive on the homepage's sister pages.
function addArchiveMenuLinks() {
  edit('leaderboard.html', (s) => mustReplace(s,
    '<a href="leaderboard.html" aria-current="page">Leaderboard</a>',
    '<a href="leaderboard.html" aria-current="page">Leaderboard</a>\n        <a href="archive/">Archive</a>',
    'add the leaderboard Archive menu link'));
  edit('entendre/index.html', (s) => mustReplace(s,
    '<a href="/leaderboard.html">Leaderboard</a>',
    '<a href="/leaderboard.html">Leaderboard</a>\n      <a href="/archive/">Archive</a>',
    'add the Entendre Archive menu link'));
}

return { addMadeHereBoard, addArchiveMenuLinks };
};
