// STAGING ONLY. Paste into the staging copy of the Apps Script project (kagedaily.admin account).
// Do NOT paste into the prod project.
//
// Staging config: in the staging copy of Code.gs, change the two ID lines to:
//   var WORDS_SHEET_ID = '1iazJdPIEY1HSpf_B42T3hM9N1m7B0n2Dw6lwIp4ssPM';   // KAGEDAILY STAGING - words
//   var ARCHIVE_SHEET_ID = '1VMeVhQK16GwzaQ_x_raqZWczSsoxmfoB-3gqds3Gtzo'; // KAGEDAILY STAGING - archive

var PROD_SHEET_IDS_ = [
  '12vHqO51gMYOVlvb9UtITqnml6jExnSM6Vk84YYOdKJY', // prod words
  '1t81EHCzezSIF8Q1jeZd-gbf0b27fS6DhG-0VT88TpLw'  // prod archive
];

// Throws if this project would touch a prod sheet. Call from every entry point.
function assertNotProd_(id) {
  if (PROD_SHEET_IDS_.indexOf(id) !== -1) {
    throw new Error('Staging refuses to open prod sheet ' + id);
  }
  return id;
}

// Run once from the editor to confirm the staging config is correct.
function stagingCheck() {
  var ids = [WORDS_SHEET_ID, ARCHIVE_SHEET_ID];
  ids.forEach(assertNotProd_);
  var ok = ids.every(function (id) {
    return SpreadsheetApp.openById(id).getSheets().length > 0;
  });
  Logger.log(JSON.stringify({ env: 'staging', words: WORDS_SHEET_ID, archive: ARCHIVE_SHEET_ID, opened: ok }));
  return ok;
}
