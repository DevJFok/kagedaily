// Test robot. Opens the real site in a headless browser, passes App Check with a Firebase debug token, and checks
// the games. On staging it plays each game through. On production it only loads pages, so nothing reaches the board.
//
//   TARGET=staging|prod  APPCHECK_DEBUG_TOKEN=...  node scripts/smoke/smoke.js
//
// BASE=http://localhost:1234 points it at a local copy instead. The token is never printed or saved.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const TARGET = process.env.TARGET === 'prod' ? 'prod' : 'staging';
const BASE = process.env.BASE || (TARGET === 'prod' ? 'https://kagedaily.com' : 'https://staging.kagedaily.com');
// PLAY_LIVE=1 plays the chosen games on production, only when the owner asks (it puts a score on the live board).
const PLAY = TARGET === 'staging' || (process.env.PLAY_LIVE === '1' && !!process.env.GAMES);
const TOKEN = process.env.APPCHECK_DEBUG_TOKEN || '';
const OUT = process.env.OUT || 'smoke-shots';
const ONLY = (process.env.GAMES || '').split(',').filter(Boolean);
const host = new URL(BASE).hostname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => (TOKEN ? String(s).split(TOKEN).join('***') : String(s)).replace(/\s+/g, ' ').slice(0, 300);

const seen = (p, sel) => p.locator(sel).first().isVisible();
const need = (p, sel, ms = 20000) => p.locator(sel).first().waitFor({ state: 'visible', timeout: ms });

const expect = (ok, what) => { if (!ok) throw new Error(what); };

// Nothing may run off the side of the narrowest phone.
async function narrow(p) {
  await p.setViewportSize({ width: 320, height: 568 });
  await sleep(800);
  const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over <= 1, 'the page is ' + over + 'px too wide on a 320px phone');
}

// The server works the score out from what was played, so check that it took it.
async function scoreSaved(p) {
  await p.waitForFunction(() => { const n = document.querySelector('#saveNote'); return n && n.textContent && !/Saving/.test(n.textContent); }, null, { timeout: 20000 });
  const note = await p.locator('#saveNote').innerText();
  expect(/Score saved/.test(note), 'the score did not save: ' + note);
}

// A start or results popup has to fit a small phone without scrolling.
async function fits(p, sel, what) {
  const size = p.viewportSize();
  await p.setViewportSize({ width: 375, height: 667 });
  await sleep(800);
  const over = await p.locator(sel).first().evaluate((n) => n.scrollHeight - n.clientHeight);
  await p.screenshot({ path: path.join(OUT, what.replace(/\W+/g, '-') + '.png') }).catch(() => {});
  await p.setViewportSize(size);
  expect(over <= 1, what + ' scrolls by ' + over + 'px');
}

// Staircase and Word Chain: start, try one word, finish early.
async function wordGame(p) {
  await need(p, '#startBtn');
  if (!PLAY) return;
  await fits(p, '.kd-start', 'start popup');
  await p.click('#startBtn');
  await need(p, '#input');
  // Break it: junk is refused, a reload does not restart the round, and a second tab closes when this one finishes.
  for (const junk of ['12345', '<img src=x>', 'a'.repeat(200)]) {
    await p.fill('#input', junk);
    await p.press('#input', 'Enter');
    await sleep(600);
  }
  expect((await p.locator('#score').innerText()).replace(/\D/g, '') === '0', 'junk input scored points');
  await p.reload();
  await need(p, '#input');
  expect(!(await seen(p, '#startBtn')), 'a reload offered a fresh start mid-round');
  const other = await p.context().newPage();
  await other.goto(p.url(), { waitUntil: 'load' });
  await need(other, '#input');
  await p.fill('#input', 'apple');
  await p.click('#enter');
  await sleep(1000);
  await p.click((await seen(p, '#finish')) ? '#finish' : '#kdFinish');
  await need(p, '#end');
  await scoreSaved(p);
  await sleep(2000);
  await fits(p, '#end .card', 'results popup');
  await sleep(500);
  expect(await other.locator('#input').isDisabled(), 'a second tab could still play after the round finished');
  await other.close();
  await p.reload();
  await sleep(3000);
  expect(await p.locator('#input').isDisabled(), 'a finished round could be played again after a reload');
}

