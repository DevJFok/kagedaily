// Keeps offensive words out of leaderboard names. The server checks saved names; assets/name-filter.js is
// the same file, used to hide such names in private rooms. A test keeps the two identical.

(function (root) {
  'use strict';

  // Refused anywhere in a name.
const ANYWHERE = ['fuck', 'shit', 'nigger', 'nigga', 'faggot', 'cunt', 'bitch', 'whore', 'slut', 'retard',
  'rapist', 'hitler', 'nazi', 'pussy', 'penis', 'vagina', 'porn', 'asshole', 'jizz', 'dildo', 'bollock'];
// Also common inside ordinary words and names (class, Dickson, Saltwater), so refused only as a word of their own.
const WHOLE = ['ass', 'arse', 'cum', 'tit', 'tits', 'cock', 'dick', 'fag', 'fags', 'rape', 'sex', 'anal', 'kkk',
  'kike', 'spic', 'gook', 'coon', 'chink', 'twat', 'wank', 'hoe'];
// Real names and words that contain a refused one.
const FINE = ['scunthorpe', 'yoshit', 'toshit', 'ashita', 'akshit', 'harshit', 'rishit', 'ashkenazi', 'nazir'];

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };
const unleet = (s) => s.replace(/[013457]/g, (c) => LEET[c]);

function isOffensive(name) {
  const raw = String(name || '');
  let joined = unleet(raw.toLowerCase()).replace(/[^a-z]/g, '');
  FINE.forEach((w) => { joined = joined.split(w).join(' '); });
  // Stretched spellings ("fuuuck") are read with the run cut down.
  const forms = [joined, joined.replace(/([a-z])\1{2,}/g, '$1'), joined.replace(/([a-z])\1{2,}/g, '$1$1')];
  if (forms.some((f) => ANYWHERE.some((w) => f.includes(w)))) return true;
  const spaced = raw.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  const words = spaced.split(/[^a-z]+/).concat(unleet(spaced).split(/[^a-z]+/), joined);
  return words.some((w) => WHOLE.includes(w));
}

root.KDNameFilter = { isOffensive };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KDNameFilter;
})(typeof window !== 'undefined' ? window : globalThis);
