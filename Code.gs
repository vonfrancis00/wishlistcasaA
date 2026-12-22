function setupWishlist() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = spreadsheet.getSheetByName('Sheet1');
  if (!sheet) throw new Error('Create a tab named Sheet1.');

  const idHeader = sheet.getRange('C1');
  if (idHeader.getValue() && idHeader.getValue() !== 'ID') {
    throw new Error('Column C is reserved for wishlist IDs.');
  }
  idHeader.setValue('ID');
  PropertiesService.getScriptProperties().setProperty('WISHLIST_SHEET_ID', spreadsheet.getId());
}

function doGet() {
  return respond_(sheet => readRows_(sheet).reverse());
}

function doPost(event) {
  let request;
  try {
    request = JSON.parse(event.postData.contents);
  } catch {
    return json_({ ok: false, error: 'Invalid request.' });
  }

  if (request?.action !== 'add' && request?.action !== 'import') {
    return json_({ ok: false, error: 'This site only accepts new wishlists.' });
  }

  return respond_(sheet => {
    const rows = readRows_(sheet);
    const records = request.action === 'add' ? [request.record] : request.records;
    if (!Array.isArray(records)) throw wishlistError_('Provide a list of wishlists to import.');
    const validated = records.map(validateRecord_);
    const ids = new Set(rows.map(record => record.id));
    for (const record of validated.reverse()) {
      if (!ids.has(record.id)) {
        writeRow_(sheet, sheet.getLastRow() + 1, record);
        ids.add(record.id);
      }
    }
    return readRows_(sheet).reverse();
  });
}

function respond_(operation) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return json_({ ok: false, error: 'The wishlist is busy. Try again.' });

  try {
    const id = PropertiesService.getScriptProperties().getProperty('WISHLIST_SHEET_ID');
    if (!id) return json_({ ok: false, error: 'Run setupWishlist in Apps Script first.' });
    const sheet = SpreadsheetApp.openById(id).getSheetByName('Sheet1');
    if (!sheet) return json_({ ok: false, error: 'The Sheet1 tab is missing.' });
    const records = operation(sheet);
    return json_({ ok: true, records });
  } catch (error) {
    console.error(error);
    return json_({ ok: false, error: error.name === 'WishlistError' ? error.message : 'Could not update or read Sheet1. Check the Apps Script execution log.' });
  } finally {
    try {
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
  }
}

function readRows_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  return sheet.getRange(2, 1, lastRow - 1, 3).getDisplayValues().flatMap(([name, wishes, id], index) => {
    const items = wishes.split(/\r?\n/).map(item => item.trim()).filter(Boolean);
    if (!name.trim() || !items.length) return [];
    const row = index + 2;
    if (!id) {
      id = Utilities.getUuid();
      sheet.getRange(row, 3).setValue(id);
    }
    return [{ id, name: name.trim(), items }];
  });
}

function validateRecord_(record) {
  if (typeof record?.id === 'string' && /^[\w-]{1,128}$/.test(record.id) &&
      typeof record.name === 'string' && record.name.trim() && record.name.length <= 50000 &&
      Array.isArray(record.items) && record.items.length &&
      record.items.every(item => typeof item === 'string' && item.trim() && !/[\r\n]/.test(item)) &&
      record.items.join('\n').length <= 50000) {
    return { id: record.id, name: record.name.trim(), items: record.items.map(item => item.trim()) };
  }
  throw wishlistError_('Enter a valid name and at least one wish. Each wish must fit on one line.');
}

function wishlistError_(message) {
  const error = new Error(message);
  error.name = 'WishlistError';
  return error;
}

function writeRow_(sheet, row, record) {
  if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
  const values = [record.name, record.items.join('\n'), record.id];
  sheet.getRange(row, 1, 1, 3).setRichTextValues([
    values.map(value => SpreadsheetApp.newRichTextValue().setText(value).build()),
  ]);
}

function json_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