async function madeHere(p) {
  await need(p, '#playDaily');
  if (!PLAY) return;
  await p.click('#playDaily');
  // The game opens once the day's products have arrived, which can be slow on a cold server.
  await p.locator('#start').waitFor({ state: 'hidden', timeout: 45000 });
  for (let round = 0; round < 5; round++) {
    await need(p, '#lockBtn');
    await sleep(1500);
    expect(await p.locator('#lockBtn').isDisabled(), 'Lock in was live before a pin was placed');
    const box = await p.locator('#globeWrap').boundingBox();
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await p.locator('#lockBtn:not([disabled])').waitFor({ timeout: 10000 });
    await p.click('#lockBtn');
    await need(p, '#revealClose');
    await p.click('#revealClose');
    if (round < 4) await p.click('#nextBtn');
    else if (await seen(p, '#nextBtn')) await p.click('#nextBtn');
  }
  await need(p, '#end');
  await scoreSaved(p);
  await sleep(2000);
  await fits(p, '#end .card', 'results popup');
  await p.reload();
  await need(p, '#playDaily');
  await sleep(1500);
  await p.click('#playDaily');
  await sleep(1500);
  expect(await seen(p, '#end'), 'a finished day could be played again');
}

// Drops every block where it starts; a mistake ends that topic, which is fine here.
async function orderUp(p) {
  await need(p, '#active');
  if (await seen(p, '#startBtn')) await p.click('#startBtn');
  if (!PLAY) return;
  for (let i = 0; i < 90; i++) {
    if (await seen(p, '#nextTopicBtn')) await p.click('#nextTopicBtn');
    else if (await seen(p, '#shareBtn')) {
      await sleep(8000);
      await fits(p, '#result', 'results popup');
      const text = (await p.locator('body').innerText()).split('\n').filter((l) => /beat|other (score|player)|saved|points/i.test(l));
      console.log('::notice title=' + TARGET + ' orderup results::' + clean(text.join(' | ')));
      return;
    }
    else if (await seen(p, '#resultsBtn')) await p.click('#resultsBtn');
    else if ((await seen(p, '#placeBtn')) && (await p.locator('#placeBtn').isEnabled())) await p.click('#placeBtn');
    await sleep(1500);
  }
  throw new Error('the day never finished');
}

async function breach(p) {
  // Breach is in the password-protected Archive; let the robot past that soft lock.
  await p.evaluate((hash) => localStorage.setItem('kd_archive_ok', hash), '341b5ac6691b9ea4f59f8803c434139e894f5e14347f4959fe97d7ad16f7f7f9');
  await p.goto(BASE + '/breach/', { waitUntil: 'load', timeout: 45000 });
  // With no day loaded in the admin page there is nothing to play.
  await need(p, '#crack:not([hidden]), #play:not([hidden]), #done:not([hidden]), h1:has-text("No target today")');
  if (!PLAY || (await p.locator('h1').innerText()).includes('No target today')) return;
  // Round 1: six fixed guesses in the right shape (one could even be right).
  for (let i = 0; i < 6 && (await seen(p, '#crack')); i++) {
    const before = await p.locator('#marks li').count();
    await p.fill('#guess', ['ZEBRA10!', 'MANGO25#', 'RIVER40$', 'CLOUD55?', 'PIANO70*', 'TIGER85@'][i]);
    await p.click('#guessBtn');
    await p.waitForFunction((n) => document.querySelectorAll('#marks li').length > n || document.querySelector('#crack').hidden, before, { timeout: 20000 });
  }
  // Round 2: fill the four slots and lock.
  if (await seen(p, '#play')) {
    await p.locator('.tray.word .chip').nth(1).click();
    await p.locator('.tray.number .chip').nth(2).click();
    await p.locator('.tray.symbol .chip').nth(3).click();
    await p.locator('.tray.symbol .chip').nth(4).click();
    await p.click('#lockBtn');
    await need(p, '#replay[open]');
    await sleep(4200);
    await p.click('#replayBtn');
  }
  await need(p, '#done');
  await p.reload();
  await need(p, '#done');
}

