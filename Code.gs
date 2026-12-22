function setupWishlist() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = spreadsheet.getSheetByName('Sheet1');
  if (!sheet) throw new Error('Create a tab named Sheet1.');

  const idHeader = sheet.getRange('C1');
  if (idHeader.getValue() && idHeader.getValue() !== 'ID') {
    throw new Error('Column C is reserved for wishlist IDs.');
  }
  idHeader.setValue('ID');
  const typeHeader = sheet.getRange('D1');
  if (!typeHeader.getValue()) typeHeader.setValue('Type');
  PropertiesService.getScriptProperties().setProperty('WISHLIST_SHEET_ID', spreadsheet.getId());
}

function doGet() {
  return respond_(sheet => {
    const { records, missingIds } = readRows_(sheet);
    if (!missingIds.length) return records.reverse();

    return withWriteLock_(() => {
      const rows = readRows_(sheet);
      assignMissingIds_(sheet, rows.missingIds);
      return rows.records.reverse();
    });
  });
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
    const records = request.action === 'add' ? [request.record] : request.records;
    if (!Array.isArray(records)) throw wishlistError_('Provide a list of wishlists to import.');
    const validated = records.map(validateRecord_);
    if (request.action === 'add' && !validated[0].type) {
      throw wishlistError_('Select Adult or Kids.');
    }
    return withWriteLock_(() => {
      const { records: existing, missingIds, lastRow } = readRows_(sheet);
      assignMissingIds_(sheet, missingIds);
      const ids = new Set(existing.map(record => record.id));
      const additions = [];
      for (const record of validated.reverse()) {
        if (ids.has(record.id)) continue;
        additions.push(record);
        ids.add(record.id);
      }
      if (additions.length) writeRows_(sheet, Math.max(lastRow + 1, 2), additions);
      return existing.concat(additions).reverse();
    });
  });
}

function withWriteLock_(operation) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw wishlistError_('The wishlist is busy. Try again.');
  try {
    return operation();
  } finally {
    try {
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
  }
}

function respond_(operation) {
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
  }
}

function readRows_(sheet) {
  const lastRow = sheet.getLastRow();
  const missingIds = [];
  if (lastRow < 2) return { records: [], missingIds, lastRow };

  const records = sheet.getRange(2, 1, lastRow - 1, 4).getDisplayValues().flatMap(([name, wishes, id, type], index) => {
    const items = wishes.split(/\r?\n/).map(item => item.trim()).filter(Boolean);
    if (!name.trim() || !items.length) return [];
    if (!id) {
      id = Utilities.getUuid();
      missingIds.push({ row: index + 2, id });
    }
    return [{ id, name: name.trim(), items, type: normalizeType_(type) }];
  });
  return { records, missingIds, lastRow };
}

function assignMissingIds_(sheet, missingIds) {
  for (const { row, id } of missingIds) {
    sheet.getRange(row, 3).setValue(id);
  }
}

function normalizeType_(value) {
  const type = String(value ?? '').trim().toLowerCase();
  if (type === 'adult' || type === 'adults') return 'Adult';
  if (type === 'kid' || type === 'kids') return 'Kids';
  return '';
}

function validateRecord_(record) {
  if (typeof record?.id === 'string' && /^[\w-]{1,128}$/.test(record.id) &&
      typeof record.name === 'string' && record.name.trim() && record.name.length <= 50000 &&
      Array.isArray(record.items) && record.items.length &&
      record.items.every(item => typeof item === 'string' && item.trim() && !/[\r\n]/.test(item)) &&
      record.items.join('\n').length <= 50000) {
    return { id: record.id, name: record.name.trim(), items: record.items.map(item => item.trim()), type: normalizeType_(record.type) };
  }
  throw wishlistError_('Enter a valid name and at least one wish. Each wish must fit on one line.');
}

function wishlistError_(message) {
  const error = new Error(message);
  error.name = 'WishlistError';
  return error;
}

function writeRows_(sheet, row, records) {
  const maxRows = sheet.getMaxRows();
  const lastRow = row + records.length - 1;
  if (lastRow > maxRows) sheet.insertRowsAfter(maxRows, lastRow - maxRows);
  const values = records.map(record =>
    [record.name, record.items.join('\n'), record.id, record.type]
      .map(value => SpreadsheetApp.newRichTextValue().setText(value).build())
  );
  sheet.getRange(row, 1, records.length, 4).setRichTextValues(values);
}

function json_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
