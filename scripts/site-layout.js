// Site layout shared by the staging and production builds: homepage game list, MadeHere, and /archive.
// Both builds call these so the two sites cannot drift apart.
const fs = require('fs');
const path = require('path');

module.exports = function siteLayout({ OUT, edit, copyDir }) {

function mustReplace(s, from, to, label) {
  if (!s.includes(from)) throw new Error('site build could not ' + label);
  return s.replace(from, to);
}

// Homepage: Entendre, Gallery, and Which First leave the current game list and live on /archive.
function currentGamesHome(s) {
  s = mustReplace(s,
    'Play today\'s Entendre, keep your streak, and share your score.',
    'Play today\'s puzzle, keep your streak, and share your score.',
    'update the homepage description');
  s = mustReplace(s,
    'Entendre → Staircase → Gallery → Which First → Word Chain → future',
    'Staircase → Word Chain → future',
    'update the homepage game order comment');
  s = mustReplace(s,
    '<a href="leaderboard.html">Leaderboard</a>',
    '<a href="leaderboard.html">Leaderboard</a>\n      <a href="archive/">Archive</a>',
    'add the homepage Archive menu link');
  s = mustReplace(s,
    '<section class="banner theme-entendre" id="today-box" aria-labelledby="today-title">',
    '<section class="banner theme-staircase" id="today-box" aria-labelledby="today-title">',
    'switch the homepage featured banner off Entendre');
  s = mustReplace(s,
    '<img class="banner-logo" id="today-logo" src="assets/entendre-logo.png" width="72" height="72" alt="">',
    '<img class="banner-logo" id="today-logo" src="assets/staircase-logo.png" width="72" height="72" alt="">',
    'switch the homepage featured logo');
  s = mustReplace(s, '<h1 class="name" id="today-title">Entendre</h1>',
    '<h1 class="name" id="today-title">Staircase</h1>',
    'switch the homepage featured title');
  s = mustReplace(s,
    '<p class="desc" id="today-desc">Two categories. Two minutes. Words that fit both score the most.</p>',
    '<p class="desc" id="today-desc">Climb a category by filling words of increasing length.</p>',
    'switch the homepage featured blurb');
  s = mustReplace(s, '<a class="play" id="today-play" href="entendre/">Play today</a>',
    '<a class="play" id="today-play" href="staircase/">Play today</a>',
    'switch the homepage featured play link');
  s = mustReplace(s,
    '<a href="privacy.html">Privacy</a>',
    '<a href="privacy.html">Privacy</a>\n    <a href="archive/">Archive</a>',
    'add the homepage Archive footer link');
  s = mustReplace(s,
    `      {
        id: 'entendre',
        name: 'Entendre',
        blurb: 'Two categories. Two minutes. Words that fit both score the most.',
        tileBlurb: 'Double meanings',
        href: 'entendre/',
        theme: 'theme-entendre',
        logo: 'assets/entendre-logo.png',
        playedKey: PLAYED_KEY
      },
`,
    '',
    'remove Entendre from the homepage game list');
  s = mustReplace(s,
    `        playedKey: STAIRCASE_PLAYED_KEY
      },`,
    `        playedKey: STAIRCASE_PLAYED_KEY,
        scoresKey: 'staircase_scores'
      },`,
    'add Staircase scores on the homepage');
  s = mustReplace(s,
    `        playedKey: GALLERY_PLAYED_KEY
      },`,
    `        playedKey: GALLERY_PLAYED_KEY,
        scoresKey: 'portrait_scores'
      },`,
    'add Gallery scores on the homepage');
  s = mustReplace(s,
    `        playedKey: WHICH_FIRST_PLAYED_KEY
      },`,
    `        playedKey: WHICH_FIRST_PLAYED_KEY,
        scoresKey: 'which_first_scores'
      },`,
    'add Which First scores on the homepage');
  s = mustReplace(s,
    `        playedKey: WORD_CHAIN_PLAYED_KEY
      }`,
    `        playedKey: WORD_CHAIN_PLAYED_KEY,
        scoresKey: 'word_chain_scores'
      }`,
    'add Word Chain scores on the homepage');
  s = mustReplace(s,
    `    function scoresForView() {
      var local = readJson(SCORES_KEY, {});
      if (!signedIn() || !remote) return local;
      var merged = {};
      Object.keys(local).forEach(function (d) { merged[d] = local[d]; });
      Object.keys(remote).forEach(function (d) { merged[d] = remote[d]; });
      return merged;
    }

    function playedDates() {
      var list = readJson(PLAYED_KEY, []);
      if (signedIn() && remote) Object.keys(remote).forEach(function (d) { if (list.indexOf(d) < 0) list.push(d); });
      return list;
    }

    function gameFinishedToday(game, today) {
      if (game.id === 'entendre') return playedDates().indexOf(today) >= 0;
      return readJson(game.playedKey, []).indexOf(today) >= 0;
    }`,
    `    function featuredGame(today) {
      return orderedGames(today)[0] || GAMES[0];
    }

    function scoresForView(game) {
      return readJson(game.scoresKey, {});
    }

    function playedDates(game) {
      return readJson(game.playedKey, []);
    }

    function gameFinishedToday(game, today) {
      return playedDates(game).indexOf(today) >= 0;
    }`,
    'retarget homepage week and finished state off Entendre');
  s = mustReplace(s,
    `      var featured = ordered[0] || GAMES[0];`,
    `      var featured = featuredGame(today);`,
    'use featuredGame on the homepage');
  s = mustReplace(s,
    `      var today = nyDateString(new Date());
      var played = playedDates();
      var scores = scoresForView();`,
    `      var today = nyDateString(new Date());
      var featured = featuredGame(today);
      var played = playedDates(featured);
      var scores = scoresForView(featured);`,
    'retarget homepage Your week to the featured current game');
  s = mustReplace(s,
    `    function refreshScores() {
      remote = null;
      renderWeek();
      renderGameBoxes();
      if (signedIn()) acct.loadScores().then(function (s) { remote = s; renderWeek(); renderGameBoxes(); });
    }`,
    `    function refreshScores() {
      renderWeek();
      renderGameBoxes();
    }`,
    'stop loading Entendre account scores onto the homepage');
  s = mustReplace(s,
    `      {
        id: 'gallery',
        name: 'Gallery',
        blurb: 'One theme, three rounds of six. Guess who or give up to move on — and the theme anytime.',
        tileBlurb: 'Theme · three rounds',
        href: 'gallery/',
        theme: 'theme-gallery',
        logo: 'assets/gallery-logo.svg',
        playedKey: GALLERY_PLAYED_KEY,
        scoresKey: 'portrait_scores'
      },
`,
    '',
    'remove Gallery from the homepage game list');
  s = mustReplace(s,
    `      {
        id: 'which-first',
        name: 'Which First',
        blurb: 'Two images each round. Tap which came first. Five rounds, easy to hard.',
        tileBlurb: 'Five rounds · tap which first',
        href: 'which-first/',
        theme: 'theme-which-first',
        logo: 'assets/which-first-logo.svg',
        playedKey: WHICH_FIRST_PLAYED_KEY,
        scoresKey: 'which_first_scores'
      },
`,
    '',
    'remove Which First from the homepage game list');
  if (s.includes("id: 'entendre'") || s.includes('href="entendre/"')) {
    throw new Error('homepage still presents Entendre as a current game');
  }
  if (s.includes("id: 'gallery'") || s.includes('href="gallery/"')
    || s.includes("id: 'which-first'") || s.includes('href="which-first/"')) {
    throw new Error('homepage still presents Gallery or Which First as a current game');
  }
  return s;
}

// Publish a finished game under /archive/<game>/ with root-absolute asset URLs so
// CSS, JS, puzzles.json, and images load even without a trailing slash.
function publishArchiveGame(game, requiredFiles) {
  const dest = path.join(OUT, 'archive', game);
  copyDir(path.join(OUT, game), dest);
  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(dest, file))) {
      throw new Error('site build did not publish archive ' + game + ' file ' + file);
    }
  }
  edit('archive/' + game + '/index.html', (s) => {
    s = s.split('href="../assets/').join('href="/assets/');
    s = s.split('href="../index.html"').join('href="/index.html"');
    s = s.split('href="../leaderboard.html"').join('href="/leaderboard.html"');
    s = s.split('src="../entendre/').join('src="/entendre/');
    s = s.split('src="../assets/').join('src="/assets/');
    s = mustReplace(s, 'href="style.css"', 'href="/archive/' + game + '/style.css"',
      'point the archive ' + game + ' stylesheet at the archive path');
    return s.replace(/\bsrc="(?!https?:|\/)([^"]+)"/g, 'src="/archive/' + game + '/$1"');
  });
  const prefix = '/archive/' + game + '/';
  for (const file of ['puzzles.js', 'puzzles.json', 'app.js']) {
    const p = path.join(dest, file);
    if (!fs.existsSync(p)) continue;
    let text = fs.readFileSync(p, 'utf8');
    text = text.split("fetch('puzzles.json'").join("fetch('" + prefix + "puzzles.json'");
    text = text.split('"src": "images/').join('"src": "' + prefix + 'images/');
    text = text.split("src: 'images/").join("src: '" + prefix + 'images/');
    text = text.split("location.href = '../'").join("location.href = '/'");
    text = text.split("location.href = '../index.html'").join("location.href = '/index.html'");
    text = text.split("root.location.href = '../'").join("root.location.href = '/'");
    fs.writeFileSync(p, text);
  }
  const archiveGame = fs.readFileSync(path.join(dest, 'index.html'), 'utf8');
  if (!archiveGame.includes('href="/archive/' + game + '/style.css"')
    || !archiveGame.includes('src="/archive/' + game + '/app.js"')
    || !archiveGame.includes('src="/entendre/appcheck.js"')
    || !archiveGame.includes('Play today')) {
    throw new Error('archive ' + game + ' page is missing archive asset paths or Play today');
  }
  if (archiveGame.includes('src="app.js"') || archiveGame.includes('href="style.css"')
    || archiveGame.includes('href="../assets/') || archiveGame.includes('src="../')) {
    throw new Error('archive ' + game + ' page still has relative asset paths');
  }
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
  out = mustReplace(out,
    '.board-scroll .board-table.board-overall { min-width: 36rem; }',
    '.board-scroll .board-table.board-overall { min-width: 42rem; }',
    'widen the overall leaderboard for MadeHere');
  if (!out.includes('data-view="madehere"') || !out.includes("id: 'madehere'")) {
    throw new Error('site build could not add MadeHere to the leaderboard');
  }
  return out;
});
}