// Plays a room round to its end.
async function finishRoomRound(game, page) {
  await page.bringToFront();
  if (game === 'word-chain' || game === 'staircase') {
    await need(page, '#finish:visible, #kdFinish:visible');
    const finish = (await seen(page, '#finish')) ? '#finish' : '#kdFinish';
    await page.click(finish);
    try { await need(page, '#roomResults', 8000); }
    catch (e) { await page.click(finish, { timeout: 3000 }).catch(() => {}); }
  }
  if (game === 'orderup') {
    for (let k = 0; k < 90 && !(await seen(page, '#roomResults')); k++) {
      if (await seen(page, '#resultsBtn')) await page.click('#resultsBtn');
      else if ((await seen(page, '#placeBtn')) && (await page.locator('#placeBtn').isEnabled())) await page.click('#placeBtn');
      await sleep(900);
    }
  }
  if (game === 'madehere') {
    for (let round = 0; round < 5; round++) {
      await need(page, '#lockBtn');
      await sleep(1500);
      const box = await page.locator('#globeWrap').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.locator('#lockBtn:not([disabled])').waitFor({ timeout: 10000 });
      await page.click('#lockBtn');
      await need(page, '#revealClose');
      await page.click('#revealClose');
      if (round < 4) await page.click('#nextBtn');
      else if (await seen(page, '#nextBtn')) await page.click('#nextBtn');
    }
  }
}

