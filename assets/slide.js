/* The menu slides the screen one way and the bell (and Social) the other, opening and closing. */
(function () {
  'use strict';
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var wide = window.matchMedia('(min-width: 900px)');
  var timing = { duration: 380, easing: 'cubic-bezier(.22,.8,.24,1)' };

  function page() {
    return Array.prototype.filter.call(document.body.children, function (n) { return !n.matches('.site-menu, .sheet, dialog, script'); });
  }

  // side: -1 for a panel that lives off the left edge, 1 for the right.
  function watch(panel, side) {
    var shown = !panel.hidden, running = [];
    new MutationObserver(function () {
      if (shown === !panel.hidden) return;
      shown = !panel.hidden;
      running.forEach(function (a) { a.cancel(); });
      running = [];
      panel.classList.remove('closing');
      if (still.matches || !panel.animate) return;
      if (!shown) panel.classList.add('closing');
      var off = 'translateX(' + side * 100 + '%)';
      var own = panel.animate(shown ? [{ transform: off }, { transform: 'none' }] : [{ transform: 'none' }, { transform: off }], timing);
      running.push(own);
      if (!shown) own.onfinish = function () { panel.classList.remove('closing'); };
      // On a computer the panel is a narrow strip, so the page stays where it is.
      if (wide.matches) return;
      var away = 'translateX(' + -side * window.innerWidth + 'px)';
      page().forEach(function (n) {
        running.push(n.animate(shown ? [{ transform: 'none' }, { transform: away }] : [{ transform: away }, { transform: 'none' }], timing));
      });
    }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  }

  [['site-menu', -1], ['inbox', 1], ['friends', 1]].forEach(function (p) {
    var panel = document.getElementById(p[0]);
    if (panel) watch(panel, p[1]);
  });
})();
