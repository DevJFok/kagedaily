// The schedule is public, so a day is only listed once it has started. Dates are New York game days.
const TZ = 'America/New_York';
const day = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now);

// Keeps the header row and every row dated today or earlier.
function released(rows, now) {
  const today = day(now);
  return rows.filter((row, i) => i === 0 || String(row[0]) <= today);
}

// A cached copy must not outlive the game day, or players get yesterday's schedule after midnight.
function cacheSeconds(now, max) {
  const [h, m, s] = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .format(now).split(':').map(Number);
  return Math.max(0, Math.min(max, 86400 - (h * 3600 + m * 60 + s)));
}

module.exports = { released, cacheSeconds };
