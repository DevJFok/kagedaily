// Builds the staging site into staging-site/. Run from the repo root: node scripts/build-staging-site.js
// Staging rules: no AdSense, no search indexing, no writes to any production endpoint, reads from staging sheets,
// and no links that send a player to the production site.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'staging-site');
const STAGING_SHEET = '1iazJdPIEY1HSpf_B42T3hM9N1m7B0n2Dw6lwIp4ssPM';
const STAGING_ARCHIVE = '1VMeVhQK16GwzaQ_x_raqZWczSsoxmfoB-3gqds3Gtzo';
const PROD_SHEET = '12vHqO51gMYOVlvb9UtITqnml6jExnSM6Vk84YYOdKJY';
const PROD_ARCHIVE = '1t81EHCzezSIF8Q1jeZd-gbf0b27fS6DhG-0VT88TpLw';
const STAGING_ORIGIN = 'https://staging.kagedaily.com';
const PROD_ORIGINS = ['https://www.kagedaily.com', 'https://kagedaily.com'];
// Staging Realtime Database, used only by private rooms. Created 2026-12-04 in us-central1.
const STAGING_DB_URL = 'https://swift-implement-516522-s8-default-rtdb.firebaseio.com';
// App Check (Fraud Defense). On each page the App Check library loads after account.js. On the game page appcheck.js
// loads before review-queue.js; on the homepage it loads after the library.
const APP_CHECK_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check-compat.js';
const BANNER = '<div style="background:#b00020;color:#fff;text-align:center;font:600 13px system-ui;padding:6px">STAGING: not the live site. Test data only.</div>';

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name.endsWith('.test.js')) continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

function edit(file, fn) {
  const p = path.join(OUT, file);
  const before = fs.readFileSync(p, 'utf8');
  const after = fn(before);
  fs.writeFileSync(p, after);
  return before !== after;
}

function eachSiteFile(dir, fn) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) eachSiteFile(p, fn);
    else if (/\.(html|js)$/.test(e.name)) fn(p);
  }
}

function mustReplace(s, from, to, label) {
  if (!s.includes(from)) throw new Error('staging build could not ' + label);
  return s.replace(from, to);
}

