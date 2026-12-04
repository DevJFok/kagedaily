// Staging smoke test for the review flow: submitWord -> approve -> onReviewDecided -> kagedaily_words.
// Creates one test word, then deletes everything it created. Run from backend/functions with ADC set.
const admin = require('firebase-admin');

const PROJECT_ID = 'swift-implement-516522-s8';
const WORD = 'kdsmoketest';
const DEVICE = 'smoke-test-device-' + Date.now();
const URL = `https://us-central1-${PROJECT_ID}.cloudfunctions.net/submitWord`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  admin.initializeApp({ projectId: PROJECT_ID });
  const db = admin.firestore();

  // 1. Submit through the deployed function.
  const res = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device: DEVICE, words: [{ word: WORD, categories: 'animal' }] }),
  });
  const submit = { http: res.status, body: await res.json() };
  console.log('submit', JSON.stringify(submit));

  // 2. Find the pending review and mark it approved.
  const snap = await db.collection('kagedaily_reviews').where('word', '==', WORD).limit(1).get();
  if (snap.empty) throw new Error('review not written');
  const reviewRef = snap.docs[0].ref;
  await reviewRef.update({ status: 'approve', category_to_add: 'animal' });
  console.log('review approved', reviewRef.id);

  // 3. Wait for the trigger to write the word.
  let wordSnap = null;
  for (let i = 0; i < 20 && !wordSnap; i++) {
    await sleep(3000);
    const w = await db.doc(`kagedaily_words/${WORD}`).get();
    if (w.exists) wordSnap = w;
  }
  const result = wordSnap ? wordSnap.data() : null;
  console.log('word doc', JSON.stringify(result));
  const reviewAfter = (await reviewRef.get()).data();
  console.log('review after', JSON.stringify({ status: reviewAfter.status, needs_fix: reviewAfter.needs_fix ?? null }));

  // 4. Clean up everything this test created.
  await db.doc(`kagedaily_words/${WORD}`).delete();
  await reviewRef.delete();
  const caps = await db.collection('intake_caps').listDocuments();
  const device = require('crypto').createHash('sha256').update(DEVICE).digest('hex');
  for (const c of caps) if (c.id.startsWith(device)) await c.delete();
  console.log('cleaned up');

  const ok = result && result.categories === 'animal';
  console.log(ok ? 'SMOKE TEST PASSED' : 'SMOKE TEST FAILED');
  process.exit(ok ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
