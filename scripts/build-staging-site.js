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
for (const f of ['index.html', 'leaderboard.html', 'about.html', 'privacy.html', 'contact.html', 'feedback.html', 'CNAME']) {
  if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
}
copyDir(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));
copyDir(path.join(ROOT, 'guides'), path.join(OUT, 'guides'));
copyDir(path.join(ROOT, 'recaps'), path.join(OUT, 'recaps'));
copyDir(path.join(ROOT, 'entendre'), path.join(OUT, 'entendre'));
copyDir(path.join(ROOT, 'archive'), path.join(OUT, 'archive'));
copyDir(path.join(ROOT, 'staircase'), path.join(OUT, 'staircase'));
copyDir(path.join(ROOT, 'gallery'), path.join(OUT, 'gallery'));
copyDir(path.join(ROOT, 'which-first'), path.join(OUT, 'which-first'));
copyDir(path.join(ROOT, 'word-chain'), path.join(OUT, 'word-chain'));
copyDir(path.join(ROOT, 'madehere'), path.join(OUT, 'madehere'));
// The answers are never published; the page asks the server one pin at a time.
fs.rmSync(path.join(OUT, 'madehere', 'products.json'), { force: true });
copyDir(path.join(ROOT, 'orderup'), path.join(OUT, 'orderup'));
copyDir(path.join(ROOT, 'stock'), path.join(OUT, 'stock'));
copyDir(path.join(ROOT, 'breach'), path.join(OUT, 'breach')); // staging only
// Testing only: staging lets a day be replayed. The live build keeps one round a day.
for (const f of ['staircase/app.js', 'word-chain/app.js']) {
  edit(f, (s) => mustReplace(s, 'var ALLOW_REPLAY = false;', 'var ALLOW_REPLAY = true;', 'replay on for staging in ' + f));
}
// Staging-only review page for admins. It is not part of production and is marked noindex in its own source.
fs.mkdirSync(path.join(OUT, 'admin'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'staging-admin', 'index.html'), path.join(OUT, 'admin', 'index.html'));
fs.copyFileSync(path.join(ROOT, 'staging-admin', 'breach.html'), path.join(OUT, 'admin', 'breach.html'));
fs.rmSync(path.join(OUT, 'CNAME'), { force: true }); // staging is not a custom domain build

for (const f of ['index.html', 'leaderboard.html', 'about.html', 'privacy.html', 'contact.html', 'feedback.html', 'archive/index.html', 'entendre/index.html', 'staircase/index.html', 'gallery/index.html', 'which-first/index.html', 'word-chain/index.html', 'madehere/index.html', 'orderup/index.html', 'stock/index.html', 'breach/index.html', 'guides/index.html', 'guides/staircase.html', 'guides/word-chain.html', 'guides/madehere.html', 'guides/orderup.html', 'recaps/index.html', 'recaps/week-of-27-december.html']) edit(f, htmlStaging);
require('fs').writeFileSync(path.join(OUT, 'assets', 'games.js'), require('./build-games').text());

fs.rmSync(path.join(OUT, 'entendre', 'ads.js'), { force: true });

