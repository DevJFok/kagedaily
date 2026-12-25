// Our own copies of MadeHere product photos, so the game doesn't depend on another site staying up.
//   kagedaily_madehere_photos/{id}        the picture (base64) and its credit
//   kagedaily_madehere_photo_index/all    { id: { v, for, credit, page } }, read with the catalog
// A copy stands in for the photo address it was made for: change the address and the copy is no longer used.
const PHOTOS = 'kagedaily_madehere_photos';
const INDEX = 'kagedaily_madehere_photo_index/all';
const MAX_BYTES = 600 * 1024; // a Firestore document holds 1 MB, and base64 adds a third
const WIKIMEDIA = /^https:\/\/(commons|upload|thumb)\.wikimedia\.org\//;

// Trust the bytes, not the label they came with.
function imageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return '';
}

const path = (id, v) => `/api/madehere-products?photo=${encodeURIComponent(id)}&v=${v}`;

function applyPhotos(products, index) {
  return (products || []).map((p) => {
    const own = index && index[p.id];
    if (!own || own.for !== (p.image || '')) return p;
    const out = { ...p, image: path(p.id, own.v), image_credit: own.credit };
    if (own.page) out.image_page = own.page;
    else delete out.image_page;
    return out;
  });
}

// For the admin list: which products already have a copy in use.
function markPhotos(products, index) {
  return (products || []).map((p) => {
    const own = index && index[p.id];
    return own && own.for === (p.image || '') ? { ...p, own_photo: path(p.id, own.v) } : p;
  });
}

async function readIndex(db) {
  const snap = await db.doc(INDEX).get();
  return snap.exists ? snap.data() : {};
}

async function readPhoto(db, id) {
  const snap = await db.doc(`${PHOTOS}/${id}`).get();
  return snap.exists ? snap.data() : null;
}

async function savePhoto(db, product, buf, { credit, page }, uid) {
  const type = imageType(buf);
  if (!type) return { ok: false, error: 'the file must be a JPEG, PNG or WebP picture' };
  if (buf.length > MAX_BYTES) return { ok: false, error: 'the picture is too large (600 KB at most)' };
  const text = String(credit || '').trim();
  if (!text) return { ok: false, error: 'add the photo credit (author and licence)' };
  const link = String(page || '').trim();
  const meta = {
    v: Date.now(), for: product.image || '', credit: text.slice(0, 160),
    page: link.startsWith('https://') && link.length <= 600 ? link : '',
  };
  await db.doc(`${PHOTOS}/${product.id}`).set({ ...meta, type, data: buf.toString('base64'), updated_by: uid, updated_at: new Date() });
  await db.doc(INDEX).set({ [product.id]: meta }, { merge: true });
  return { ok: true, own_photo: path(product.id, meta.v) };
}

// Fetches a Wikimedia photo. Only Wikimedia addresses are followed.
async function copyFromWikimedia(url, fetcher = fetch) {
  if (!WIKIMEDIA.test(url || '')) return { ok: false, error: 'only Wikimedia Commons photos can be copied' };
  const res = await fetcher(url, { headers: { 'User-Agent': 'KageDaily/1.0 (https://kagedaily.com/contact)' } });
  if (!res.ok) return { ok: false, error: 'Wikimedia answered ' + res.status + '. Try again later.' };
  if (res.url && !WIKIMEDIA.test(res.url)) return { ok: false, error: 'the photo moved off Wikimedia' };
  return { ok: true, buf: Buffer.from(await res.arrayBuffer()) };
}

module.exports = { MAX_BYTES, imageType, applyPhotos, markPhotos, readIndex, readPhoto, savePhoto, copyFromWikimedia };
