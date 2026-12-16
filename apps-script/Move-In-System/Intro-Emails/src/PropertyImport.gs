/**
 * Property On Demand import.
 *
 * Reads the newest Gmail batch whose subject is exactly
 * "Property On Demand Raw [Database Automation]". The normal batch contains
 * two complementary CSVs. They may arrive in one message or in two messages
 * close together, so the importer pairs only messages inside the configured
 * batch window and combines columns by HEADER NAME.
 *
 * Rows that share a Property Code are MERGED field by field instead of being
 * discarded, so a column that only exists in the second CSV is preserved.
 */
const PROPERTY_IMPORT = {
  MAIN_SS_ID: 'YOUR_SHEET_ID',
  TARGET_TAB: 'Property On Demand',
  LOG_SS_ID: 'YOUR_SHEET_ID',
  LOG_TAB: 'Metabase Data',
  SUBJECT: 'Property On Demand Raw [Database Automation]',
  SEARCH_DAYS: 2,
  MAX_AGE_HOURS: 6,
  BATCH_WINDOW_HOURS: 3,
  EXPECTED_MIN_CSVS: 2,
  MIN_RETAINED_ROW_RATIO: 0.50,
  LAST_SOURCE_KEY: 'PROPERTY_ON_DEMAND_LAST_SOURCE'
};

function importPropertyOnDemandData() {
  const started = new Date();
  const functionName = 'importPropertyOnDemandData';
  try {
    const source = findLatestPropertyCsvBatch_();
    if (!source) {
      logPropertyImport_(functionName, started, 'ERROR',
        'No email with the exact subject "' + PROPERTY_IMPORT.SUBJECT + '" and a CSV attachment was found in the last ' +
        PROPERTY_IMPORT.SEARCH_DAYS + ' day(s).');
      return;
    }

    const properties = PropertiesService.getScriptProperties();
    const sourceKey = propertySourceKey_(source.messages, source.attachments);
    const sourceDetails = propertySourceDetails_(source, started);
    if (source.attachments.length < PROPERTY_IMPORT.EXPECTED_MIN_CSVS) {
      throw new Error('Incomplete Property On Demand batch: found ' + source.attachments.length +
        ' unique CSV attachment(s), but at least ' + PROPERTY_IMPORT.EXPECTED_MIN_CSVS +
        ' are required. Existing sheet data was preserved. ' + sourceDetails);
    }
    const spreadsheet = SpreadsheetApp.openById(PROPERTY_IMPORT.MAIN_SS_ID);
    let sheet = spreadsheet.getSheetByName(PROPERTY_IMPORT.TARGET_TAB);
    if (!sheet) sheet = spreadsheet.insertSheet(PROPERTY_IMPORT.TARGET_TAB);
    const destinationIsEmpty = sheet.getLastRow() < 2;

    if (properties.getProperty(PROPERTY_IMPORT.LAST_SOURCE_KEY) === sourceKey && !destinationIsEmpty) {
      logPropertyImport_(functionName, started, 'REVIEW', 'No new source. ' + sourceDetails);
      return;
    }

    const combined = combinePropertyCsvAttachments_(source.attachments);
    // Property Code is the only structural key. Address/state/building data
    // enrich routing and presentation but may be blank without blocking the batch.
    const requiredHeaders = ['Property Code'];
    const missingHeaders = requiredHeaders.filter(function(header) {
      return combined.headers.indexOf(header) === -1;
    });
    if (missingHeaders.length) {
      throw new Error('The combined CSV output is missing required header(s): ' + missingHeaders.join(', ') + '.');
    }
    if (!combined.rows.length) throw new Error('The combined CSV output contains no data rows.');

    const previousRows = Math.max(0, sheet.getLastRow() - 1);
    if (previousRows > 0 && combined.rows.length < previousRows * PROPERTY_IMPORT.MIN_RETAINED_ROW_RATIO) {
      throw new Error('Safety check stopped the import: the new batch has ' + combined.rows.length +
        ' row(s), less than ' + Math.round(PROPERTY_IMPORT.MIN_RETAINED_ROW_RATIO * 100) +
        '% of the current ' + previousRows + ' row(s). Existing data was preserved.');
    }

    replacePropertySheetData_(sheet, combined.headers, combined.rows);

    properties.setProperty(PROPERTY_IMPORT.LAST_SOURCE_KEY, sourceKey);
    const ageHours = (started.getTime() - source.newestDate.getTime()) / 3600000;
    const status = ageHours > PROPERTY_IMPORT.MAX_AGE_HOURS ? 'REVIEW' : 'OK';
    const notes = [];
    if (ageHours > PROPERTY_IMPORT.MAX_AGE_HOURS) notes.push('Source may be stale.');
    logPropertyImport_(functionName, started, status,
      'Combined ' + source.attachments.length + ' unique CSV attachment(s) into ' + combined.rows.length +
      ' unique row(s) in "' + PROPERTY_IMPORT.TARGET_TAB + '" (' + combined.mergedCount +
      ' row(s) merged across files, ' + combined.filledCells + ' field(s) filled from a second file). ' +
      sourceDetails + (notes.length ? ' ' + notes.join(' ') : ''));

    try { reEnrichSlackRows_(); }
    catch (error) {
      logPropertyImport_('reEnrich(after property import)', started, 'REVIEW', String(error));
    }
  } catch (error) {
    reportPropertyImportWarning_('Property On Demand import failed', error);
    logPropertyImport_(functionName, started, 'ERROR', String(error && error.stack ? error.stack : error));
  }
}