// Two players on separate browser profiles: the host makes a room, the guest joins by number, both play, then
// the host starts another game in the same room. Room rounds never post to the leaderboard.
async function rooms(p) {
  if (!PLAY) return;
  const guestContext = await p.context().browser().newContext({ viewport: { width: 390, height: 844 } });
  await withToken(guestContext);
  const guest = await guestContext.newPage();
  const failed = [];
  try {
    const games = [['word-chain', '#input'], ['madehere', '#lockBtn'], ['staircase', '#input'], ['orderup', '#placeBtn']];
    for (const [game, live] of games) {
      let step = 'open';
      try {
        await p.bringToFront();
        await p.goto(BASE + '/' + game + '/', { waitUntil: 'load', timeout: 45000 });
        await sleep(6000);
        // Once today's round is played, the room button is on the results popup instead of the start popup.
        if (await seen(p, '#privateRoom')) await p.click('#privateRoom');
        else {
          if (!(await seen(p, '#privateRoomEnd'))) await p.locator('#reopen:visible, #playDaily:visible').first().click();
          await p.click('#privateRoomEnd');
        }
        await need(p, '#roomCreate');
        await p.click('#roomCreate');
        await p.fill('#roomName', 'Robot');
        await p.click('#roomFormGo');
        await need(p, '#lobbyCode', 45000);
        const code = (await p.locator('#lobbyCode').innerText()).trim();
        await guest.bringToFront();
        await guest.goto(BASE + '/' + game + '/?room=' + code, { waitUntil: 'load', timeout: 45000 });
        await need(guest, '#roomName', 45000);
        await guest.fill('#roomName', 'Robot Two');
        await guest.click('#roomFormGo');
        await need(guest, '#lobbyCode');
        for (let again = 0; again < 2; again++) {
          await p.bringToFront();
          await p.locator('#lobbyStart:not([disabled])').waitFor({ timeout: 20000 });
          step = 'start';
          await p.click('#lobbyStart');
          // The board is already drawn behind the lobby, so wait for the lobby to close first.
          for (const page of [p, guest]) {
            await page.locator('#lobby').waitFor({ state: 'hidden', timeout: 30000 });
            await need(page, live, 45000);
          }
          await sleep(2000);
          await p.screenshot({ path: path.join(OUT, 'room-' + game + '-play.png') });
          step = 'host finish';
          await finishRoomRound(game, p);
          step = 'guest finish';
          await finishRoomRound(game, guest);
          step = 'results';
          await p.bringToFront();
          await need(p, '#roomAgain:not([disabled])', 60000);
          const board = await p.locator('#roomRank').innerText();
          expect(board.includes('\u{1F451}'), 'no crown on the room results: ' + board);
          await p.screenshot({ path: path.join(OUT, 'room-' + game + '-results.png') });
          // Friends: asked on one side, accepted on the other. Staging only until it is released.
          if (TARGET === 'staging' && game === 'word-chain' && !again) {
            step = 'friend request';
            await p.locator('#roomRank .room-friend-btn', { hasText: 'Add friend' }).click();
            await guest.bringToFront();
            await guest.locator('.room-friend-ask button', { hasText: 'Accept' }).click({ timeout: 30000 });
            await sleep(3000);
            const mine = await p.evaluate(async () => {
              const token = await window.firebase.auth().currentUser.getIdToken();
              return (await fetch('/api/friends', { headers: { Authorization: 'Bearer ' + token } })).json();
            });
            expect((mine.people || []).some((x) => !x.me), 'accepting a friend request did not add a friend');
            await p.bringToFront();
          }
          if (!again) {
            await p.click('#roomAgain');
            for (const page of [p, guest]) await need(page, '#lobby', 20000);
          }
        }
        await guest.click('#roomResultsLeave');
        await p.click('#roomResultsLeave');
        console.log('::notice title=' + TARGET + ' ' + game + ' room::two games played in one room OK');
      } catch (e) {
        const note = await p.locator('#roomFormErr').textContent().catch(() => '');
        failed.push(game + ' room at ' + step + ': ' + e.message.split('\n').slice(0, 12).join(' ') + ' ' + (note || ''));
        console.log('::error title=' + TARGET + ' ' + game + ' room::' + clean(failed[failed.length - 1]));
      }
    }
  } finally {
    await guestContext.close();
  }
  expect(!failed.length, failed.join(' | '));
}

// A first visit opens the short How to play; the full guide's arrows move through its pages.
async function tutorial(p) {
  if (TARGET !== 'staging') return;
  const context = await p.context().browser().newContext({ viewport: { width: 375, height: 667 } });
  await withToken(context, true);
  try {
    for (const game of ['word-chain', 'staircase', 'madehere', 'orderup']) {
      const page = await context.newPage();
      await page.goto(BASE + '/' + game + '/', { waitUntil: 'load', timeout: 45000 });
      // A first visit gets one short page with a Play button; the full guide stays in the menu.
      await need(page, '#howto-intro[open]');
      await page.click('#howto-intro form button');
      expect(!(await seen(page, '#howto-intro')), game + ' short How to play did not close');
      await page.evaluate(() => document.getElementById('howto').showModal());
      await need(page, '#howto[open]');
      let pages = 1;
      while (await page.locator('#howto [aria-label="Next page"]').isEnabled()) {
        await page.click('#howto [aria-label="Next page"]');
        pages++;
        expect(pages < 10, game + ' tutorial never reaches its last page');
      }
      expect(pages >= 2, game + ' tutorial has only ' + pages + ' pages');
      const broken = await page.locator('#howto img').evaluateAll((all) => Promise.all(all.map((i) => fetch(i.src).then((r) => !r.ok))));
      expect(!broken.includes(true), game + ' tutorial picture is missing');
      await page.click('#howto form button:not(.tut-practice)');
      await page.reload();
      await sleep(2000);
      expect(!(await seen(page, '#howto-intro')), game + ' tutorial opened again on a second visit');
      await page.close();
    }
  } finally {
    await context.close();
  }
}