// Staging homepage: Entendre, Gallery, and Which First leave the current game list and live on /archive.
// Source index.html still includes those games so a production build does not change production.
function archiveEntendreOnStagingHome(s) {
  s = mustReplace(s,
    'Play today\'s Entendre, keep your streak, and share your score.',
    'Play today\'s puzzle, keep your streak, and share your score.',
    'update the staging homepage description');
  s = mustReplace(s,
    'Entendre → Staircase → Gallery → Which First → Word Chain → future',
    'Staircase → Word Chain → future',
    'update the staging homepage game order comment');
  s = mustReplace(s,
    '<a href="leaderboard.html">Leaderboard</a>',
    '<a href="leaderboard.html">Leaderboard</a>\n      <a href="archive/">Archive</a>',
    'add the staging homepage Archive menu link');
  s = mustReplace(s,
    '<section class="banner theme-entendre" id="today-box" aria-labelledby="today-title">',
    '<section class="banner theme-staircase" id="today-box" aria-labelledby="today-title">',
    'switch the staging homepage featured banner off Entendre');
  s = mustReplace(s,
    '<img class="banner-logo" id="today-logo" src="assets/entendre-logo.png" width="72" height="72" alt="">',
    '<img class="banner-logo" id="today-logo" src="assets/staircase-logo.png" width="72" height="72" alt="">',
    'switch the staging homepage featured logo');
  s = mustReplace(s, '<h1 class="name" id="today-title">Entendre</h1>',
    '<h1 class="name" id="today-title">Staircase</h1>',
    'switch the staging homepage featured title');
  s = mustReplace(s,
    '<p class="desc" id="today-desc">Two categories. Two minutes. Words that fit both score the most.</p>',
    '<p class="desc" id="today-desc">Climb a category by filling words of increasing length.</p>',
    'switch the staging homepage featured blurb');
  s = mustReplace(s, '<a class="play" id="today-play" href="entendre/">Play today</a>',
    '<a class="play" id="today-play" href="staircase/">Play today</a>',
    'switch the staging homepage featured play link');
  s = mustReplace(s,
    '<a href="privacy.html">Privacy</a>',
    '<a href="privacy.html">Privacy</a>\n    <a href="archive/">Archive</a>',
    'add the staging homepage Archive footer link');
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
    'remove Entendre from the staging homepage game list');
  s = mustReplace(s,
    `        playedKey: STAIRCASE_PLAYED_KEY
      },`,
    `        playedKey: STAIRCASE_PLAYED_KEY,
        scoresKey: 'staircase_scores'
      },`,
    'add Staircase scores on the staging homepage');
  s = mustReplace(s,
    `        playedKey: GALLERY_PLAYED_KEY
      },`,
    `        playedKey: GALLERY_PLAYED_KEY,
        scoresKey: 'portrait_scores'
      },`,
    'add Gallery scores on the staging homepage');
  s = mustReplace(s,
    `        playedKey: WHICH_FIRST_PLAYED_KEY
      },`,
    `        playedKey: WHICH_FIRST_PLAYED_KEY,
        scoresKey: 'which_first_scores'
      },`,
    'add Which First scores on the staging homepage');
  s = mustReplace(s,
    `        playedKey: WORD_CHAIN_PLAYED_KEY
      }`,
    `        playedKey: WORD_CHAIN_PLAYED_KEY,
        scoresKey: 'word_chain_scores'
      }`,
    'add Word Chain scores on the staging homepage');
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
    'retarget staging homepage week and finished state off Entendre');
  s = mustReplace(s,
    `      var featured = ordered[0] || GAMES[0];`,
    `      var featured = featuredGame(today);`,
    'use featuredGame on the staging homepage');
  s = mustReplace(s,
    `      var today = nyDateString(new Date());
      var played = playedDates();
      var scores = scoresForView();`,
    `      var today = nyDateString(new Date());
      var featured = featuredGame(today);
      var played = playedDates(featured);
      var scores = scoresForView(featured);`,
    'retarget staging homepage Your week to the featured current game');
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
    'stop loading Entendre account scores onto the staging homepage');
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
    'remove Gallery from the staging homepage game list');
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
    'remove Which First from the staging homepage game list');
  if (s.includes("id: 'entendre'") || s.includes('href="entendre/"')) {
    throw new Error('staging homepage still presents Entendre as a current game');
  }
  if (s.includes("id: 'gallery'") || s.includes('href="gallery/"')
    || s.includes("id: 'which-first'") || s.includes('href="which-first/"')) {
    throw new Error('staging homepage still presents Gallery or Which First as a current game');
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
      throw new Error('staging build did not publish archive ' + game + ' file ' + file);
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
    throw new Error('staging archive ' + game + ' page is missing archive asset paths or Play today');
  }
  if (archiveGame.includes('src="app.js"') || archiveGame.includes('href="style.css"')
    || archiveGame.includes('href="../assets/') || archiveGame.includes('src="../')) {
    throw new Error('staging archive ' + game + ' page still has relative asset paths');
  }
}