function findLatestPropertyCsvBatch_() {
  const query = 'subject:"Property On Demand Raw" subject:"Database Automation" has:attachment newer_than:' +
    PROPERTY_IMPORT.SEARCH_DAYS + 'd';
  const threads = GmailApp.search(query, 0, 100);
  const candidates = [];
  threads.forEach(function(thread) {
    thread.getMessages().forEach(function(message) {
      if (String(message.getSubject() || '').trim() !== PROPERTY_IMPORT.SUBJECT) return;
      const csvAttachments = uniqueCsvAttachments_(message.getAttachments());
      if (!csvAttachments.length) return;
      candidates.push({ message: message, threadId: thread.getId(), attachments: csvAttachments });
    });
  });
  if (!candidates.length) return null;

  candidates.sort(function(left, right) {
    return right.message.getDate().getTime() - left.message.getDate().getTime();
  });
  const newestDate = candidates[0].message.getDate();
  const sources = [candidates[0]];
  let attachments = dedupePropertyAttachments_(candidates[0].attachments);

  // If Metabase split the two CSVs into separate messages, use only the nearest
  // previous message(s) inside the same batch window. This prevents old batches
  // from being mixed with the newest one.
  for (let index = 1; index < candidates.length && attachments.length < PROPERTY_IMPORT.EXPECTED_MIN_CSVS; index++) {
    const ageHours = (newestDate.getTime() - candidates[index].message.getDate().getTime()) / 3600000;
    if (ageHours > PROPERTY_IMPORT.BATCH_WINDOW_HOURS) break;
    const combined = dedupePropertyAttachments_(attachments.concat(candidates[index].attachments));
    if (combined.length > attachments.length) {
      sources.push(candidates[index]);
      attachments = combined;
    }
  }

  return {
    messages: sources,
    attachments: attachments,
    newestDate: newestDate
  };
}

// Backward-compatible diagnostic name used by older copies of this project.
function findLatestPropertyCsvMessage_() {
  return findLatestPropertyCsvBatch_();
}

function uniqueCsvAttachments_(attachments) {
  const seen = {};
  const output = [];
  (attachments || []).forEach(function(attachment) {
    if (!/\.csv$/i.test(String(attachment.getName() || ''))) return;
    const digest = Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, attachment.getBytes())
    );
    if (seen[digest]) return;
    seen[digest] = true;
    output.push(attachment);
  });
  return output;
}

function dedupePropertyAttachments_(attachments) {
  const seen = {};
  return (attachments || []).filter(function(attachment) {
    const digest = Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, attachment.getBytes())
    );
    if (seen[digest]) return false;
    seen[digest] = true;
    return true;
  });
}

/**
 * Combines every CSV into one table.
 * Columns are unioned by header name. Two rows that share a Property Code are
 * merged: a blank field is filled from the other file, and a field that already
 * has a value is kept as-is (first file wins). Rows without a Property Code are
 * kept individually and deduplicated by their full content.
 */
function combinePropertyCsvAttachments_(attachments) {
  const files = attachments.map(function(attachment) {
    const text = attachment.getDataAsString('UTF-8').replace(/^\uFEFF/, '');
    const parsed = Utilities.parseCsv(text);
    if (!parsed || !parsed.length) return { name: attachment.getName(), headers: [], rows: [] };
    return {
      name: attachment.getName(),
      headers: parsed[0].map(function(header) { return String(header || '').trim(); }),
      rows: parsed.slice(1)
    };
  }).filter(function(file) { return file.headers.length; });

  if (!files.length) throw new Error('Every CSV attachment was empty.');

  const headers = [];
  files.forEach(function(file) {
    file.headers.forEach(function(header) {
      if (header && headers.indexOf(header) === -1) headers.push(header);
    });
  });

  const propertyIndex = headers.indexOf('Property Code');
  const output = [];
  const byPropertyCode = {};
  const seenPlainRows = {};
  let mergedCount = 0;
  let filledCells = 0;

  files.forEach(function(file) {
    const sourceMap = {};
    file.headers.forEach(function(header, index) { if (header) sourceMap[header] = index; });

    file.rows.forEach(function(sourceRow) {
      const row = headers.map(function(header) {
        const index = sourceMap[header];
        return index === undefined ? '' : (sourceRow[index] === undefined ? '' : sourceRow[index]);
      });
      if (!row.some(function(value) { return String(value || '').trim() !== ''; })) return;

      const propertyCode = propertyIndex === -1 ? '' : String(row[propertyIndex] || '').trim().toUpperCase();
      if (!propertyCode) {
        const plainKey = JSON.stringify(row);
        if (seenPlainRows[plainKey]) return;
        seenPlainRows[plainKey] = true;
        output.push(row);
        return;
      }

      const existing = byPropertyCode[propertyCode];
      if (!existing) {
        byPropertyCode[propertyCode] = row;
        output.push(row);
        return;
      }

      // Same property seen in another file: fill only the fields still empty.
      let filledHere = 0;
      for (let column = 0; column < headers.length; column++) {
        const current = String(existing[column] === undefined ? '' : existing[column]).trim();
        const incoming = String(row[column] === undefined ? '' : row[column]).trim();
        if (current === '' && incoming !== '') {
          existing[column] = row[column];
          filledHere++;
        }
      }
      if (filledHere) {
        mergedCount++;
        filledCells += filledHere;
      }
    });
  });

  return { headers: headers, rows: output, mergedCount: mergedCount, filledCells: filledCells };
}

