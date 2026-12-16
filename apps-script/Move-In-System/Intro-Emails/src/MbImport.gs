/**
 * Import MB00001.
 *
 * Pulls the CSV attachment from the MOST RECENT Gmail message whose subject is
 * exactly "Move In Intro Email [Database Automation]".
 *
 * Reliability measures:
 * - Searches Gmail without depending on a label.
 * - Remembers the source thread ID and refreshes that thread on every run.
 * - Scans every message inside every candidate thread.
 * - Compares message dates globally and selects the newest eligible message.
 * - Logs the source email timestamp, age, CSV filename, message ID and thread ID.
 * - Rewrites MB00001 only for a new message, unless the destination tab is empty.
 *
 * This script must run under the Gmail account that receives the Metabase emails.
 */

const MB_IMPORT = {
  MAIN_SS_ID: 'YOUR_SHEET_ID',
  MB_TAB: 'MB00001',
  LOG_SS_ID: 'YOUR_SHEET_ID',
  LOG_TAB: 'Metabase Data',
  SUBJECT: 'Move In Intro Email [Database Automation]',
  SEARCH_DAYS: 7,
  MAX_AGE_HOURS: 6,
  TIME_ZONE: 'America/Sao_Paulo',
  SEARCH_LIMIT: 100,
  LAST_MESSAGE_PROPERTY: 'MB_LAST_MSG_ID',
  SOURCE_THREAD_PROPERTY: 'MB_SOURCE_THREAD_ID',
  SOURCE_TIMESTAMP_PROPERTY: 'MB_LAST_SOURCE_EMAIL_TIMESTAMP',
  // Only these columns are structurally required. Every other field is optional
  // enrichment and a blank value must not stop an eligible email from sending.
  REQUIRED_HEADERS: ['PO Number', 'Booking Code', 'Email Contact']
};

