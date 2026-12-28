// Streak flames and the weekly champion, worked out from the saved daily leaderboard rows. Nothing new is stored.
const { rankAll } = require('./leaderboardService');

const MAX_STREAK_DAYS = 60;
const PAST_TTL_MS = 10 * 60 * 1000; // past days hardly change, so each instance re-reads them rarely

const shift = (date, by) => new Date(Date.parse(date + 'T12:00:00Z') + by * 86400000).toISOString().slice(0, 10);

// Monday to Sunday of the last full week before the week holding `date`.
function lastWeek(date) {
  const sinceMonday = (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const monday = shift(date, -sinceMonday - 7);
  return Array.from({ length: 7 }, (_, i) => shift(monday, i));
}

// readRows(date) -> that day's rows. Rows for days before `today` are kept for a while.
function cachedDays(readRows, today, cache, now) {
  return async (date) => {
    if (date >= today) return readRows(date);
    const hit = cache.get(date);
    if (hit && now - hit.at < PAST_TTL_MS) return hit.rows;
    const rows = await readRows(date);
    cache.set(date, { at: now, rows });
    return rows;
  };
}

// Days in a row each player has played, counting back from `date`. A day not yet played today doesn't break it.
async function streaks(day, date, uids) {
  const count = new Map(uids.map((u) => [u, 0]));
  let alive = new Set(uids);
  for (let back = 0; back < MAX_STREAK_DAYS && alive.size; back++) {
    const played = new Set(rankAll(await day(shift(date, -back)), 'overall', shift(date, -back)).map((r) => r.uid));
    const next = new Set();
    alive.forEach((u) => {
      if (played.has(u)) { count.set(u, count.get(u) + 1); next.add(u); } else if (back === 0) next.add(u);
    });
    alive = next;
  }
  return count;
}

// The highest total over last week; a tie goes to whoever played more days.
async function champion(day, date) {
  const totals = new Map();
  for (const d of lastWeek(date)) {
    rankAll(await day(d), 'overall', d).forEach((row) => {
      if (!row.uid) return;
      const t = totals.get(row.uid) || { uid: row.uid, total: 0, days: 0 };
      t.total += row.overall;
      t.days += 1;
      t.name = row.name;
      totals.set(row.uid, t);
    });
  }
  return [...totals.values()].sort((a, b) => b.total - a.total || b.days - a.days || a.uid.localeCompare(b.uid))[0] || null;
}

module.exports = { MAX_STREAK_DAYS, shift, lastWeek, cachedDays, streaks, champion };