function htmlStaging(s) {
  s = s.replace(/<head>/i, '<head>\n  <meta name="robots" content="noindex,nofollow">');
  s = s.replace(/<body([^>]*)>/i, (m) => m + '\n' + BANNER);
  s = s.replace(/<script[^>]*src="[^"]*googlesyndication[^"]*"[^>]*><\/script>/gi, '');
  s = s.replace(/<script src="ads\.js"><\/script>\s*/g, '');
  // AdSense account tag belongs to production only.
  s = s.replace(/<meta name="google-adsense-account"[^>]*>\s*/gi, '');
  return s;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const f of ['index.html', 'leaderboard.html', 'about.html', 'privacy.html', 'contact.html', 'CNAME']) {
  if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
}
copyDir(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));
copyDir(path.join(ROOT, 'entendre'), path.join(OUT, 'entendre'));
copyDir(path.join(ROOT, 'archive'), path.join(OUT, 'archive'));
copyDir(path.join(ROOT, 'staircase'), path.join(OUT, 'staircase'));
copyDir(path.join(ROOT, 'gallery'), path.join(OUT, 'gallery'));
copyDir(path.join(ROOT, 'which-first'), path.join(OUT, 'which-first'));
copyDir(path.join(ROOT, 'word-chain'), path.join(OUT, 'word-chain'));
copyDir(path.join(ROOT, 'madehere'), path.join(OUT, 'madehere'));
// Staging-only review page for admins. It is not part of production and is marked noindex in its own source.
fs.mkdirSync(path.join(OUT, 'admin'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'staging-admin', 'index.html'), path.join(OUT, 'admin', 'index.html'));
fs.rmSync(path.join(OUT, 'CNAME'), { force: true }); // staging is not a custom domain build

for (const f of ['index.html', 'leaderboard.html', 'about.html', 'privacy.html', 'contact.html', 'archive/index.html', 'entendre/index.html', 'staircase/index.html', 'gallery/index.html', 'which-first/index.html', 'word-chain/index.html', 'madehere/index.html']) edit(f, htmlStaging);
edit('index.html', archiveEntendreOnStagingHome);
edit('leaderboard.html', (s) => mustReplace(s,
  '<a href="leaderboard.html" aria-current="page">Leaderboard</a>',
  '<a href="leaderboard.html" aria-current="page">Leaderboard</a>\n        <a href="archive/">Archive</a>',
  'add the staging leaderboard Archive menu link'));
// MadeHere is staging-only, so its leaderboard tab is added here and never copied by the production build.
const madeHereBoardAdded = edit('leaderboard.html', (s) => {
  if (s.includes('data-view="madehere"')) return s;
  let out = mustReplace(s,
    '<button type="button" class="board-tab" role="tab" id="tab-word-chain" data-view="word-chain" aria-selected="false">Word Chain</button>',
    '<button type="button" class="board-tab" role="tab" id="tab-word-chain" data-view="word-chain" aria-selected="false">Word Chain</button>\n        <button type="button" class="board-tab" role="tab" id="tab-madehere" data-view="madehere" aria-selected="false">MadeHere</button>',
    'add the staging MadeHere leaderboard tab');
  out = mustReplace(out,
    "      { id: 'word-chain', label: 'Word Chain', short: 'Chain' },",
    "      { id: 'word-chain', label: 'Word Chain', short: 'Chain' },\n      { id: 'madehere', label: 'MadeHere', short: 'Here' },",
    'add MadeHere to the staging leaderboard games');
  out = mustReplace(out,
    '.board-scroll .board-table.board-overall { min-width: 36rem; }',
    '.board-scroll .board-table.board-overall { min-width: 42rem; }',
    'widen the staging overall leaderboard for MadeHere');
  if (!out.includes('data-view="madehere"') || !out.includes("id: 'madehere'")) {
    throw new Error('staging build could not add MadeHere to the leaderboard');
  }
  return out;
});
edit('entendre/index.html', (s) => mustReplace(s,
  '<a href="/leaderboard.html">Leaderboard</a>',
  '<a href="/leaderboard.html">Leaderboard</a>\n      <a href="/archive/">Archive</a>',
  'add the staging Entendre Archive menu link'));
fs.rmSync(path.join(OUT, 'entendre', 'ads.js'), { force: true });

