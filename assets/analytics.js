// Cloudflare Web Analytics: page views and visits, with no cookies. It stays off until TOKEN holds the site token
// from the Cloudflare dashboard (a public value that appears in the page), and only runs on the live site.
(function () {
  var TOKEN = '93767643cc384ff9968ddff77219182e';
  if (!TOKEN || location.hostname !== 'kagedaily.com') return;
  var s = document.createElement('script');
  s.defer = true;
  s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  s.setAttribute('data-cf-beacon', JSON.stringify({ token: TOKEN }));
  document.head.appendChild(s);
})();
