// Pure validation for a score submission. Ported from scoreRound in apps-script/Code.gs.
// No I/O here, so it can be tested without Firebase or Sheets.

const MODES = ['daily', 'archive', 'endless', 'room'];
// Category names are lowercase words, separated by single spaces (for example "pizza topping").
// Objective length tags ("9 letters", "11 or more letters") are also valid daily categories.
const CATEGORY = /^[a-z]+( [a-z]+)*$/;
const LENGTH_CATEGORY = /^(\d+ letters|11 or more letters)$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function norm(v) {
  return String(v == null ? '' : v).trim().toLowerCase();
}

// Lowercase, trimmed, with runs of spaces collapsed to one.
function normCategory(v) {
  return norm(v).replace(/\s+/g, ' ');
}

function isValidCategoryName(c) {
  return LENGTH_CATEGORY.test(c) || CATEGORY.test(c);
}

// Returns { ok: true, value } or { ok: false, error }.
function validateScore(body) {
  body = body || {};
  const date = String(body.date == null ? '' : body.date).trim();
  const a = normCategory(body.category_a);
  const b = normCategory(body.category_b);
  const score = Math.round(Number(body.score));
  const mode = norm(body.mode);
  let room = String(body.room_number == null ? '' : body.room_number).trim();

  if (mode === 'daily') room = '00001';

  const bad =
    !ISO_DATE.test(date) ||
    !isValidCategoryName(a) ||
    !isValidCategoryName(b) ||
    !Number.isFinite(score) ||
    score < 0 ||
    score > 100000 ||
    !MODES.includes(mode) ||
    (room !== '' && !/^\d{5}$/.test(room)) ||
    (mode === 'room' && (room === '' || room === '00001'));

  if (bad) return { ok: false, error: 'bad score entry' };

  const uid = String(body.uid == null ? '' : body.uid).trim().slice(0, 128);
  const requestId = String(body.request_id == null ? '' : body.request_id).trim().slice(0, 64);

  return {
    ok: true,
    value: { date, category_a: a, category_b: b, score, mode, room, uid, request_id: requestId },
  };
}

module.exports = { validateScore, MODES, normCategory, CATEGORY, isValidCategoryName, LENGTH_CATEGORY };
