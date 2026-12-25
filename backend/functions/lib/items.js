// The shared item format (plan step 3): one record per playable thing, for every game.
//   kagedaily_items/{game}_{id}  game, id, title, status (draft|approved|retired), data{}, media_ids[],
//                                updated_at, updated_by, approved_at, approved_by
//   kagedaily_media/{id}         the licence records from data/media.json
// These are copies. The games still read their old collections, which are never changed from here.
const media = require('./media');

const ITEMS = 'kagedaily_items';
const MEDIA = 'kagedaily_media';

const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x));

const mediaId = (key) => key.replace(/\//g, '_');

function productItem(p, records = media.records) {
  const m = records[p.id];
  const ours = m && m.for === (p.image || '') && media.complete(m);
  // A removed photo means the product is played without one.
  const removed = !!(m && m.removed && m.for === (p.image || ''));
  const data = { ...p };
  if (removed) { delete data.image; delete data.image_credit; delete data.image_page; }
  return {
    game: 'madehere', id: p.id, title: p.name, data,
    media_ids: ours ? [p.id] : [],
    // Approved means any photo has a complete licence record.
    status: !data.image || ours ? 'approved' : 'draft',
  };
}

function topicItem(t) {
  const { id, updated_at, ...data } = t;
  return { game: 'orderup', id, title: t.title, data, media_ids: [], status: t.status === 'approved' ? 'approved' : 'draft' };
}

// Writes only what differs. With `full`, items no longer in the list are marked retired.
async function syncItems(db, game, list, { by = 'sync', full = false, now = new Date() } = {}) {
  const col = db.collection(ITEMS);
  const old = new Map();
  if (full) {
    (await col.where('game', '==', game).get()).docs.forEach((d) => old.set(d.id, d.data()));
  } else {
    await Promise.all(list.map(async (item) => {
      const snap = await col.doc(`${game}_${item.id}`).get();
      if (snap.exists) old.set(`${game}_${item.id}`, snap.data());
    }));
  }
  const writes = [];
  const seen = new Set();
  list.forEach((item) => {
    const key = `${game}_${item.id}`;
    seen.add(key);
    const was = old.get(key);
    const same = was && ['title', 'status', 'data', 'media_ids'].every((f) => stable(was[f]) === stable(item[f]));
    if (same) return;
    const approved = item.status === 'approved';
    const kept = was && was.status === 'approved';
    writes.push([key, {
      ...item, updated_at: now, updated_by: by,
      approved_at: approved ? (kept ? was.approved_at : now) : null,
      approved_by: approved ? (kept ? was.approved_by : by) : null,
    }]);
  });
  if (full) {
    old.forEach((was, key) => {
      if (!seen.has(key) && was.status !== 'retired') writes.push([key, { ...was, status: 'retired', updated_at: now, updated_by: by }]);
    });
  }
  await Promise.all(writes.map(([key, doc]) => col.doc(key).set(doc)));
  return writes.length;
}

async function syncMedia(db, records = media.records) {
  const col = db.collection(MEDIA);
  const old = new Map((await col.get()).docs.map((d) => [d.id, d.data()]));
  const changed = Object.entries(records).filter(([key, m]) => stable(old.get(mediaId(key))) !== stable(m));
  await Promise.all(changed.map(([key, m]) => col.doc(mediaId(key)).set(m)));
  return changed.length;
}

module.exports = { ITEMS, MEDIA, productItem, topicItem, syncItems, syncMedia };
