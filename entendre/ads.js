// Google AdSense banners for the start and results screens.
// Nothing loads and no ad slot shows until ADSENSE_CLIENT and the slot IDs are filled in
// after AdSense approval. Ads never appear on the play screen, so the 2-minute timer is never interrupted.
(function (root) {
  var ADSENSE_CLIENT = 'ca-pub-5667804921944524';
  var AD_SLOTS = { start: '2647402410', results: '2647402410' }; // one AdSense unit for both game slots
  var SCRIPT_URL = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';

  function enabled() { return /^ca-pub-\d+$/.test(ADSENSE_CLIENT); }

  function loadScript(doc) {
    if (doc.querySelector('script[data-entendre-ads]')) return;
    var s = doc.createElement('script');
    s.async = true; s.crossOrigin = 'anonymous'; s.src = SCRIPT_URL + '?client=' + ADSENSE_CLIENT;
    s.setAttribute('data-entendre-ads', '1');
    doc.head.appendChild(s);
  }

  // Fill one slot container (an element with data-slot="start" or "results").
  function fillSlot(el, doc) {
    if (!el || !enabled()) return false;
    var slotId = AD_SLOTS[el.getAttribute('data-slot')];
    if (!slotId || el.getAttribute('data-filled') === '1') return false;
    doc = doc || document;
    loadScript(doc);
    var ins = doc.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.setAttribute('data-ad-client', ADSENSE_CLIENT);
    ins.setAttribute('data-ad-slot', slotId);
    ins.setAttribute('data-ad-format', 'auto');
    ins.setAttribute('data-full-width-responsive', 'true');
    el.appendChild(ins);
    el.hidden = false;
    el.setAttribute('data-filled', '1');
    (root.adsbygoogle = root.adsbygoogle || []).push({});
    return true;
  }

  if (typeof document !== 'undefined') {
    var start = function () { fillSlot(document.getElementById('adStart'), document); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }

  root.EntendreAds = { enabled: enabled, fillSlot: fillSlot, ADSENSE_CLIENT: ADSENSE_CLIENT };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.EntendreAds;
})(typeof window !== 'undefined' ? window : globalThis);