// Practice opens for every game with its own bar, and the feedback page loads (nothing is sent).
async function practice(p) {
  if (TARGET !== 'staging') return;
  for (const game of ['staircase', 'word-chain', 'madehere', 'orderup']) {
    await p.goto(BASE + '/' + game + '/?practice=1', { waitUntil: 'load', timeout: 45000 });
    await need(p, '#kdPracticeBar');
  }
  await p.goto(BASE + '/feedback.html', { waitUntil: 'load', timeout: 45000 });
  await need(p, '#send');
}

// A whole OrderUp practice game, on either site. Practice saves nothing, so it is safe on the live one.
async function orderUpPractice(p) {
  if (!PLAY) return;
  await startPractice(p, 'orderup');
  const titles = [];
  const done = p.getByRole('button', { name: 'Reset practice' }).last();
  for (let i = 0; i < 120; i++) {
    await sleep(1500);
    const title = (await p.locator('#title').innerText()).trim();
    if (title && !/practice|loading/i.test(title) && !titles.includes(title)) titles.push(title);
    const carry = p.getByRole('button', { name: 'Continue playing' }).last();
    if (await carry.isVisible()) { await carry.click(); continue; }
    if (await done.isVisible()) {
      const text = await p.locator('dialog[open]').last().innerText();
      expect(/in practice, with/.test(text), 'practice ended without a score: ' + text);
      expect(!(await p.locator('#stack').innerText()).includes('undefined'), 'a practice block has no name or value');
      await p.screenshot({ path: path.join(OUT, 'orderup-practice-end.png') });
      console.log('::notice title=' + TARGET + ' orderup practice::' + clean(titles.join(' | ') + ' : ' + text.replace(/\n+/g, ' ')));
      return;
    }
    const tip = p.getByText('Tap anywhere to close').first();
    if (await tip.isVisible()) await tip.click();
    else if (await seen(p, '#nextTopicBtn')) await p.click('#nextTopicBtn');
    else if (await seen(p, '#resultsBtn')) await p.click('#resultsBtn');
    else if ((await seen(p, '#placeBtn')) && (await p.locator('#placeBtn').isEnabled())) await p.click('#placeBtn');
  }
  throw new Error('the practice game did not finish: ' + titles.join(' | '));
}

// The 28 Dec fixes, checked in practice rounds so nothing is saved.
const WORDS = { a: 'apple', b: 'bear', c: 'cat', d: 'dog', e: 'elephant', f: 'fish', g: 'goat', h: 'hat', i: 'ice', j: 'jam', k: 'kite', l: 'lion', m: 'moon', n: 'nose', o: 'orange', p: 'pear', q: 'queen', r: 'rabbit', s: 'snake', t: 'tiger', u: 'urn', v: 'van', w: 'wolf', x: 'xray', y: 'yellow', z: 'zoo' };
// Practice tips are "tap anywhere to close"; the other popups are dialogs.
async function closePopups(p) {
  for (let i = 0; i < 4 && (await p.getByText('Tap anywhere to close').first().isVisible()); i++) {
    await p.getByText('Tap anywhere to close').first().click();
    await sleep(600);
  }
  await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
}

async function startPractice(p, game) {
  await p.goto(BASE + '/' + game + '/?practice=1', { waitUntil: 'load', timeout: 45000 });
  await need(p, '#kdPracticeBar');
  await sleep(1500);
  const start = p.locator('#startBtn:visible, #playDaily:visible').first();
  if (await start.count()) await start.click({ timeout: 5000 }).catch(() => {});
}

