/* Game pages fill one screen. The "About this game" text sits just below it, so the page needs to know
 * how much of the screen the header takes. assets/ninja/theme.css hides the text while a round is on. */
(function () {
  var app = document.getElementById('app');
  if (!app) return;
  function measure() {
    document.documentElement.style.setProperty('--kd-app-top', Math.max(0, app.getBoundingClientRect().top + window.scrollY) + 'px');
  }
  measure();
  window.addEventListener('resize', measure);
  window.addEventListener('load', measure);
  if (window.MutationObserver) new MutationObserver(measure).observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();
