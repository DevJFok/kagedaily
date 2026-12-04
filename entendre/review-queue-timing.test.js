// Run: node review-queue-timing.test.js
const assert = require('assert');
const { createQueue } = require('./review-queue.js');

function memoryStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
const now = () => Date.UTC(2026, 11, 3, 12, 0, 0);

// Fake timers: schedule() records a callback; the test runs it by hand.
function fakeTimers() {
  const timers = [];
  return {
    timers,
    schedule(fn, ms) { const t = { fn, ms, live: true }; timers.push(t); return t; },
    cancel(t) { t.live = false; },
    fire() { const t = timers.filter(x => x.live).pop(); if (t) { t.live = false; t.fn(); } return !!t; },
  };
}

(async () => {
  // A rejected word waits for the pause, then goes out.
  {
    const sent = []; const ft = fakeTimers();
    const q = createQueue({ endpoint: 'x', batchSize: 50, dailyCap: 50, storage: memoryStorage(), now, flushDelayMs: 2000,
      schedule: ft.schedule, cancel: ft.cancel, fetch: (u, init) => { sent.push(JSON.parse(init.body)); return Promise.resolve({ status: 200 }); } });
    q.add('zebra', 'color,animal');
    assert.equal(sent.length, 0, 'not sent immediately');
    assert.equal(ft.timers[0].ms, 2000);
    ft.fire(); await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 1); assert.equal(sent[0].words.length, 1);
  }

  // Words added within the pause share one request; the timer restarts on each word.
  {
    const sent = []; const ft = fakeTimers();
    const q = createQueue({ endpoint: 'x', batchSize: 50, dailyCap: 50, storage: memoryStorage(), now,
      schedule: ft.schedule, cancel: ft.cancel, fetch: (u, init) => { sent.push(JSON.parse(init.body)); return Promise.resolve({ status: 200 }); } });
    q.add('zebra', 'color,animal'); q.add('lemon', 'color,animal'); q.add('tiger', 'color,animal');
    assert.equal(ft.timers.filter(t => t.live).length, 1, 'only one timer is live');
    ft.fire(); await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 1); assert.equal(sent[0].words.length, 3);
  }

  // A 429 from the server keeps the words for the next flush.
  {
    let attempts = 0; const sent = []; const ft = fakeTimers();
    const q = createQueue({ endpoint: 'x', batchSize: 50, dailyCap: 50, storage: memoryStorage(), now,
      schedule: ft.schedule, cancel: ft.cancel,
      fetch: (u, init) => { attempts++; sent.push(JSON.parse(init.body)); return Promise.resolve({ status: attempts === 1 ? 429 : 200 }); } });
    q.add('zebra', 'color,animal');
    await q.flush(); await new Promise(r => setImmediate(r));
    assert.equal(q.pendingCount(), 1, 'kept after 429');
    await q.flush(); await new Promise(r => setImmediate(r));
    assert.equal(q.pendingCount(), 0, 'sent on retry');
    assert.equal(sent[1].words[0].word, 'zebra');
  }

  // A network failure keeps the words too.
  {
    const ft = fakeTimers();
    const q = createQueue({ endpoint: 'x', batchSize: 50, dailyCap: 50, storage: memoryStorage(), now,
      schedule: ft.schedule, cancel: ft.cancel, fetch: () => Promise.reject(new Error('offline')) });
    q.add('zebra', 'color,animal');
    await q.flush(); await new Promise(r => setImmediate(r));
    assert.equal(q.pendingCount(), 1, 'kept after network failure');
  }

  console.log('review-queue timing tests passed');
})().catch(e => { console.error(e); process.exit(1); });
