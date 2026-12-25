// Our own photo copies and their licence records, written by scripts/fetch-photos.py into
// data/media.json. A record stands in for the photo address it was made from (`for`).
let records = {};
try { records = require('../data/media.json'); } catch (e) { records = {}; }

const complete = (m) => !!(m && m.path && m.author && m.licence && m.source_url && m.date_checked && m.ad_use_ok);

// Point each product at our copy. A photo the owner uploaded in admin still wins, except where the old
// photo was replaced or removed for failing the photo rule.
function applyMedia(products, own, media = records) {
  return (products || []).map((p) => {
    const m = media[p.id];
    if (!m || m.for !== (p.image || '')) return p;
    const uploaded = own && own[p.id] && own[p.id].for === (p.image || '');
    if (m.removed) {
      const out = { ...p };
      delete out.image; delete out.image_credit; delete out.image_page;
      return out;
    }
    if (!complete(m) || (uploaded && !m.replaces)) return p;
    const out = {
      ...p,
      image: m.path,
      image_credit: `${m.author} \u00b7 ${m.licence} \u00b7 resized`,
      image_page: m.source_url,
    };
    if (m.licence_url) out.image_licence_url = m.licence_url.replace(/^http:/, 'https:');
    return out;
  });
}

// A stored day keeps its products; only their pictures follow the current catalog.
function withCurrentPhotos(products, catalog) {
  const now = new Map((catalog || []).map((p) => [p.id, p]));
  return (products || []).map((p) => {
    const c = now.get(p.id);
    if (!c) return p;
    const out = { ...p };
    ['image', 'image_credit', 'image_page', 'image_licence_url'].forEach((k) => {
      if (c[k]) out[k] = c[k]; else delete out[k];
    });
    return out;
  });
}

module.exports = { records, complete, applyMedia, withCurrentPhotos };