// App Check, game page: the token wrapper loads before review-queue.js; the App Check library loads after account.js.
fs.copyFileSync(path.join(ROOT, 'staging-extras', 'appcheck.js'), path.join(OUT, 'assets', 'appcheck.js'));
const appCheckAdded = edit('entendre/index.html', (s) => {
  const queueTag = '<script src="review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag)) throw new Error('staging build could not find review-queue.js in entendre/index.html');
  if (!s.includes(accountTag)) throw new Error('staging build could not find account.js in entendre/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const staircaseAppCheckAdded = edit('staircase/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('staging build could not place App Check in staircase/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const galleryAppCheckAdded = edit('gallery/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('staging build could not place App Check in gallery/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const whichFirstAppCheckAdded = edit('which-first/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('staging build could not place App Check in which-first/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const wordChainAppCheckAdded = edit('word-chain/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('staging build could not place App Check in word-chain/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const madeHereAppCheckAdded = edit('madehere/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('staging build could not place App Check in madehere/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
for (const page of ['orderup/index.html', 'stock/index.html', 'breach/index.html']) edit(page, (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  return mustReplace(mustReplace(s, queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag, 'place App Check in ' + page),
    accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>', 'place the App Check library in ' + page);
});
// App Check, homepage + leaderboard: the library and appcheck.js load after account.js, so /api/my-scores and /api/profile carry the token.
function addHomeAppCheck(file) {
  return edit(file, (s) => {
    const accountTag = '<script src="assets/account.js"></script>';
    if (!s.includes(accountTag)) throw new Error('staging build could not find assets/account.js in ' + file);
    return s.replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>\n<script src="assets/appcheck.js"></script>');
  });
}
const homeAppCheckAdded = addHomeAppCheck('index.html');
const leaderboardAppCheckAdded = addHomeAppCheck('leaderboard.html');
addHomeAppCheck('feedback.html');
['about.html', 'privacy.html', 'contact.html'].forEach(addHomeAppCheck);
const archiveAppCheckAdded = edit('archive/index.html', (s) => {
  const accountTag = '<script src="/assets/account.js"></script>';
  if (!s.includes(accountTag)) throw new Error('staging build could not find /assets/account.js in archive/index.html');
  return s.replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>\n<script src="/assets/appcheck.js"></script>');
});

const reviewChanged = edit('entendre/review-queue.js', (s) =>
  s.replace(/var CONFIG = \{[^}]*\};/, "var CONFIG = { endpoint: '/api/submit-words', scoreEndpoint: '/api/score', statsEndpoint: '/api/stats', staircaseWordEndpoint: '/api/staircase-word', staircasePopularityEndpoint: '/api/staircase-popularity', archivePost: false, statsEnabled: true, batchSize: 50, dailyCap: 200 };"));
// Staging web app config (public identifiers) from infra/firebase-web-staging.json, plus the staging Realtime Database
// URL so private rooms work against the staging project only. scoresInDatabase: false keeps account scores out of
// that database: on staging they go through the score API to Firestore.
const stagingWebConfigPath = path.join(ROOT, 'infra', 'firebase-web-staging.json');
const stagingWebConfig = fs.existsSync(stagingWebConfigPath) ? JSON.parse(fs.readFileSync(stagingWebConfigPath, 'utf8')) : {};
const stagingFirebase = { ...stagingWebConfig, databaseURL: STAGING_DB_URL, scoresInDatabase: false };
const firebaseChanged = edit('assets/firebase-config.js', (s) =>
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

// These three moved from entendre/ to assets/. A copy stays at the old address for one release, so pages a
// browser has cached still work.
for (const f of ['firebase-config.js', 'account.js', 'appcheck.js']) fs.copyFileSync(path.join(OUT, 'assets', f), path.join(OUT, 'entendre', f));

// Links to the production site (back buttons, share links, page links) point at staging instead.
let linksRepointed = 0;
eachSiteFile(OUT, (p) => {
  const before = fs.readFileSync(p, 'utf8');
  let after = before;
  for (const origin of PROD_ORIGINS) after = after.split(origin).join(STAGING_ORIGIN);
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


console.log(JSON.stringify({ built: OUT, reviewEndpointSet: reviewChanged, firebaseConfigRemoved: firebaseChanged,
  sheetsRepointed: remoteChanged, roomDatabase: STAGING_DB_URL, prodLinksRepointed: linksRepointed, appCheckAdded,
  homeAppCheckAdded, leaderboardAppCheckAdded, archiveAppCheckAdded, staircaseAppCheckAdded, galleryAppCheckAdded, whichFirstAppCheckAdded,
  wordChainAppCheckAdded, madeHereAppCheckAdded }));
