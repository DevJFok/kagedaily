// Builds the production site into prod-site/. Run from the repo root: node scripts/build-prod-site.js
// Same source files as staging. Differences from staging: AdSense stays, no staging banner, no noindex, links stay on
// kagedaily.com, and the Firebase, room database and App Check settings are production's.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'prod-site');
const PROD_PROJECT = 'kagedaily';
const DEFAULT_DB_URL = 'https://kagedaily-default-rtdb.firebaseio.com';
const STAGING_APP_CHECK_KEY = '6LfRAj8uAAAAAJ_1-ziGFjwrvZtHdf8Li4xU1Jmb';
const APP_CHECK_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check-compat.js';
// Anything from staging or the old Firebase project must not reach production.
const FORBIDDEN = ['swift-implement-516522-s8', '1iazJdPIEY1HSpf_B42T3hM9N1m7B0n2Dw6lwIp4ssPM',
  '1VMeVhQK16GwzaQ_x_raqZWczSsoxmfoB-3gqds3Gtzo', 'staging.kagedaily.com', 'STAGING: not the live site',
  STAGING_APP_CHECK_KEY, 'entendre-cbf01', 'AIzaSyBZnIrwXTg7mcRBxwngL3YTa9gRjaBXmfc',
  '/api/breach', '/api/admin/breach', 'data-how="breach"'];

function readJson(rel) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) throw new Error('production build needs ' + rel);
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

// Template placeholders must all be replaced with real values.
function assertFilled(rel, obj) {
  const left = Object.entries(obj).filter(([, v]) => /PASTE/i.test(String(v))).map(([k]) => k);
  if (left.length) throw new Error(rel + ' still has placeholder values for: ' + left.join(', '));
}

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

const webConfig = readJson('infra/firebase-web-prod.json');
assertFilled('infra/firebase-web-prod.json', webConfig);
if (webConfig.projectId !== PROD_PROJECT) throw new Error('infra/firebase-web-prod.json is not for project ' + PROD_PROJECT);
const appCheckConfig = readJson('infra/appcheck-prod.json');
assertFilled('infra/appcheck-prod.json', appCheckConfig);
const appCheckKey = appCheckConfig.siteKey;
if (!appCheckKey) throw new Error('infra/appcheck-prod.json has no site key');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const f of ['index.html', 'leaderboard.html', 'about.html', 'privacy.html', 'contact.html', 'feedback.html', 'ads.txt', 'sitemap.xml', 'robots.txt', 'favicon.ico']) {
  if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
}
const adsTxt = fs.readFileSync(path.join(OUT, 'ads.txt'), 'utf8').replace(/\r\n/g, '\n').trimEnd() + '\n';
if (!/^(google\.com, pub-\d+, DIRECT, f08c47fec0942fa0\n)+$/.test(adsTxt)) {
  throw new Error('production build did not copy a valid ads.txt');
}
copyDir(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));
copyDir(path.join(ROOT, 'guides'), path.join(OUT, 'guides'));
copyDir(path.join(ROOT, 'recaps'), path.join(OUT, 'recaps'));
copyDir(path.join(ROOT, 'entendre'), path.join(OUT, 'entendre'));
copyDir(path.join(ROOT, 'staircase'), path.join(OUT, 'staircase'));
copyDir(path.join(ROOT, 'gallery'), path.join(OUT, 'gallery'));
copyDir(path.join(ROOT, 'which-first'), path.join(OUT, 'which-first'));
copyDir(path.join(ROOT, 'word-chain'), path.join(OUT, 'word-chain'));
copyDir(path.join(ROOT, 'madehere'), path.join(OUT, 'madehere'));
// The answers are never published; the page asks the server one pin at a time.
fs.rmSync(path.join(OUT, 'madehere', 'products.json'), { force: true });
copyDir(path.join(ROOT, 'archive'), path.join(OUT, 'archive'));
copyDir(path.join(ROOT, 'orderup'), path.join(OUT, 'orderup'));
copyDir(path.join(ROOT, 'stock'), path.join(OUT, 'stock'));
// Same homepage, MadeHere and archive layout as staging.
// Admin review page (replaces the Apps Script review path). Only accounts with the admin claim can use it.
// The source page is labelled for staging; production gets its own labels. It stays noindex.
fs.mkdirSync(path.join(OUT, 'admin'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'staging-admin', 'index.html'), path.join(OUT, 'admin', 'index.html'));
const adminRelabelled = edit('admin/index.html', (s) => s
  .replace('<title>Kage Daily review (staging)</title>', '<title>Kage Daily review</title>')
  .replace('STAGING review page. Test data only.', 'PRODUCTION review page. Changes affect the live game.')
  .replace('This account is not an admin on the staging project.', 'This account is not an admin on the production project.'));
