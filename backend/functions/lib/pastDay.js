// What ran in OrderUp on a past New York date, for the recap pages. Read only: it never builds a day, and it
// holds the day's topics and figures, nothing about players.
const { validDate } = require('./dailyTotals');
const { iconFor } = require('./orderupIcons');

// Today's answers stay secret, so only earlier dates are allowed.
const validPast = (date, today) => validDate(date, today) && date < today;

// The stored day, each topic's blocks highest first.
function publicDay(day) {
  return day.topics.map((t) => ({
    title: t.title,
    value_label: t.value_label,
    as_of: t.as_of,
    items: [...t.items].sort((a, b) => b.value - a.value)
      .map((i) => ({ name: i.name, display: i.display, icon: iconFor(t.topic_id, i) })),
  }));
}

module.exports = { validPast, publicDay };
