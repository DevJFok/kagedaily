// The range hint under each new block: "Somewhere in 20,000–35,000 km²". The range covers the block's true rank
// plus a number of neighbouring ranks that grows by round of five, with the block at a random place inside it.
// Each limit sits strictly between two neighbouring items, so it is never anyone's exact value.
// Hints are written into the day when it is built; only the next block's text is sent to the browser.

// Neighbouring ranks for blocks 1-5, 6-10, 11-15 and 16-20. null means no hint.
const RANKS = [2, 5, 9, null];
const ranksFor = (n) => RANKS[Math.floor((n - 1) / 5)];

const WORDS = { trillion: 1e12, billion: 1e9, million: 1e6, T: 1e12, B: 1e9, M: 1e6 };
const SHOWN = /^(\$?)([\d,]+(?:\.\d+)?)\s*(trillion\b|billion\b|million\b|T\b|B\b|M\b)?\s*(.*)$/;

// How a topic writes its values: money sign, unit, and what one unit of `value` is worth.
function unitsOf(item) {
  const m = SHOWN.exec(String(item.display || ''));
  if (!m || !item.value) return { money: '', unit: '', scale: 1 };
  const real = Number(m[2].replace(/,/g, '')) * (WORDS[m[3]] || 1);
  return { money: m[1], unit: m[4].trim(), scale: 10 ** Math.round(Math.log10(real / item.value)) };
}

const tidy = (x) => Number(x.toPrecision(12));

// The roundest number strictly between two values: the coarsest step of 1 or 5 that fits, nearest the middle.
function roundBetween(low, high) {
  const mid = (low + high) / 2;
  for (let e = Math.ceil(Math.log10(high)) + 1; e > -7; e--) {
    for (const step of [10 ** e, 5 * 10 ** (e - 1)]) {
      const near = Math.round(mid / step);
      for (const k of [near, near - 1, near + 1]) {
        const x = tidy(k * step);
        if (x > low && x < high) return x;
      }
    }
  }
  return mid;
}

const wordFor = (n) => (n >= 1e12 ? 'trillion' : n >= 1e9 ? 'billion' : n >= 1e6 ? 'million' : '');
function short(n) {
  const word = wordFor(n);
  const size = word ? WORDS[word] : 1;
  return { number: tidy(n / size).toLocaleString('en-US', { maximumFractionDigits: 6 }), word };
}

function write(low, high, u) {
  const a = low === null ? null : short(low * u.scale);
  const b = high === null ? null : short(high * u.scale);
  const one = (x) => u.money + x.number + (x.word ? ' ' + x.word : '');
  const unit = u.unit ? ' ' + u.unit : '';
  if (a === null) return `Under ${one(b)}${unit}`;
  if (b === null) return `Over ${one(a)}${unit}`;
  // One money sign and one "billion" when both ends share them: "$1.6–2.1 billion".
  const range = a.word === b.word ? `${u.money}${a.number}–${b.number}${b.word ? ' ' + b.word : ''}` : `${one(a)}–${one(b)}`;
  return `Somewhere in ${range}${unit}`;
}

// The limits and text for one of a topic's items, with `ranks` neighbours around it. A limit is null at an end.
function hintFor(items, item, ranks, random = Math.random) {
  const ranked = items.slice().sort((a, b) => b.value - a.value);
  const last = ranked.length - 1;
  const at = ranked.findIndex((i) => i.name === item.name);
  const first = Math.max(0, at - ranks);
  const start = first + Math.floor(random() * (Math.min(at, last - ranks) - first + 1));
  const end = start + ranks;
  const high = start === 0 ? null : roundBetween(ranked[start].value, ranked[start - 1].value);
  const low = end === last ? null : roundBetween(ranked[end + 1].value, ranked[end].value);
  return { low, high, text: write(low, high, unitsOf(item)) };
}

// items in the order they are dealt: the first is the free block, so block n is items[n].
function addHints(items, random = Math.random) {
  return items.map((item, n) => {
    const ranks = n ? ranksFor(n) : null;
    return ranks === null ? item : { ...item, hint: hintFor(items, item, ranks, random).text };
  });
}

module.exports = { RANKS, ranksFor, unitsOf, roundBetween, hintFor, addHints };
