/* Recap opened from a homepage tab shows that tab's games only. */
(function () {
  'use strict';
  var TABS = { trending: ['MadeHere', 'Word Chain'], word: ['Staircase', 'Word Chain'], trivia: ['MadeHere', 'OrderUp'] };
  var tab = new URLSearchParams(location.search).get('tab');
  var games = TABS[tab];
  if (!games) return;
  var names = ['Staircase', 'Word Chain', 'MadeHere', 'OrderUp'];
  Array.prototype.forEach.call(document.querySelectorAll('section.kd-card, section.kd-ou'), function (card) {
    var head = card.querySelector('h3');
    var name = head && names.filter(function (n) { return head.textContent.indexOf(n) === 0; })[0];
    if (name) card.hidden = games.indexOf(name) < 0;
  });
  // Carry the tab on to the week's page.
  Array.prototype.forEach.call(document.querySelectorAll('a[href^="/recaps/week-"]'), function (a) { a.href += '?tab=' + tab; });
})();