async function fixes(p) {
  if (TARGET !== 'staging') return;
  await p.setViewportSize({ width: 375, height: 667 });

  await startPractice(p, 'staircase');
  // Practice reuses past days, so there may be nothing to play yet.
  if (await p.locator('#input').isVisible()) {
    await p.fill('#input', 'abcdefghij');
    await sleep(500);
    const slot = await p.locator('#stairs .slot').first().boundingBox();
    expect(Math.abs(slot.width - slot.height) <= 1.5, 'Staircase steps are not square while typing: ' + slot.width + ' x ' + slot.height);
  } else console.log('::warning title=' + TARGET + ' fixes::no Staircase practice category, so the square steps were not checked');

  await startPractice(p, 'word-chain');
  await need(p, '#input');
  for (let i = 0; i < 3; i++) {
    const letter = (await p.locator('#needLetter').innerText()).trim().toLowerCase();
    await p.fill('#input', WORDS[letter] || 'apple');
    await p.press('#input', 'Enter');
    await sleep(1500);
    await closePopups(p);
  }
  const ninja = p.locator('#chain .kd-ninja-fig');
  if (await ninja.count()) {
    const top = (await ninja.first().boundingBox()).y;
    const edge = (await p.locator('#chain').boundingBox()).y;
    expect(top >= edge - 2, 'the Word Chain ninja is cut off by ' + Math.round(edge - top) + 'px');
  }
  await closePopups(p);
  await p.locator('#finish:visible, #kdFinish:visible').first().click();
  const home = p.getByRole('button', { name: 'Back home' }).last();
  await home.waitFor({ state: 'visible', timeout: 15000 });
  await home.click();
  await need(p, '.pill');

  await startPractice(p, 'madehere');
  await need(p, '#lockBtn');
  await sleep(1500);
  const globe = await p.locator('#globeWrap').boundingBox();
  await p.mouse.click(globe.x + globe.width / 2, globe.y + globe.height / 2);
  await need(p, '.kd-kunai', 10000);
  await p.screenshot({ path: path.join(OUT, 'fix-pin.png') });

  await startPractice(p, 'orderup');
  await need(p, '#roundBars');
  await need(p, '#placeBtn');
  expect((await p.locator('.ou-round').count()) === 0, 'OrderUp shows a round popup before round 1');
  expect((await p.locator('#roundBars .ou-guess').count()) === 12, 'OrderUp does not show 12 guesses');
  expect(/Place it \+5/.test(await p.locator('#placeBtn').innerText()), 'the first guess is not worth 5');

  // The streak flame sits beside the title, not over it.
  await p.goto(BASE + '/', { waitUntil: 'load', timeout: 45000 });
  await need(p, '.pill');
  await sleep(1500);
  for (const width of [320, 375, 390]) {
    await p.setViewportSize({ width, height: 700 });
    const gap = await p.evaluate(() => {
      const pill = document.getElementById('streak-pill');
      pill.hidden = false;
      if (window.KDRewards) pill.innerHTML = window.KDRewards.flame(12, 22);
      return pill.getBoundingClientRect().left - document.querySelector('.head .brand, .site-chrome-brand').getBoundingClientRect().right;
    });
    expect(gap >= 0, 'the streak flame covers the title by ' + Math.round(-gap) + 'px at ' + width + ' wide');
  }

  // Try again only shows when today's ranking cannot load, so make that happen.
  await p.route('**/api/orderup**', (r) => r.abort());
  await p.goto(BASE + '/orderup/?practice=1', { waitUntil: 'load', timeout: 45000 });
  await need(p, '#retry', 30000);
  const colour = await p.locator('#retry').evaluate((n) => getComputedStyle(n).backgroundColor);
  expect(colour !== 'rgba(0, 0, 0, 0)', 'Try again has no button colour');
  await p.unroute('**/api/orderup**');
}

// Nothing the page can load before pinning may say where a product is made.
async function answersHidden(p) {
  const found = await p.evaluate(async () => {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
    const list = await (await fetch('/api/madehere-products?day=' + day)).text();
    const file = await fetch('products.json', { cache: 'no-store' });
    return { products: JSON.parse(list).products.length, leak: /"(locations|fact)"/.test(list), file: file.status };
  });
  expect(found.products > 0, 'no MadeHere products came back');
  expect(!found.leak, 'the MadeHere list still carries answers');
  expect(found.file === 404, 'madehere/products.json is still published (' + found.file + ')');
}