function mustReplace(s, from, to, label) {
  if (!s.includes(from)) throw new Error('production build could not ' + label);
  return s.replace(from, to);
}
require('fs').writeFileSync(path.join(OUT, 'assets', 'games.js'), require('./build-games').text((g) => !g.staging_only));
// Staging-only games are not copied above; this also takes their tile, help text and admin button out of shared pages.
for (const page of ['index.html', 'admin/index.html', 'archive/index.html']) edit(page, (s) =>
  s.replace(/[ \t]*(<!--|\/\*) breach:start (-->|\*\/)[\s\S]*?(<!--|\/\*) breach:end (-->|\*\/)\n?/g, ''));
// App Check for the two newer game pages.
for (const page of ['orderup/index.html', 'stock/index.html']) edit(page, (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  return mustReplace(mustReplace(s, queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag, 'place App Check in ' + page),
    accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>', 'place the App Check library in ' + page);
});

// App Check with the production key, on the game page and the homepage.
fs.writeFileSync(path.join(OUT, 'assets', 'appcheck.js'),
  fs.readFileSync(path.join(ROOT, 'staging-extras', 'appcheck.js'), 'utf8').split(STAGING_APP_CHECK_KEY).join(appCheckKey)
    .replace('Staging only.', 'Production and staging.'));
const appCheckAdded = edit('entendre/index.html', (s) => {
  const queueTag = '<script src="review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('could not place App Check in entendre/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const staircaseAppCheckAdded = edit('staircase/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('could not place App Check in staircase/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const galleryAppCheckAdded = edit('gallery/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('could not place App Check in gallery/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const whichFirstAppCheckAdded = edit('which-first/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('could not place App Check in which-first/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const wordChainAppCheckAdded = edit('word-chain/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('could not place App Check in word-chain/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
const madeHereAppCheckAdded = edit('madehere/index.html', (s) => {
  const queueTag = '<script src="../entendre/review-queue.js"></script>';
  const accountTag = '<script src="../assets/account.js"></script>';
  if (!s.includes(queueTag) || !s.includes(accountTag)) throw new Error('could not place App Check in madehere/index.html');
  return s.replace(queueTag, '<script src="../assets/appcheck.js"></script>\n' + queueTag)
    .replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>');
});
function addHomeAppCheck(file) {
  return edit(file, (s) => {
    const accountTag = '<script src="assets/account.js"></script>';
    if (!s.includes(accountTag)) throw new Error('could not place App Check in ' + file);
    return s.replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>\n<script src="assets/appcheck.js"></script>');
  });
}
const homeAppCheckAdded = addHomeAppCheck('index.html');
const leaderboardAppCheckAdded = addHomeAppCheck('leaderboard.html');
addHomeAppCheck('feedback.html');
['about.html', 'privacy.html', 'contact.html'].forEach(addHomeAppCheck);
const archiveAppCheckAdded = edit('archive/index.html', (s) => {
  const accountTag = '<script src="/assets/account.js"></script>';
  if (!s.includes(accountTag)) throw new Error('could not place App Check in archive/index.html');
  return s.replace(accountTag, accountTag + '\n<script src="' + APP_CHECK_SDK + '"></script>\n<script src="/assets/appcheck.js"></script>');
});

const reviewChanged = edit('entendre/review-queue.js', (s) =>
  s.replace(/var CONFIG = \{[^}]*\};/, "var CONFIG = { endpoint: '/api/submit-words', scoreEndpoint: '/api/score', statsEndpoint: '/api/stats', staircaseWordEndpoint: '/api/staircase-word', staircasePopularityEndpoint: '/api/staircase-popularity', archivePost: false, statsEnabled: true, batchSize: 50, dailyCap: 200 };"));
// Production web config, the production room database, and account scores through the score API (Firestore).
const prodFirebase = { ...webConfig, databaseURL: webConfig.databaseURL || DEFAULT_DB_URL, scoresInDatabase: false };
const firebaseChanged = edit('assets/firebase-config.js', (s) =>
  s.replace(/window\.ENTENDRE_FIREBASE = \{[\s\S]*?\};/, 'window.ENTENDRE_FIREBASE = ' + JSON.stringify(prodFirebase) + ';'));
const remoteChanged = edit('entendre/remote.js', (s) =>
  s.replace("wordsApi: ''", "wordsApi: '/api/words'").replace("wordsPointer: ''", "wordsPointer: '/dict/words.meta.json'").replace("archiveApi: ''", "archiveApi: '/api/archive'"));
{
  const built = fs.readFileSync(path.join(OUT, 'entendre', 'remote.js'), 'utf8');
  if (!built.includes("wordsApi: '/api/words'") || !built.includes("archiveApi: '/api/archive'")
    || !built.includes("wordsPointer: '/dict/words.meta.json'")) {
    throw new Error('production build did not set the word and archive APIs');
  }
}


// These three moved from entendre/ to assets/. A copy stays at the old address for one release, so pages a
// browser has cached still work.
for (const f of ['firebase-config.js', 'account.js', 'appcheck.js']) fs.copyFileSync(path.join(OUT, 'assets', f), path.join(OUT, 'entendre', f));

// One canonical address per page, so copies served at other addresses (kagedaily.web.app, trailing
// slashes, query strings) are not counted as duplicate pages.
const CANONICAL = {
  'index.html': '', 'leaderboard.html': 'leaderboard', 'about.html': 'about', 'privacy.html': 'privacy',
  'contact.html': 'contact', 'archive/index.html': 'archive/', 'staircase/index.html': 'staircase/',
  'word-chain/index.html': 'word-chain/', 'madehere/index.html': 'madehere/', 'entendre/index.html': 'entendre/',
  'gallery/index.html': 'gallery/', 'guides/index.html': 'guides/', 'guides/staircase.html': 'guides/staircase', 'guides/word-chain.html': 'guides/word-chain', 'guides/madehere.html': 'guides/madehere', 'guides/orderup.html': 'guides/orderup', 'recaps/index.html': 'recaps/', 'recaps/week-of-27-december.html': 'recaps/week-of-27-december', 'which-first/index.html': 'which-first/', 'orderup/index.html': 'orderup/',
};
for (const [file, url] of Object.entries(CANONICAL)) {
  edit(file, (s) => {
    if (s.includes('rel="canonical"')) return s;
    if (!s.includes('</title>')) throw new Error('could not add a canonical link to ' + file);
    return s.replace('</title>', '</title>\n<link rel="canonical" href="https://kagedaily.com/' + url + '">');
  });
}

// Guard: fail the build if anything from staging or the old Firebase project survived.
const leftovers = [];
eachSiteFile(OUT, (p) => {
  const s = fs.readFileSync(p, 'utf8');
  const hit = FORBIDDEN.find((x) => s.includes(x));
  if (hit) leftovers.push(path.relative(OUT, p) + ' (' + hit + ')');
});
if (leftovers.length) throw new Error('Staging or old identifier left in: ' + leftovers.join(', '));

console.log(JSON.stringify({ built: OUT, project: PROD_PROJECT, roomDatabase: prodFirebase.databaseURL,
  reviewEndpointSet: reviewChanged, firebaseConfigSet: firebaseChanged, apisSet: remoteChanged, appCheckAdded,
  homeAppCheckAdded, leaderboardAppCheckAdded, staircaseAppCheckAdded, galleryAppCheckAdded, whichFirstAppCheckAdded,
  wordChainAppCheckAdded, madeHereAppCheckAdded, archiveAppCheckAdded, adminRelabelled }));