function importMoveInMbData() {
  const started = new Date();
  const functionName = 'importMoveInMbData';

  try {
    const properties = PropertiesService.getScriptProperties();
    const source = findLatestMoveInCsv_(properties);

    if (!source) {
      reportMbImportWarning_('No eligible MB00001 source email was found',
        'Expected exact subject: ' + MB_IMPORT.SUBJECT + '.');
      logImport_(functionName, started, 'ERROR',
        'No email was found with the exact subject "' + MB_IMPORT.SUBJECT +
        '" and a CSV attachment within the last ' + MB_IMPORT.SEARCH_DAYS +
        ' days. Confirm that this script is running under the receiving Gmail account.');
      return;
    }

    // Save the source thread immediately. Future runs will refresh it directly,
    // which avoids waiting for Gmail search indexing when a new message joins the thread.
    properties.setProperty(MB_IMPORT.SOURCE_THREAD_PROPERTY, source.threadId);
    properties.setProperty(MB_IMPORT.SOURCE_TIMESTAMP_PROPERTY, source.messageDate.toISOString());

    const sourceDetails = sourceLogDetails_(source, started);
    const ageHours = Math.max(0, (started.getTime() - source.messageDate.getTime()) / 3600000);
    const ageWarning = ageHours > MB_IMPORT.MAX_AGE_HOURS;
    const lastMessageId = properties.getProperty(MB_IMPORT.LAST_MESSAGE_PROPERTY) || '';
    const isNewMessage = source.messageId !== lastMessageId;

    const spreadsheet = SpreadsheetApp.openById(MB_IMPORT.MAIN_SS_ID);
    let sheet = spreadsheet.getSheetByName(MB_IMPORT.MB_TAB);
    if (!sheet) sheet = spreadsheet.insertSheet(MB_IMPORT.MB_TAB);
    const destinationIsEmpty = sheet.getLastRow() < 2;

    if (!isNewMessage && !destinationIsEmpty) {
      logImport_(functionName, started, 'REVIEW',
        'No new source email; MB00001 was not rewritten. ' + sourceDetails +
        (ageWarning ? ' | WARNING: source may be stale.' : ''));
      return;
    }

    const csvText = source.attachment.getDataAsString('UTF-8').replace(/^\uFEFF/, '');
    const rows = Utilities.parseCsv(csvText);
    if (!rows || rows.length < 2) {
      reportMbImportWarning_('The newest MB00001 CSV is empty', sourceDetails);
      logImport_(functionName, started, 'REVIEW',
        'The selected CSV is empty or contains only a header. ' + sourceDetails);
      return;
    }

    const maximumColumns = rows.reduce(function(maximum, row) {
      return Math.max(maximum, row.length);
    }, 0);
    const normalizedRows = rows.map(function(row) {
      const normalized = row.slice();
      while (normalized.length < maximumColumns) normalized.push('');
      return normalized;
    });

    const headers = normalizedRows[0].map(function(header) { return String(header || '').trim(); });
    const missingHeaders = MB_IMPORT.REQUIRED_HEADERS.filter(function(header) {
      return headers.indexOf(header) === -1;
    });
    if (missingHeaders.length) {
      throw new Error('The newest MB00001 CSV is missing required header(s): ' +
        missingHeaders.join(', ') + '. Existing sheet data was preserved.');
    }
    normalizedRows[0] = headers;

    const bookingIndex = headers.indexOf('Booking Code');
    const emailIndex = headers.indexOf('Email Contact');
    const bookingCounts = {};
    let blankEmailCount = 0;
    let dataRowCount = 0;
    for (let row = 1; row < normalizedRows.length; row++) {
      const booking = String(normalizedRows[row][bookingIndex] || '').trim().toUpperCase();
      if (booking) bookingCounts[booking] = Number(bookingCounts[booking] || 0) + 1;
      dataRowCount++;
      if (emailIndex !== -1 && String(normalizedRows[row][emailIndex] || '').trim() === '') blankEmailCount++;
    }
    const duplicateBookings = Object.keys(bookingCounts).filter(function(booking) {
      return bookingCounts[booking] > 1;
    });

    replaceMbSheetData_(sheet, normalizedRows, maximumColumns);
    properties.setProperty(MB_IMPORT.LAST_MESSAGE_PROPERTY, source.messageId);

    const reason = isNewMessage ? 'new source email' : 'destination tab was empty';
    const status = ageWarning || duplicateBookings.length ? 'REVIEW' : 'OK';
    const duplicateNote = duplicateBookings.length
      ? ' | WARNING: ' + duplicateBookings.length + ' duplicated Booking Code(s): ' + duplicateBookings.slice(0, 20).join(', ') +
        (duplicateBookings.length > 20 ? ' ...' : '')
      : '';
    const emailNote = dataRowCount
      ? ' | Email Contact blank in ' + blankEmailCount + '/' + dataRowCount + ' row(s) (' +
        Math.round(1000 * blankEmailCount / dataRowCount) / 10 + '%); the fallback sources cover these.'
      : '';
    if (duplicateBookings.length) {
      reportMbImportWarning_('Duplicate Booking Codes found in MB00001',
        duplicateBookings.length + ' duplicated code(s). The queue monitor will not use an ambiguous match.');
    }
    logImport_(functionName, started, status,
      'Imported ' + (normalizedRows.length - 1) + ' row(s) into "' + MB_IMPORT.MB_TAB +
      '" using a ' + reason + '. ' + sourceDetails +
      (ageWarning ? ' | WARNING: source may be stale.' : '') + duplicateNote + emailNote);

    // Compatibility hook: when LIVE is enabled, the queue monitor can immediately
    // reconsider rows that were waiting for MB00001.
    try {
      reEnrichSlackRows_();
    } catch (error) {
      logImport_('reEnrich(after import)', started, 'REVIEW',
        'MB00001 imported successfully, but queue reprocessing failed: ' + error);
    }
  } catch (error) {
    reportMbImportWarning_('MB00001 import failed', error);
    logImport_(functionName, started, 'ERROR',
      String(error && error.stack ? error.stack : error));
  }
}

function replaceMbSheetData_(sheet, rows, columnCount) {
  const oldRows = sheet.getLastRow();
  const oldColumns = sheet.getLastColumn();

  // Write first so a failed setValues call does not erase the previous import.
  sheet.getRange(1, 1, rows.length, columnCount).setValues(rows);
  if (oldRows > rows.length) {
    sheet.getRange(rows.length + 1, 1, oldRows - rows.length, Math.max(oldColumns, columnCount)).clearContent();
  }
  if (oldColumns > columnCount) {
    sheet.getRange(1, columnCount + 1, rows.length, oldColumns - columnCount).clearContent();
  }
}

function reportMbImportWarning_(reason, details) {
  try {
    if (typeof upsertWarnings_ === 'function' && typeof warningEntry_ === 'function') {
      upsertWarnings_([warningEntry_('MB00001_IMPORT', {}, 'ERROR', reason,
        String(details && details.stack ? details.stack : details))]);
    }
  } catch (warningError) {
    Logger.log('MB00001 import warning could not be written: ' + warningError);
  }
}

/**
 * Returns the most recent exact-subject message with a CSV attachment.
 * The remembered source thread is checked first, then Gmail search results are added.
 */