// About, Privacy and Contact, and the headers every page should carry.
async function textPages(p) {
  for (const name of ['about', 'privacy', 'contact']) {
    const res = await p.goto(BASE + '/' + name + '.html', { waitUntil: 'load', timeout: 45000 });
    const headers = res.headers();
    expect(headers['x-content-type-options'] === 'nosniff', name + ' has no nosniff header');
    expect(/frame-ancestors/.test(headers['content-security-policy'] || ''), name + ' can be framed by other sites');
    await need(p, 'h1');
    const html = await p.content();
    expect(html.includes('kagedaily.support@gmail.com'), name + ' is missing the support address');
    expect(!html.includes('hello@kagedaily.com'), name + ' still shows the old address');
    await narrow(p);
  }
}

const PAGES = [
  ['home', '', async (p) => need(p, '.pill')],
  ['staircase', 'staircase/', wordGame],
  ['word-chain', 'word-chain/', wordGame],
  ['madehere', 'madehere/', madeHere],
  ['answers', 'madehere/', answersHidden, 'staging'],
  ['pages', 'about.html', textPages, 'staging'],
  ['orderup', 'orderup/', orderUp],
  ['breach', 'breach/', breach, 'staging'],
  ['rooms', 'word-chain/', rooms],
  ['tutorial', '', tutorial],
  ['practice', '', practice],
  ['orderup-practice', 'orderup/', orderUpPractice],
  ['fixes', '', fixes, 'staging'],
  ['leaderboard', 'leaderboard.html', async (p) => need(p, '.board-card:not(.board-wait), p.board-empty')],
];

// Only our own pages get the token, never a third-party frame.
async function withToken(context, tutorial) {
  // The first-visit How to play popup would cover the buttons; one check below looks at it on purpose.
  if (!tutorial) await context.addInitScript(() => { window.__noTutorial = true; });
  // Mark the robot's rounds as test rounds, and close the top-three popup if it lands there.
  await context.addInitScript(() => {
    try { localStorage.setItem('kd_test', '1'); } catch (e) { /* no storage on this page */ }
    setInterval(() => { const box = document.querySelector('dialog.kd-podium'); if (box) box.close(); }, 250);
  });
  if (!TOKEN) return;
  await context.addInitScript(([name, token]) => {
    if (window.location.hostname === name) window.FIREBASE_APPCHECK_DEBUG_TOKEN = token;
  }, [host, TOKEN]);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await withToken(context);
  let failed = 0;
  for (const [name, url, check, only] of PAGES) {
    if ((only && only !== TARGET) || (ONLY.length && !ONLY.includes(name))) continue;
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push('page error: ' + e.message));
    page.on('response', (r) => {
      const u = new URL(r.url());
      if (u.hostname === host && u.pathname.startsWith('/api/') && r.status() >= 400) problems.push(u.pathname + ' answered ' + r.status());
      if (u.hostname === 'firebaseappcheck.googleapis.com' && r.status() >= 400) problems.push('the App Check debug token was refused (' + r.status() + ')');
    });
    try {
      await page.goto(BASE + '/' + url, { waitUntil: 'load', timeout: 45000 });
      await check(page);
      await sleep(1500);
      if (PLAY) await narrow(page);
    } catch (e) {
      problems.push(e.message.split('\n')[0]);
    }
    await page.screenshot({ path: path.join(OUT, name + '.png') }).catch(() => {});
    await page.close();
    const real = [...new Set(problems)];
    if (real.length) failed++;
    console.log(real.length ? `::error title=${TARGET} ${name}::${clean(real.join(' | '))}` : `::notice title=${TARGET} ${name}::${PLAY ? 'played' : 'loaded'} OK`);
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('::error title=robot::' + clean(e.message)); process.exit(1); });