// MadeHere homepage tile (not in the main nav).
function addMadeHereHome() {
  return edit('index.html', (s) => {
  if (s.includes("id: 'madehere'")) return s;
  let out = s.replace(
    '  a.tile.live.theme-word-chain { background: linear-gradient(165deg, #1d4a56, #123038); border-color: rgba(126, 200, 212, 0.28); }',
    '  a.tile.live.theme-word-chain { background: linear-gradient(165deg, #1d4a56, #123038); border-color: rgba(126, 200, 212, 0.28); }\n  a.tile.live.theme-madehere { background: linear-gradient(165deg, #1a3358, #102038); border-color: rgba(126, 184, 218, 0.32); }'
  );
  out = out.replace(
    '  .banner.theme-word-chain {\n    border-color: rgba(126, 200, 212, 0.28);\n    background:\n      radial-gradient(90% 80% at 12% 0%, rgba(126, 200, 212, 0.16), transparent 46%),\n      linear-gradient(160deg, #1a4450 0%, #123038 60%, #0e242c 100%);\n  }',
    '  .banner.theme-word-chain {\n    border-color: rgba(126, 200, 212, 0.28);\n    background:\n      radial-gradient(90% 80% at 12% 0%, rgba(126, 200, 212, 0.16), transparent 46%),\n      linear-gradient(160deg, #1a4450 0%, #123038 60%, #0e242c 100%);\n  }\n  .banner.theme-madehere {\n    border-color: rgba(126, 184, 218, 0.32);\n    background:\n      radial-gradient(90% 80% at 12% 0%, rgba(126, 184, 218, 0.16), transparent 46%),\n      linear-gradient(160deg, #1a3358 0%, #102038 60%, #0c1828 100%);\n  }'
  );
  out = out.replace(
    "    var WORD_CHAIN_PLAYED_KEY = 'word_chain_played';",
    "    var WORD_CHAIN_PLAYED_KEY = 'word_chain_played';\n    var MADEHERE_PLAYED_KEY = 'madehere_played';"
  );
  out = out.replace(
    `        logo: 'assets/word-chain-logo.svg',
        playedKey: WORD_CHAIN_PLAYED_KEY,
        scoresKey: 'word_chain_scores'
      }
    ];`,
    `        logo: 'assets/word-chain-logo.svg',
        playedKey: WORD_CHAIN_PLAYED_KEY,
        scoresKey: 'word_chain_scores'
      },
      {
        id: 'madehere',
        name: 'MadeHere',
        blurb: 'A product appears. Pin where it is made on the globe. Five products a day.',
        tileBlurb: 'Pin the factory',
        href: 'madehere/',
        theme: 'theme-madehere',
        logo: 'assets/madehere-logo.svg',
        playedKey: MADEHERE_PLAYED_KEY,
        scoresKey: 'madehere_scores'
      }
    ];`
  );
  if (!out.includes("id: 'madehere'")) throw new Error('site build could not add the MadeHere homepage tile');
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

// Run last: copies the finished game files under /archive, so App Check and config edits are already in.
function publishArchive() {
  // Hosting rewrites cannot copy a captured path onto another folder, so /archive/entendre/style.css
  // does not become /entendre/style.css. Publish the finished Entendre files at the archive path.
  // Relative CSS and JS on /archive/entendre/ then resolve as real static files.
  const archiveEntendreDir = path.join(OUT, 'archive', 'entendre');
  copyDir(path.join(OUT, 'entendre'), archiveEntendreDir);
  for (const file of ['index.html', 'style.css', 'app.js', 'scoring.js', 'words.js', 'puzzles.js', 'remote.js',
    'review-queue.js', 'appcheck.js', 'share.js', 'rooms-logic.js', 'firebase-config.js', 'account.js', 'rooms.js']) {
    if (!fs.existsSync(path.join(archiveEntendreDir, file))) {
      throw new Error('site build did not publish archive Entendre file ' + file);
    }
  }
  // cleanUrls can serve the game at /archive/entendre without a trailing slash.
  // Root-absolute asset URLs still load in that case. /entendre/ keeps its relative tags.
  edit('archive/entendre/index.html', (s) => {
    s = mustReplace(s, 'href="style.css"', 'href="/archive/entendre/style.css"',
      'point the archive Entendre stylesheet at the archive path');
    return s.replace(/\bsrc="(?!https?:|\/)([^"]+)"/g, 'src="/archive/entendre/$1"');
  });
  {
    const archiveGame = fs.readFileSync(path.join(archiveEntendreDir, 'index.html'), 'utf8');
    if (!archiveGame.includes('href="/archive/entendre/style.css"') || !archiveGame.includes('src="/archive/entendre/app.js"')
      || !archiveGame.includes('src="/archive/entendre/appcheck.js"') || !archiveGame.includes('Play today')) {
      throw new Error('archive Entendre page is missing archive asset paths or Play today');
    }
    if (archiveGame.includes('src="app.js"') || archiveGame.includes('href="style.css"')) {
      throw new Error('archive Entendre page still has relative asset paths');
    }
  }

  publishArchiveGame('gallery', ['index.html', 'style.css', 'app.js', 'scoring.js', 'puzzles.js', 'puzzles.json',
    'daily.js', 'image-library.js']);
  publishArchiveGame('which-first', ['index.html', 'style.css', 'app.js', 'scoring.js', 'puzzles.js', 'puzzles.json',
    'daily.js']);
}

return { currentGamesHome, addMadeHereHome, addMadeHereBoard, addArchiveMenuLinks, publishArchive };
};