// App Check, game page: the token wrapper loads before review-queue.js; the App Check library loads after account.js.
fs.copyFileSync(path.join(ROOT, 'staging-extras', 'appcheck.js'), path.join(OUT, 'entendre', 'appcheck.js'));
const appCheckAdded = edit('entendre/index.html', (s) => {
  const queueTag = '<script src="review-queue.js"></script>';
  const accountTag = '<script src="account.js"></script>';
  if (!s.includes(queueTag)) throw new Error('staging build could not find review-queue.js in entendre/index.html');
  if (!s.includes(accountTag)) throw new Error('staging build could not find account.js in entendre/index.html');
  return s.replace(queueTag, '<script src="appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const staircaseAppCheckAdded = edit('staircase/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../entendre/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('staging build could not place App Check in staircase/index.html');
  return s.replace(queueTag, '<script src="../entendre/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const galleryAppCheckAdded = edit('gallery/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../entendre/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('staging build could not place App Check in gallery/index.html');
  return s.replace(queueTag, '<script src="../entendre/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const whichFirstAppCheckAdded = edit('which-first/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../entendre/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('staging build could not place App Check in which-first/index.html');
  return s.replace(queueTag, '<script src="../entendre/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const wordChainAppCheckAdded = edit('word-chain/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../entendre/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('staging build could not place App Check in word-chain/index.html');
  return s.replace(queueTag, '<script src="../entendre/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const madeHereAppCheckAdded = edit('madehere/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../entendre/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('staging build could not place App Check in madehere/index.html');
  return s.replace(queueTag, '<script src="../entendre/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
// MadeHere is staging-only for now: homepage tile, not main nav, not copied by the production build.
const madeHereHomeAdded = edit('index.html', (s) => {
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
  if (!out.includes("id: 'madehere'")) throw new Error('staging build could not add the MadeHere homepage tile');
  return out;
});
// App Check, homepage + leaderboard: the library and appcheck.js load after account.js, so /api/my-scores and /api/profile carry the token.
function addHomeAppCheck(file) {
  return edit(file, (s) => {
    const accountTag = '<script src="entendre/account.js"></script>';
    if (!s.includes(accountTag)) throw new Error('staging build could not find entendre/account.js in ' + file);
    return s.replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>\n<script src="entendre/appcheck.js"></script>');
  });
}
const homeAppCheckAdded = addHomeAppCheck('index.html');
const leaderboardAppCheckAdded = addHomeAppCheck('leaderboard.html');
const archiveAppCheckAdded = edit('archive/index.html', (s) => {
  const accountTag = '<script src="/entendre/account.js"></script>';
  if (!s.includes(accountTag)) throw new Error('staging build could not find /entendre/account.js in archive/index.html');
  return s.replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>\n<script src="/entendre/appcheck.js"></script>');
});

const reviewChanged = edit('entendre/review-queue.js', (s) =>
  s.replace(/var CONFIG = \{[^}]*\};/, "var CONFIG = { endpoint: '/api/submit-words', scoreEndpoint: '/api/score', statsEndpoint: '/api/stats', staircaseWordEndpoint: '/api/staircase-word', staircasePopularityEndpoint: '/api/staircase-popularity', archivePost: false, statsEnabled: true, batchSize: 50, dailyCap: 200 };"));
// Staging web app config (public identifiers) from infra/firebase-web-staging.json, plus the staging Realtime Database
// URL so private rooms work against the staging project only. scoresInDatabase: false keeps account scores out of
// that database: on staging they go through the score API to Firestore.
const stagingWebConfigPath = path.join(ROOT, 'infra', 'firebase-web-staging.json');
const stagingWebConfig = fs.existsSync(stagingWebConfigPath) ? JSON.parse(fs.readFileSync(stagingWebConfigPath, 'utf8')) : {};
const stagingFirebase = { ...stagingWebConfig, databaseURL: STAGING_DB_URL, scoresInDatabase: false };
const firebaseChanged = edit('entendre/firebase-config.js', (s) =>
  s.replace(/window\.ENTENDRE_FIREBASE = \{[\s\S]*?\};/, 'window.ENTENDRE_FIREBASE = ' + JSON.stringify(stagingFirebase) + '; // staging project only'));
const remoteChanged = edit('entendre/remote.js', (s) =>
  s.split(PROD_SHEET).join(STAGING_SHEET).split(PROD_ARCHIVE).join(STAGING_ARCHIVE)
    .replace("wordsApi: ''", "wordsApi: '/api/words'")
    .replace("wordsPointer: ''", "wordsPointer: '/dict/words.meta.json'")
    .replace("archiveApi: ''", "archiveApi: '/api/archive'"));
{
  const built = fs.readFileSync(path.join(OUT, 'entendre', 'remote.js'), 'utf8');
  if (!built.includes("wordsApi: '/api/words'") || !built.includes("archiveApi: '/api/archive'")
    || !built.includes("wordsPointer: '/dict/words.meta.json'")) {
    throw new Error('staging build did not set the word and archive APIs');
  }
}

// Links to the production site (back buttons, share links, page links) point at staging instead.
let linksRepointed = 0;
eachSiteFile(OUT, (p) => {
  const before = fs.readFileSync(p, 'utf8');
  let after = before;
  for (const origin of PROD_ORIGINS) after = after.split(origin).join(STAGING_ORIGIN);
  after = after.split(STAGING_ORIGIN + '/entendre/').join(STAGING_ORIGIN + '/archive/entendre/');
  if (after !== before) { fs.writeFileSync(p, after); linksRepointed++; }
});

// Guard: fail the build if any production identifier or production link survived.
const leftovers = [];
eachSiteFile(OUT, (p) => {
  const s = fs.readFileSync(p, 'utf8');
  if (s.includes(PROD_SHEET) || s.includes(PROD_ARCHIVE) || s.includes('script.google.com/macros/s/AKfycbyi7')
    || s.includes('entendre-cbf01') || s.includes('AIzaSyBZnIrwXTg7mcRBxwngL3YTa9gRjaBXmfc')
    || PROD_ORIGINS.some((o) => s.includes(o))) leftovers.push(p);
});
if (leftovers.length) throw new Error('Production identifier left in: ' + leftovers.join(', '));

// Hosting rewrites cannot copy a captured path onto another folder, so /archive/entendre/style.css
// does not become /entendre/style.css. Publish the finished Entendre files at the archive path.
// Relative CSS and JS on /archive/entendre/ then resolve as real static files.
const archiveEntendreDir = path.join(OUT, 'archive', 'entendre');
copyDir(path.join(OUT, 'entendre'), archiveEntendreDir);
for (const file of ['index.html', 'style.css', 'app.js', 'scoring.js', 'words.js', 'puzzles.js', 'remote.js',
  'review-queue.js', 'appcheck.js', 'share.js', 'rooms-logic.js', 'firebase-config.js', 'account.js', 'rooms.js']) {
  if (!fs.existsSync(path.join(archiveEntendreDir, file))) {
    throw new Error('staging build did not publish archive Entendre file ' + file);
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
    throw new Error('staging archive Entendre page is missing archive asset paths or Play today');
  }
  if (archiveGame.includes('src="app.js"') || archiveGame.includes('href="style.css"')) {
    throw new Error('staging archive Entendre page still has relative asset paths');
  }
}

publishArchiveGame('gallery', ['index.html', 'style.css', 'app.js', 'scoring.js', 'puzzles.js', 'puzzles.json',
  'daily.js', 'image-library.js']);
publishArchiveGame('which-first', ['index.html', 'style.css', 'app.js', 'scoring.js', 'puzzles.js', 'puzzles.json',
  'daily.js']);

console.log(JSON.stringify({ built: OUT, reviewEndpointSet: reviewChanged, firebaseConfigRemoved: firebaseChanged,
  sheetsRepointed: remoteChanged, roomDatabase: STAGING_DB_URL, prodLinksRepointed: linksRepointed, appCheckAdded,
  homeAppCheckAdded, leaderboardAppCheckAdded, archiveAppCheckAdded, staircaseAppCheckAdded, galleryAppCheckAdded, whichFirstAppCheckAdded,
  wordChainAppCheckAdded, madeHereAppCheckAdded, madeHereHomeAdded, madeHereBoardAdded }));
