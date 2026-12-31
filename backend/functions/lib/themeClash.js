// Staircase gives way, for one day only, when its theme for that day is the one Word Chain is using.
// The stored entry and the automatic cycle are not changed.
const staircaseDaily = require('../shared/staircase-daily');
const wordChainDaily = require('../shared/word-chain-daily');

// Days before this have already been played and stay as they ran.
const FROM = '2027-01-01';
const clean = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');

// What to treat as Staircase's scheduled category on a date; '' leaves the automatic pick.
function staircaseScheduled(date, scheduled, wordChainTheme) {
  const own = clean(scheduled);
  if (date < FROM) return own;
  const auto = staircaseDaily.autoCategory(date);
  const other = clean(wordChainTheme) || wordChainDaily.themeForDate(date);
  if ((own || auto) !== other) return own;
  if (auto !== other) return '';
  const themes = staircaseDaily.THEMES;
  return themes[(themes.indexOf(auto) + 1) % themes.length];
}

// The schedule both games read: Staircase rows { date: category } against Word Chain's { date: theme }.
function staircaseSchedule(staircase, wordChain) {
  const out = {};
  for (const date of new Set([...Object.keys(staircase), ...Object.keys(wordChain)])) {
    const category = staircaseScheduled(date, staircase[date], wordChain[date]);
    if (category) out[date] = category;
  }
  return out;
}

module.exports = { FROM, staircaseScheduled, staircaseSchedule };