function findLatestMoveInCsv_(properties) {
  const candidateThreads = [];
  const seenThreadIds = {};

  function addThread(thread) {
    if (!thread) return;
    const threadId = thread.getId();
    if (!threadId || seenThreadIds[threadId]) return;
    seenThreadIds[threadId] = true;
    try { GmailApp.refreshThread(thread); } catch (error) {}
    candidateThreads.push(thread);
  }

  const rememberedThreadId = properties.getProperty(MB_IMPORT.SOURCE_THREAD_PROPERTY);
  if (rememberedThreadId) {
    try { addThread(GmailApp.getThreadById(rememberedThreadId)); }
    catch (error) { Logger.log('Remembered Gmail thread could not be loaded: ' + error); }
  }

  const query = 'in:anywhere subject:"' + MB_IMPORT.SUBJECT +
    '" has:attachment newer_than:' + MB_IMPORT.SEARCH_DAYS + 'd';
  GmailApp.search(query, 0, MB_IMPORT.SEARCH_LIMIT).forEach(addThread);

  let latest = null;
  let eligibleMessageCount = 0;

  candidateThreads.forEach(function(thread) {
    thread.getMessages().forEach(function(message) {
      if (String(message.getSubject() || '').trim() !== MB_IMPORT.SUBJECT) return;

      const csvAttachments = message.getAttachments().filter(function(attachment) {
        return /\.csv$/i.test(String(attachment.getName() || '').trim());
      });
      if (!csvAttachments.length) return;

      eligibleMessageCount++;
      const messageDate = message.getDate();
      if (!latest || messageDate.getTime() > latest.messageDate.getTime()) {
        latest = {
          message: message,
          attachment: csvAttachments[0],
          messageId: message.getId(),
          threadId: thread.getId(),
          messageDate: messageDate,
          attachmentName: csvAttachments[0].getName(),
          candidateThreadCount: candidateThreads.length,
          eligibleMessageCount: eligibleMessageCount
        };
      }
    });
  });

  if (latest) {
    latest.candidateThreadCount = candidateThreads.length;
    latest.eligibleMessageCount = eligibleMessageCount;
  }
  return latest;
}

function sourceLogDetails_(source, referenceDate) {
  const timestamp = Utilities.formatDate(
    source.messageDate,
    MB_IMPORT.TIME_ZONE,
    'yyyy-MM-dd HH:mm:ss z'
  );
  const ageMinutes = Math.max(0, Math.round(
    (referenceDate.getTime() - source.messageDate.getTime()) / 60000
  ));
  const ageText = ageMinutes < 120
    ? ageMinutes + ' minute(s) old'
    : (ageMinutes / 60).toFixed(1) + ' hour(s) old';

  return 'Source email: ' + timestamp +
    ' | Age: ' + ageText +
    ' | CSV: "' + source.attachmentName + '"' +
    ' | Message ID: ' + source.messageId +
    ' | Thread ID: ' + source.threadId +
    ' | Candidate threads scanned: ' + source.candidateThreadCount +
    ' | Eligible exact-subject messages scanned: ' + source.eligibleMessageCount;
}

/** Log for data automations -> "Metabase Data" tab. */
function logImport_(functionName, startedDate, status, comment) {
  try {
    const durationSeconds = Number(((Date.now() - startedDate.getTime()) / 1000).toFixed(1));
    const logSpreadsheet = SpreadsheetApp.openById(MB_IMPORT.LOG_SS_ID);
    let logSheet = logSpreadsheet.getSheetByName(MB_IMPORT.LOG_TAB);
    if (!logSheet) logSheet = logSpreadsheet.insertSheet(MB_IMPORT.LOG_TAB);
    if (logSheet.getLastRow() === 0) {
      logSheet.appendRow(['Function', 'Timestamp', 'Status', 'Duration (sec)', 'Comment', 'Note']);
    }
    logSheet.appendRow([functionName, startedDate, status, durationSeconds, comment || '', '']);
  } catch (error) {
    Logger.log('logImport_ failed: ' + error);
  }
}

/** Creates/recreates the time trigger. Run once. */
function createMbImportTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    if (trigger.getHandlerFunction() === 'importMoveInMbData') ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('importMoveInMbData').timeBased().everyMinutes(30).create();
}

/** Diagnostic: logs the latest eligible source without importing it. */
function inspectLatestMoveInCsv() {
  const source = findLatestMoveInCsv_(PropertiesService.getScriptProperties());
  if (!source) {
    Logger.log('No eligible source email found.');
    return;
  }
  Logger.log(sourceLogDetails_(source, new Date()));
}
