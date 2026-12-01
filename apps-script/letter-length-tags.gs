/* Starts-with-letter and word-length categories. Paste this as a new file in the same Apps Script project as Code.gs.
 *
 * Run order:
 *   1. runLetterLengthBuild(true)   dry run: writes nothing, logs what would change
 *   2. runLetterLengthBuild(false)  applies: adds categories_list rows, then tags word_list column A
 * Safe to run twice: existing category rows are skipped and tags are merged, not duplicated.
 * Only approved, letters-only words of 2 or more letters are tagged. 1-letter categories are not created.
 */

var LETTER_PARENT = 'starts with letter', LENGTH_PARENT = 'word length';

function lengthLabel(n) { return n >= 11 ? '11 or more letters' : n + ' letters'; }

// Same layout as the rest of categories_list: the parent is written once in level1, and each child has a blank level1 cell.
// The tree reader carries the parent down from the row above, so children must sit directly under their parent.
function letterLengthCategories() {
  var rows = [[LETTER_PARENT, '', '']];
  'abcdefghijklmnopqrstuvwxyz'.split('').forEach(function (c) { rows.push(['', 'starts with ' + c, '']); });
  rows.push([LENGTH_PARENT, '', '']);
  for (var n = 2; n <= 10; n++) rows.push(['', lengthLabel(n), '']);
  rows.push(['', lengthLabel(11), '']);
  return rows;
}

// Appends any category row that is not already in categories_list. Returns how many were (or would be) added.
// Existing rows are matched by their resolved path (parent, child), because child rows have a blank level1 cell.
function addCategoryRows(ss, dryRun) {
  var sheet = ss.getSheetByName(CATS_SHEET);
  var last = sheet.getLastRow();
  var existing = {};
  var parent = '';
  if (last > 1) {
    sheet.getRange(2, 1, last - 1, 3).getValues().forEach(function (r) {
      if (norm(r[0])) parent = norm(r[0]);
      existing[parent + '|' + norm(r[1]) + '|' + norm(r[2])] = true;
    });
  }
  var current = '';
  var toAdd = letterLengthCategories().filter(function (r) {
    if (norm(r[0])) current = norm(r[0]);
    return !existing[current + '|' + norm(r[1]) + '|' + norm(r[2])];
  });
  if (!dryRun && toAdd.length) sheet.getRange(last + 1, 1, toAdd.length, 3).setValues(toAdd);
  return toAdd.length;
}

// Adds the letter and length tags to each approved word in word_list column A. Other columns are not touched.
function tagLetterLength(ss, dryRun) {
  var sheet = ss.getSheetByName(WORD_SHEET);
  var last = lastWordRow(sheet);
  var summary = { words: 0, changed: 0, skipped: 0, letters: {}, lengths: {} };
  if (last < 2) return summary;
  var data = sheet.getRange(2, 1, last - 1, 4).getValues();
  var newCol = data.map(function (r) {
    var w = norm(r[1]);
    if (!/^[a-z]+$/.test(w) || w.length < 2 || norm(r[3]) !== 'approved') {
      summary.skipped++;
      return [r[0]];
    }
    var letter = w.charAt(0), label = lengthLabel(w.length);
    var merged = {};
    norm(r[0]).split(',').concat([LETTER_PARENT, 'starts with ' + letter, LENGTH_PARENT, label])
      .forEach(function (x) { if (x) merged[x] = true; });
    var joined = Object.keys(merged).sort().join(',');
    summary.words++;
    if (joined !== norm(r[0])) summary.changed++;
    summary.letters[letter] = (summary.letters[letter] || 0) + 1;
    summary.lengths[label] = (summary.lengths[label] || 0) + 1;
    return [joined];
  });
  if (!dryRun) sheet.getRange(2, 1, newCol.length, 1).setValues(newCol);
  return summary;
}

// Fills word_count (column D) and status (column E) for the starts-with and word-length rows, using the counts from this run.
// Parent rows get the total tagged words. Child rows get their own count.
function writeCategoryCounts(ss, summary, dryRun) {
  var sheet = ss.getSheetByName(CATS_SHEET);
  var last = sheet.getLastRow();
  var rowOf = {}, parent = '';
  sheet.getRange(2, 1, last - 1, 3).getValues().forEach(function (r, i) {
    if (norm(r[0])) parent = norm(r[0]);
    var key = parent + '|' + norm(r[1]) + '|' + norm(r[2]);
    if (!(key in rowOf)) rowOf[key] = i + 2;
  });
  var current = '', written = 0;
  letterLengthCategories().forEach(function (r) {
    if (norm(r[0])) current = norm(r[0]);
    var child = norm(r[1]);
    var row = rowOf[current + '|' + child + '|' + norm(r[2])];
    if (!row) return;
    var count;
    if (!child) count = summary.words;
    else if (current === LETTER_PARENT) count = summary.letters[child.slice(-1)] || 0;
    else count = summary.lengths[child] || 0;
    if (!dryRun) sheet.getRange(row, 4, 1, 2).setValues([[count, 'done']]);
    written++;
  });
  return written;
}

// Anything other than an explicit false is a dry run, so calling this with no argument writes nothing.
function runLetterLengthBuild(dryRun) {
  var isDry = dryRun !== false;
  var ss = SpreadsheetApp.openById(WORDS_SHEET_ID);
  var tags = tagLetterLength(ss, isDry);
  var result = {
    dryRun: isDry,
    categoryRowsToAdd: addCategoryRows(ss, isDry),
    tags: tags,
    countRowsWritten: writeCategoryCounts(ss, tags, isDry)
  };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

// Pick these from the function dropdown in the editor (it can't pass arguments).
function letterLengthDryRun() { return runLetterLengthBuild(true); }
function letterLengthApply() { return runLetterLengthBuild(false); }
