// Where the stock game gets its prices. Only made-up sample prices for now: showing real prices to the
// public needs a data licence. A real provider replaces sampleSeries (same arguments, same shape).
const SAMPLE = 'sample';

// NYSE weekday closures, so puzzle dates land on trading days.
const HOLIDAYS = new Set([
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
]);

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
function isTradingDay(day) {
  const dow = new Date(day + 'T12:00:00Z').getUTCDay();
  return dow !== 0 && dow !== 6 && !HOLIDAYS.has(day);
}

// The last `count` trading days before `date` (never `date` itself), oldest first.
function tradingDaysBefore(date, count) {
  const out = [];
  let t = Date.parse(date + 'T12:00:00Z');
  while (out.length < count) {
    t -= 86400000;
    const day = iso(t);
    if (isTradingDay(day)) out.push(day);
  }
  return out.reverse();
}

// Repeatable random numbers from a text seed.
function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAILY_SWING = [0.014, 0.017, 0.022, 0.025, 0.04]; // by difficulty tier

function sampleSeries({ ticker, days, date, tier }) {
  const random = seeded(`${ticker}|${date}`);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const sigma = DAILY_SWING[tier];
  const drift = (random() - 0.45) * 0.0016;
  let price = 15 + random() * random() * 450;
  return tradingDaysBefore(date, days + 1).map((d, i) => {
    if (i) price = Math.max(1, price * Math.exp(drift + sigma * normal()));
    return { d, c: Math.round(price * 100) / 100 };
  });
}

module.exports = { SAMPLE, HOLIDAYS, isTradingDay, tradingDaysBefore, seeded, sampleSeries };