function propertySourceKey_(messages, attachments) {
  const messageIds = (messages || []).map(function(source) {
    return source.message.getId();
  }).sort();
  const fileParts = attachments.map(function(attachment) {
    const digest = Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, attachment.getBytes())
    );
    return attachment.getName() + ':' + digest;
  }).sort();
  return messageIds.join(',') + '|' + fileParts.join('|');
}

function propertySourceDetails_(source, referenceDate) {
  const emailDetails = source.messages.map(function(item) {
    return Utilities.formatDate(item.message.getDate(), 'America/Sao_Paulo', 'yyyy-MM-dd HH:mm:ss') +
      ' (message ' + item.message.getId() + ')';
  }).join('; ');
  const ageHours = (referenceDate.getTime() - source.newestDate.getTime()) / 3600000;
  const fileNames = source.attachments.map(function(attachment) { return attachment.getName(); }).join(', ');
  return 'Source email batch: ' + emailDetails + ' America/Sao_Paulo. Newest source is ' +
    ageHours.toFixed(1) + 'h old. Files: ' + fileNames + '.';
}

function replacePropertySheetData_(sheet, headers, rows) {
  const oldRows = sheet.getLastRow();
  const oldColumns = sheet.getLastColumn();
  const matrix = [headers].concat(rows);

  // Write the new dataset first. If this write fails, the previous dataset is
  // still present. Stale cells outside the new matrix are cleared only after a
  // successful write.
  sheet.getRange(1, 1, matrix.length, headers.length).setValues(matrix);
  if (oldRows > matrix.length) {
    sheet.getRange(matrix.length + 1, 1, oldRows - matrix.length, Math.max(oldColumns, headers.length)).clearContent();
  }
  if (oldColumns > headers.length) {
    sheet.getRange(1, headers.length + 1, matrix.length, oldColumns - headers.length).clearContent();
  }
}

function reportPropertyImportWarning_(reason, error) {
  try {
    if (typeof upsertWarnings_ === 'function' && typeof warningEntry_ === 'function') {
      upsertWarnings_([warningEntry_('PROPERTY_IMPORT', {}, 'ERROR', reason,
        String(error && error.stack ? error.stack : error))]);
    }
  } catch (warningError) {
    Logger.log('Property import warning could not be written: ' + warningError);
  }
}

function logPropertyImport_(functionName, startedDate, status, comment) {
  try {
    const durationSeconds = Number(((Date.now() - startedDate.getTime()) / 1000).toFixed(1));
    const spreadsheet = SpreadsheetApp.openById(PROPERTY_IMPORT.LOG_SS_ID);
    let sheet = spreadsheet.getSheetByName(PROPERTY_IMPORT.LOG_TAB);
    if (!sheet) sheet = spreadsheet.insertSheet(PROPERTY_IMPORT.LOG_TAB);
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(['Function', 'Timestamp', 'Status', 'Duration (sec)', 'Comment', 'Note']);
    }
    sheet.appendRow([functionName, startedDate, status, durationSeconds, comment || '', '']);
  } catch (error) {
    Logger.log('Property import logging failed: ' + error);
  }
}

function createPropertyImportTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    if (trigger.getHandlerFunction() === 'importPropertyOnDemandData') ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('importPropertyOnDemandData').timeBased().everyHours(1).create();
}

// Compatibility alias for the function name used by the earlier standalone file.
function createPropOnDemandTrigger() {
  createPropertyImportTrigger();
}

function inspectLatestPropertyCsv() {
  const source = findLatestPropertyCsvBatch_();
  if (!source) {
    Logger.log('No eligible Property On Demand source email found.');
    return;
  }
  Logger.log(propertySourceDetails_(source, new Date()));
}
