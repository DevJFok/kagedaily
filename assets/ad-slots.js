// Ad slots stay hidden until AdSense approves the site. ?ads=preview shows where they will sit.
(function () {
  'use strict';
  if (!/[?&]ads=preview(&|$)/.test(window.location.search)) return;
  Array.prototype.forEach.call(document.querySelectorAll('.kd-adslot'), function (el) { el.hidden = false; });
})();
