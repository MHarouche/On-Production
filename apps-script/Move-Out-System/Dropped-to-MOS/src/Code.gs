/***** CONFIG (DROPPED SYNC) *****/
// SOURCE (US Rent Payments)
const DROP_SOURCE_SS_ID = 'YOUR_SHEET_ID';
const DROP_SOURCE_SHEET_NAME = 'OnDemand';

// DESTINATION (On Demand Move-Outs)
const DROP_DEST_SS_ID = 'YOUR_SHEET_ID';
const DROP_DEST_DROPPED = 'Dropped';
const DROP_DEST_RELOAPP = 'Dropped Relo/App';

// Expected headers (source)
const DROP_HEADER_CITY_PO = 'City-PO';
const DROP_HEADER_STATUS  = 'Status';
const DROP_HEADER_TYPE    = 'Type';

// Rule header (source)
const DROP_HEADER_AUTOPAY_REVIEW = 'AutoPay Setup until / Review Date';

// Destination headers (relo/app defaults)
const DROP_DEST_HEADER_SD_AMOUNT = 'SD amount';
const DROP_DEST_HEADER_PROPERTY_SETTLED = 'Property Settled';
const DROP_DEST_HEADER_REFUND_BALANCE = 'Refund / Balance';

// Values to auto-fill (when SD amount is blank)
const DROP_DEFAULT_PROPERTY_SETTLED = 'Yes with no MOS';
const DROP_DEFAULT_REFUND_BALANCE = 'No Balance/Refund';

// Dropped Log backup
const DROP_DEST_LOG_TAB = 'Dropped Log';
const DROP_SOURCE_HEADER_LANDLORD = 'Landlord - Building';
const DROP_LOG_HEADERS = ['City-PO', 'Tab', 'Landlord - Building', 'Date added'];

// LOG EMAIL CONFIG
const DROP_LOG_RECIPIENTS = [
  'you@example.com',
  'manager@example.com',
  'teammate.a@example.com'
];
const DROP_TZ = 'America/Sao_Paulo';

// Shared queue between jobs (City-POs that should be deleted from USRP)
const DROP_DELETE_QUEUE_KEY = 'DROP_DELETE_QUEUE_CITYPOS_v9';

// Cleanup state (persists across passes)
const DROP_CLEANUP_STATE_KEY = 'DROP_CLEANUP_STATE_v9';

// Soft locks (best-effort: try briefly; proceed if not acquired)
const DROP_LOCK_SOFT_WAIT_MS = 15000; // 15s
const DROP_LOCK_STEP_MS = 3000;       // retry every 3s

/***** CLEANUP TUNING *****/
const DROP_CLEANUP_CHUNK_SIZE = 75;
const DROP_CLEANUP_MAX_RUNTIME_MS = 4 * 60 * 1000; // per pass
const DROP_CLEANUP_MAX_PASSES = 5; // up to 5 attempts total (30 min apart)

// Do not delete if edited in last 60 seconds (tracked via onEdit)
const DROP_RECENT_EDIT_WINDOW_MS = 60 * 1000;
const DROP_RECENT_EDITS_KEY = 'DROP_RECENT_EDITS_CITYPO_v1';
const DROP_RECENT_EDITS_TTL_MS = 24 * 60 * 60 * 1000;
const DROP_JOB2_NOTE_LIMIT = 250;

/* ====================================================================== */
/* =============================== JOB 1 ================================ */
/* ====================================================================== */
/**
 * Job 1 — Sync / Append
 * - Evaluate only rows with Status="dropped"
 * - Rule A (Payment Set-In vs Month-Year, strict adjacency):
 *     If Month-Year column has a value AND the immediately-left "Payment set in ..." cell is blank => skip (exception)
 * - Rule B (AutoPay review):
 *     Skip if AutoPay Setup until / Review Date == "NED"
 *     Skip if AutoPay review date is AFTER the current month (>= first day of next month)
 * - Append eligible City-POs to Move-Outs tabs (Dropped / Dropped Relo/App)
 * - NEW: For rows appended to Dropped Relo/App:
 *     If SD amount is blank => set Property Settled + Refund/Balance defaults
 * - Build deletion queue for Job 2 (includes appended POs and POs already present in Move-Outs)
 * - Send ONE email log at end
 */
function syncOnDemandDrops() {
  const lock = LockService.getScriptLock();
  const lockInfo = drop_tryLockSoft_(lock, DROP_LOCK_SOFT_WAIT_MS, DROP_LOCK_STEP_MS, 'Job 1');
  const notes = [];

  if (!lockInfo.locked) {
    notes.push({
      cityPO: '',
      note: `Warning: Job 1 could not acquire script lock within ${Math.round(DROP_LOCK_SOFT_WAIT_MS / 1000)}s. Proceeding best-effort.`
    });
  }

  try {
    const srcSS = SpreadsheetApp.openById(DROP_SOURCE_SS_ID);
    const srcSheet = srcSS.getSheetByName(DROP_SOURCE_SHEET_NAME);
    if (!srcSheet) throw new Error(`Source tab "${DROP_SOURCE_SHEET_NAME}" not found.`);

    const lastRow = srcSheet.getLastRow();
    const lastCol = srcSheet.getLastColumn();

    if (lastRow < 2) {
      drop_setDeleteQueue_([]);
      drop_clearCleanupState_();

      sendDropSyncLogEmail_Job1(
        [],
        [],
        [],
        null,
        notes.concat([{ cityPO: '', note: 'No data to process (headers only). Queue cleared and cleanup state reset.' }])
      );
      return;
    }

    const srcValues = srcSheet.getRange(1, 1, lastRow, lastCol).getValues();
    const headers = srcValues[0].map(drop_asText);

    const idxCity    = drop_findIndex(headers, DROP_HEADER_CITY_PO, 0);
    const idxStatus  = drop_findIndex(headers, DROP_HEADER_STATUS, 9);
    const idxType    = drop_findIndex(headers, DROP_HEADER_TYPE, 12);
    const idxAutoPay = drop_findIndex(headers, DROP_HEADER_AUTOPAY_REVIEW, -1);

    // Build strict adjacency pairs: [Payment set in ...] immediately left of [Mon-YYYY]
    const paymentPairs = drop_buildPaymentPairsStrict(headers);

    // Determine "after current month" boundary
    const firstDayThisMonth = new Date();
    firstDayThisMonth.setDate(1);
    firstDayThisMonth.setHours(0, 0, 0, 0);
    const firstDayNextMonth = new Date(firstDayThisMonth);
    firstDayNextMonth.setMonth(firstDayNextMonth.getMonth() + 1);

    // Destination
    const destSS = SpreadsheetApp.openById(DROP_DEST_SS_ID);
    const droppedSheet = destSS.getSheetByName(DROP_DEST_DROPPED);
    const reloSheet = destSS.getSheetByName(DROP_DEST_RELOAPP);
    if (!droppedSheet || !reloSheet) throw new Error('Destination sheet not found (Dropped or Dropped Relo/App).');

    const existingDropped = drop_getExistingKeysColA(droppedSheet);
    const existingRelo = drop_getExistingKeysColA(reloSheet);

    const addedDropped = [];
    const addedRelo = [];
    const exceptions = [];
    const deleteQueue = [];

    let droppedEvaluated = 0;

    for (let r = 1; r < srcValues.length; r++) {
      const row = srcValues[r];

      const cityPO = drop_asText(row[idxCity]);
      const status = drop_normalizeStatus(row[idxStatus]);
      const type   = drop_normalizeType(row[idxType]);

      if (!cityPO) continue;
      if (status !== 'dropped') continue;

      droppedEvaluated++;

      const reasons = [];

      // Rule A: Payment Set-In blank AND paired Month-Year has value (strict adjacency)
      if (drop_shouldSkipByPaymentSetInRule(row, paymentPairs)) {
        reasons.push('Payment set in is blank AND the paired Month-Year column has a value');
      }

      // Rule B: AutoPay blocks
      const autoPayCheck = drop_checkAutoPayReviewRule(row, idxAutoPay, firstDayNextMonth);
      if (!autoPayCheck.ok) reasons.push(autoPayCheck.reason);

      if (reasons.length > 0) {
        exceptions.push({ cityPO, note: `Not transferred: ${reasons.join(' | ')}` });
        continue;
      }

      // If already exists in Move-Outs: do not append; but still queue for deletion
      const existsInDropped = existingDropped.has(cityPO);
      const existsInRelo = existingRelo.has(cityPO);
      if (existsInDropped || existsInRelo) {
        const where =
          existsInDropped && existsInRelo ? 'both tabs' :
          existsInDropped ? `"${DROP_DEST_DROPPED}"` :
          `"${DROP_DEST_RELOAPP}"`;

        exceptions.push({
          cityPO,
          note: `Not appended (already exists in Move-Outs ${where}). Added to deletion queue for cleanup.`
        });

        deleteQueue.push(cityPO);
        continue;
      }

      // Append target
      const isRelo = (type === 'relo/app');
      if (isRelo) {
        addedRelo.push(cityPO);
        existingRelo.add(cityPO);
      } else {
        addedDropped.push(cityPO);
        existingDropped.add(cityPO);
      }

      deleteQueue.push(cityPO);
    }

    // Write to destination
    if (addedDropped.length > 0) {
      droppedSheet.getRange(droppedSheet.getLastRow() + 1, 1, addedDropped.length, 1)
        .setValues(addedDropped.map(p => [p]));
    }

    // For Relo/App: write + apply defaults (based on SD amount blank)
    if (addedRelo.length > 0) {
      const startRow = reloSheet.getLastRow() + 1;
      reloSheet.getRange(startRow, 1, addedRelo.length, 1)
        .setValues(addedRelo.map(p => [p]));

      // NEW RULE: if SD amount blank => set Property Settled + Refund/Balance defaults
      drop_applyReloDefaultsIfSDAmountBlank_(reloSheet, startRow, addedRelo.length);
    }

    // Persist queue for job 2 and reset cleanup state (fresh cycle)
    const uniqueQueue = drop_uniqueKeepOrder_(deleteQueue);
    drop_setDeleteQueue_(uniqueQueue);
    drop_clearCleanupState_();

    // NEW: append transferred rows to "Dropped Log"
    drop_appendToDroppedLog_(destSS, headers, srcValues, addedDropped, addedRelo, idxCity, idxType);

    exceptions.unshift({
      cityPO: '',
      note: `Dropped evaluated: ${droppedEvaluated}. Added: ${addedDropped.length + addedRelo.length}. Deletion queue: ${uniqueQueue.length}.`
    });

    sendDropSyncLogEmail_Job1(
      addedDropped,
      addedRelo,
      uniqueQueue,
      null,
      notes.concat(exceptions)
    );

  } catch (err) {
    sendDropSyncLogEmail_Job1([], [], [], err, [{
      cityPO: '',
      note: 'Job 1 failed. Queue/state were not cleared to avoid losing pending deletions.'
    }]);
  } finally {
    if (lockInfo.locked) lock.releaseLock();
  }
}

/* ====================================================================== */
/* =============================== JOB 2 ================================ */
/* ====================================================================== */
/**
 * Job 2 — Cleanup / Delete from USRP
 * - Runs up to 5 times (fixed daily triggers, 30 minutes apart)
 * - Does NOT create/disable triggers
 * - Continues from stored state across passes
 * - Skips deleting a PO if it was edited in the last 60 seconds
 * - Sends ONE final email:
 *    - when everything is deleted (can be pass #1, #2, etc.), OR
 *    - when pass #5 completes (even if some remain)
 * - Final log includes per-pass deleted / skipped / remaining
 */
function cleanupOnDemandDropsFromUSRP() {
  const lock = LockService.getScriptLock();
  const lockInfo = drop_tryLockSoft_(lock, DROP_LOCK_SOFT_WAIT_MS, DROP_LOCK_STEP_MS, 'Job 2');

  const runNotes = [];
  if (!lockInfo.locked) {
    runNotes.push({
      cityPO: '',
      note: `Warning: Job 2 could not acquire script lock within ${Math.round(DROP_LOCK_SOFT_WAIT_MS / 1000)}s. Proceeding best-effort.`
    });
  }

  const startTs = Date.now();

  try {
    drop_pruneRecentEdits_();

    const srcSS = SpreadsheetApp.openById(DROP_SOURCE_SS_ID);
    const srcSheet = srcSS.getSheetByName(DROP_SOURCE_SHEET_NAME);
    if (!srcSheet) throw new Error(`Source tab "${DROP_SOURCE_SHEET_NAME}" not found.`);

    const lastCol = srcSheet.getLastColumn();
    const headers = srcSheet.getRange(1, 1, 1, lastCol).getValues()[0].map(drop_asText);
    const idxCity = drop_findIndex(headers, DROP_HEADER_CITY_PO, -1);
    if (idxCity < 0) throw new Error('Cleanup failed: "City-PO" header not found.');

    // Load or initialize state
    let state = drop_getCleanupState_();
    if (!state) {
      const queue = drop_getDeleteQueue_();
      if (queue.length === 0) {
        Logger.log('Cleanup: queue empty. Nothing to delete.');
        return;
      }

      state = {
        originalQueue: queue.slice(),
        remainingSet: queue.map(v => drop_asText(v).toLowerCase()).filter(Boolean),
        deletedSet: [],
        skippedRecentEdits: [],
        passSummaries: [],
        passes: 0,
        startedAt: new Date().toISOString()
      };
      drop_setCleanupState_(state);
    }

    // Start pass
    state.passes = Number(state.passes || 0) + 1;

    const remaining = new Set(state.remainingSet || []);
    const deleted = new Set(state.deletedSet || []);
    const skippedNotes = Array.isArray(state.skippedRecentEdits) ? state.skippedRecentEdits : [];
    const passSummaries = Array.isArray(state.passSummaries) ? state.passSummaries : [];
    const recentEditsMap = drop_getRecentEditsMap_();

    let deletedThisRun = 0;
    let skippedThisRun = 0;
    let scannedChunks = 0;

    // Scan bottom -> top in chunks
    let cursorRow = srcSheet.getLastRow();

    while (cursorRow >= 2 && remaining.size > 0) {
      if (Date.now() - startTs > DROP_CLEANUP_MAX_RUNTIME_MS) break;

      const currentLast = srcSheet.getLastRow();
      cursorRow = Math.min(cursorRow, currentLast);

      const startRow = Math.max(2, cursorRow - DROP_CLEANUP_CHUNK_SIZE + 1);
      const numRows = cursorRow - startRow + 1;
      if (numRows <= 0) {
        cursorRow = startRow - 1;
        break;
      }

      const block = srcSheet.getRange(startRow, idxCity + 1, numRows, 1).getValues();
      const keys = block.map(r => drop_asText(r[0]).toLowerCase());

      scannedChunks++;

      const rowsToDelete = [];
      const nowMs = Date.now();

      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (!key) continue;
        if (!remaining.has(key)) continue;

        const lastEditMs = recentEditsMap[key];
        if (lastEditMs && (nowMs - lastEditMs) < DROP_RECENT_EDIT_WINDOW_MS) {
          skippedThisRun++;
          if (skippedNotes.length < DROP_JOB2_NOTE_LIMIT) {
            const ageSec = Math.max(0, Math.floor((nowMs - lastEditMs) / 1000));
            skippedNotes.push({
              cityPO: key.toUpperCase(),
              note: `Skipped delete: edited ${ageSec}s ago (within 60s window). Will retry in next pass.`
            });
          }
          continue;
        }

        rowsToDelete.push(startRow + i);
        remaining.delete(key);
        deleted.add(key);
        deletedThisRun++;
      }

      if (rowsToDelete.length > 0) {
        rowsToDelete.sort((a, b) => b - a);
        const blocks = drop_groupContiguousRowBlocks_(rowsToDelete);

        blocks.forEach(b => {
          const currentLast2 = srcSheet.getLastRow();
          if (b.start <= currentLast2) {
            const maxCount = currentLast2 - b.start + 1;
            srcSheet.deleteRows(b.start, Math.min(b.count, maxCount));
          }
        });
      }

      cursorRow = startRow - 1;

      // Persist frequently
      state.remainingSet = Array.from(remaining);
      state.deletedSet = Array.from(deleted);
      state.skippedRecentEdits = skippedNotes;
      drop_setCleanupState_(state);
    }

    passSummaries.push({
      pass: state.passes,
      scannedChunks,
      deletedThisRun,
      skippedThisRun,
      remainingAfter: remaining.size,
      endedAt: new Date().toISOString()
    });

    state.passSummaries = passSummaries;
    state.remainingSet = Array.from(remaining);
    state.deletedSet = Array.from(deleted);
    state.skippedRecentEdits = skippedNotes;
    drop_setCleanupState_(state);

    const finished = (remaining.size === 0);
    const exhausted = (state.passes >= DROP_CLEANUP_MAX_PASSES);

    // Send ONE final email when finished OR when exhausted (pass #5)
    if (finished || exhausted) {
      const original = (state.originalQueue || []).map(drop_asText).filter(Boolean);
      const deletedArrAll = Array.from(deleted).map(k => k.toUpperCase()).sort();

      const deletedKeySet = new Set(Array.from(deleted)); // lowercase keys
      const notFoundArr = original
        .filter(v => !deletedKeySet.has(drop_asText(v).toLowerCase()))
        .sort();

      const summaryNotes = []
        .concat(runNotes)
        .concat([{
          cityPO: '',
          note: `Cleanup final status: ${finished ? 'COMPLETED' : 'STOPPED (max passes reached)'} | Passes used: ${state.passes}/${DROP_CLEANUP_MAX_PASSES} | Original queue: ${original.length} | Deleted total: ${deletedArrAll.length} | Not found: ${notFoundArr.length}`
        }])
        .concat(passSummaries.map(s => ({
          cityPO: '',
          note: `Pass #${s.pass}: chunks=${s.scannedChunks}, deleted=${s.deletedThisRun}, skippedRecentEdits=${s.skippedThisRun}, remainingAfter=${s.remainingAfter}`
        })))
        .concat(skippedNotes.slice(0, DROP_JOB2_NOTE_LIMIT));

      sendDropSyncLogEmail_Job2(deletedArrAll, notFoundArr, null, summaryNotes);

      // End cycle
      drop_setDeleteQueue_([]);
      drop_clearCleanupState_();
      return;
    }

    // Not finished yet: NO email. Next trigger continues.
    Logger.log(`Cleanup pass #${state.passes} finished (partial). Remaining: ${remaining.size}. Next scheduled pass will continue.`);
    return;

  } catch (err) {
    const state = drop_getCleanupState_();
    const passes = state ? Number(state.passes || 0) : 0;

    // Only email if we're at/after max passes; otherwise retry on next trigger
    if (passes >= DROP_CLEANUP_MAX_PASSES) {
      sendDropSyncLogEmail_Job2([], [], err, runNotes.concat([{
        cityPO: '',
        note: 'Cleanup ended with an error at max passes. Queue/state cleared to avoid endless cycle.'
      }]));
      drop_setDeleteQueue_([]);
      drop_clearCleanupState_();
      return;
    }

    Logger.log(`Cleanup error (pass ${passes}). Will retry on next scheduled pass. Error: ${err && err.message ? err.message : err}`);
    return;

  } finally {
    if (lockInfo.locked) lock.releaseLock();
  }
}

/* ====================================================================== */
/* =============================== onEdit =============================== */
/* ====================================================================== */
/**
 * Tracks edits in USRP OnDemand rows so cleanup can skip rows edited in last 60s.
 */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const sheet = e.range.getSheet();
    if (!sheet) return;

    if (sheet.getName() !== DROP_SOURCE_SHEET_NAME) return;
    if (sheet.getParent().getId() !== DROP_SOURCE_SS_ID) return;

    const row = e.range.getRow();
    if (row < 2) return;

    const lastCol = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(drop_asText);
    const idxCity = drop_findIndex(headers, DROP_HEADER_CITY_PO, -1);
    if (idxCity < 0) return;

    const cityPO = drop_asText(sheet.getRange(row, idxCity + 1).getValue()).toLowerCase();
    if (!cityPO) return;

    const map = drop_getRecentEditsMap_();
    map[cityPO] = Date.now();
    PropertiesService.getScriptProperties().setProperty(DROP_RECENT_EDITS_KEY, JSON.stringify(map));

  } catch (err) {
    Logger.log(`onEdit tracker error: ${err && err.message ? err.message : err}`);
  }
}

/* ====================================================================== */
/* ============================ HELPERS / RULES ========================== */
/* ====================================================================== */
function drop_asText(v) { return v == null ? '' : String(v).trim(); }
function drop_normalizeStatus(v) { return drop_asText(v).toLowerCase(); }
function drop_normalizeType(v) {
  const c = drop_asText(v).toLowerCase().replace(/\s+/g, '');
  return c.replace(/[^\w]/g, '') === 'reloapp' ? 'relo/app' : drop_asText(v).toLowerCase();
}
function drop_findIndex(headers, name, fallback) {
  const n = String(name || '').toLowerCase();
  const i = headers.findIndex(h => String(h || '').toLowerCase() === n);
  return i >= 0 ? i : fallback;
}
function drop_getExistingKeysColA(sheet) {
  const last = sheet.getLastRow();
  if (last < 2) return new Set();
  const vals = sheet.getRange(2, 1, last - 1, 1).getValues();
  const set = new Set();
  vals.forEach(r => { const k = drop_asText(r[0]); if (k) set.add(k); });
  return set;
}

/***** RULE A — Payment set in vs Month-Year (STRICT ADJACENCY) *****/
function drop_isMonthYearHeader(h) {
  return /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[\s\-\/]\d{4}$/i.test(String(h || '').trim());
}
function drop_buildPaymentPairsStrict(headers) {
  const pairs = [];
  const lower = headers.map(h => String(h || '').toLowerCase());

  for (let i = 0; i < headers.length; i++) {
    if (!drop_isMonthYearHeader(headers[i])) continue;
    if (i > 0 && lower[i - 1].includes('payment set in')) {
      pairs.push({ idxSet: i - 1, idxAmount: i });
    }
  }
  return pairs;
}
function drop_shouldSkipByPaymentSetInRule(row, pairs) {
  if (!pairs || pairs.length === 0) return false;
  return pairs.some(p => {
    const setVal = drop_asText(row[p.idxSet]);       // BLANK only
    const monthVal = drop_asText(row[p.idxAmount]);  // has value
    return (!setVal) && !!monthVal;
  });
}

/***** RULE B — AutoPay review *****/
function drop_parseDate(v) {
  if (v instanceof Date && !isNaN(v.getTime())) return v;
  const s = drop_asText(v);
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
function drop_checkAutoPayReviewRule(row, idxAutoPay, firstDayNextMonth) {
  if (idxAutoPay < 0) return { ok: true };

  const raw = drop_asText(row[idxAutoPay]);
  if (!raw) return { ok: true };

  if (raw.toUpperCase() === 'NED') {
    return { ok: false, reason: 'AutoPay Setup until / Review Date is NED' };
  }

  const d = drop_parseDate(raw);
  if (!d) return { ok: true };

  if (d >= firstDayNextMonth) {
    return { ok: false, reason: `AutoPay Setup until / Review Date is after the current month ("${raw}")` };
  }

  return { ok: true };
}

/***** NEW: Apply defaults on Dropped Relo/App when SD amount is blank *****/
function drop_applyReloDefaultsIfSDAmountBlank_(reloSheet, startRow, numRows) {
  // Read destination headers
  const lastCol = reloSheet.getLastColumn();
  const destHeaders = reloSheet.getRange(1, 1, 1, lastCol).getValues()[0].map(drop_asText);

  const idxSd = drop_findIndex(destHeaders, DROP_DEST_HEADER_SD_AMOUNT, -1);
  const idxSettled = drop_findIndex(destHeaders, DROP_DEST_HEADER_PROPERTY_SETTLED, -1);
  const idxRefund = drop_findIndex(destHeaders, DROP_DEST_HEADER_REFUND_BALANCE, -1);

  if (idxSd < 0 || idxSettled < 0 || idxRefund < 0) {
    Logger.log(`Relo defaults skipped: missing dest headers. SD:${idxSd} Settled:${idxSettled} Refund:${idxRefund}`);
    return;
  }

  // Read SD amount + current values in target columns for the new rows
  const sdVals = reloSheet.getRange(startRow, idxSd + 1, numRows, 1).getValues();
  const settledVals = reloSheet.getRange(startRow, idxSettled + 1, numRows, 1).getValues();
  const refundVals = reloSheet.getRange(startRow, idxRefund + 1, numRows, 1).getValues();

  const newSettled = [];
  const newRefund = [];

  for (let i = 0; i < numRows; i++) {
    const sd = drop_asText(sdVals[i][0]);
    const currentSettled = drop_asText(settledVals[i][0]);
    const currentRefund = drop_asText(refundVals[i][0]);

    if (!sd) {
      // Only set defaults if blank; preserve any existing values if already filled by someone/something
      newSettled.push([currentSettled ? currentSettled : DROP_DEFAULT_PROPERTY_SETTLED]);
      newRefund.push([currentRefund ? currentRefund : DROP_DEFAULT_REFUND_BALANCE]);
    } else {
      // SD exists => keep as-is (do not overwrite)
      newSettled.push([currentSettled]);
      newRefund.push([currentRefund]);
    }
  }

  reloSheet.getRange(startRow, idxSettled + 1, numRows, 1).setValues(newSettled);
  reloSheet.getRange(startRow, idxRefund + 1, numRows, 1).setValues(newRefund);
}

/***** NEW: Append newly transferred rows to "Dropped Log" *****/
function drop_appendToDroppedLog_(destSS, srcHeaders, srcValues, addedDropped, addedRelo, idxCity, idxType) {
  const logSheet = destSS.getSheetByName(DROP_DEST_LOG_TAB);
  if (!logSheet) {
    throw new Error(`Destination log tab "${DROP_DEST_LOG_TAB}" not found.`);
  }

  const idxLandlord = drop_findIndex(srcHeaders, DROP_SOURCE_HEADER_LANDLORD, -1);
  if (idxLandlord < 0) {
    throw new Error(`Source header "${DROP_SOURCE_HEADER_LANDLORD}" not found.`);
  }

  // Build a map from source OnDemand rows
  // key = City-PO
  // value = { tab, landlord }
  const sourceMap = new Map();

  for (let r = 1; r < srcValues.length; r++) {
    const row = srcValues[r];
    const cityPO = drop_asText(row[idxCity]);
    if (!cityPO) continue;

    const type = drop_normalizeType(row[idxType]);
    const landlord = drop_asText(row[idxLandlord]);

    sourceMap.set(cityPO, {
      tab: (type === 'relo/app') ? DROP_DEST_RELOAPP : DROP_DEST_DROPPED,
      landlord: landlord
    });
  }

  // Ensure header exists in Dropped Log
  const logLastRow = logSheet.getLastRow();
  if (logLastRow < 1) {
    logSheet.getRange(1, 1, 1, DROP_LOG_HEADERS.length).setValues([DROP_LOG_HEADERS]);
  } else {
    const currentHeaders = logSheet.getRange(1, 1, 1, DROP_LOG_HEADERS.length).getValues()[0].map(drop_asText);
    const headerMismatch = DROP_LOG_HEADERS.some((h, i) => currentHeaders[i] !== h);
    if (headerMismatch) {
      logSheet.getRange(1, 1, 1, DROP_LOG_HEADERS.length).setValues([DROP_LOG_HEADERS]);
    }
  }

  const dateAdded = Utilities.formatDate(new Date(), DROP_TZ, 'yyyy-MM-dd');
  const rowsToAppend = [];

  addedDropped.forEach(cityPO => {
    const meta = sourceMap.get(cityPO) || {};
    rowsToAppend.push([
      cityPO,
      DROP_DEST_DROPPED,
      meta.landlord || '',
      dateAdded
    ]);
  });

  addedRelo.forEach(cityPO => {
    const meta = sourceMap.get(cityPO) || {};
    rowsToAppend.push([
      cityPO,
      DROP_DEST_RELOAPP,
      meta.landlord || '',
      dateAdded
    ]);
  });

  if (rowsToAppend.length > 0) {
    const startRow = logSheet.getLastRow() + 1;
    logSheet.getRange(startRow, 1, rowsToAppend.length, rowsToAppend[0].length).setValues(rowsToAppend);
  }
}

/***** Recent edits map *****/
function drop_getRecentEditsMap_() {
  const raw = PropertiesService.getScriptProperties().getProperty(DROP_RECENT_EDITS_KEY);
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw);
    return (obj && typeof obj === 'object') ? obj : {};
  } catch (e) {
    return {};
  }
}
function drop_pruneRecentEdits_() {
  const map = drop_getRecentEditsMap_();
  const now = Date.now();
  let changed = false;

  Object.keys(map).forEach(k => {
    const ts = Number(map[k] || 0);
    if (!ts || (now - ts) > DROP_RECENT_EDITS_TTL_MS) {
      delete map[k];
      changed = true;
    }
  });

  if (changed) {
    PropertiesService.getScriptProperties().setProperty(DROP_RECENT_EDITS_KEY, JSON.stringify(map));
  }
}

/***** Queue + state *****/
function drop_uniqueKeepOrder_(arr) {
  const out = [];
  const seen = new Set();
  (arr || []).forEach(v => {
    const s = drop_asText(v);
    const k = s.toLowerCase();
    if (!s) return;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(s);
  });
  return out;
}
function drop_setDeleteQueue_(cityPOs) {
  const unique = drop_uniqueKeepOrder_(cityPOs || []);
  PropertiesService.getScriptProperties().setProperty(DROP_DELETE_QUEUE_KEY, JSON.stringify(unique));
}
function drop_getDeleteQueue_() {
  const raw = PropertiesService.getScriptProperties().getProperty(DROP_DELETE_QUEUE_KEY);
  try {
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr.map(drop_asText).filter(Boolean) : [];
  } catch (e) {
    return [];
  }
}
function drop_getCleanupState_() {
  const raw = PropertiesService.getScriptProperties().getProperty(DROP_CLEANUP_STATE_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
function drop_setCleanupState_(state) {
  PropertiesService.getScriptProperties().setProperty(DROP_CLEANUP_STATE_KEY, JSON.stringify(state));
}
function drop_clearCleanupState_() {
  PropertiesService.getScriptProperties().deleteProperty(DROP_CLEANUP_STATE_KEY);
}

/***** Soft lock (best-effort) *****/
function drop_tryLockSoft_(lock, waitMs, stepMs, label) {
  const start = Date.now();
  while (Date.now() - start < waitMs) {
    if (lock.tryLock(30000)) return { locked: true, label };
    Utilities.sleep(stepMs);
  }
  return { locked: false, label };
}

/***** Delete contiguous blocks *****/
function drop_groupContiguousRowBlocks_(rowsDescSorted) {
  const blocks = [];
  let start = rowsDescSorted[0];
  let prev = rowsDescSorted[0];
  let count = 1;

  for (let i = 1; i < rowsDescSorted.length; i++) {
    const r = rowsDescSorted[i];
    if (r === prev - 1) {
      count++;
      prev = r;
      start = r;
    } else {
      blocks.push({ start, count });
      start = r;
      prev = r;
      count = 1;
    }
  }
  blocks.push({ start, count });
  return blocks;
}

/* ====================================================================== */
/* ================================ LOGS ================================ */
/* ====================================================================== */
function sendDropSyncLogEmail_Job1(addedDropped, addedRelo, deleteQueue, errorObj, exceptions) {
  addedDropped = Array.isArray(addedDropped) ? addedDropped : [];
  addedRelo = Array.isArray(addedRelo) ? addedRelo : [];
  deleteQueue = Array.isArray(deleteQueue) ? deleteQueue : [];
  exceptions = Array.isArray(exceptions) ? exceptions : [];

  const dateStr = Utilities.formatDate(new Date(), DROP_TZ, 'yyyy-MM-dd');
  const subject =
    `LOG - Dropped USRP - OD Move-outs (SYNC) | ${dateStr} | Dropped: ${addedDropped.length} | Relo/App: ${addedRelo.length} | Queue: ${deleteQueue.length}`;

  const htmlBody = drop_buildLogHtml_({
    title: 'USRP → Move-Outs — Job 1 (Sync / Append)',
    dateStr,
    sections: [
      { title: 'Added to "Dropped"', items: addedDropped },
      { title: 'Added to "Dropped Relo/App"', items: addedRelo },
      { title: 'Deletion Queue (to be removed from USRP by Cleanup job)', items: deleteQueue }
    ],
    exceptions,
    errorObj
  });

  GmailApp.sendEmail(DROP_LOG_RECIPIENTS.join(','), subject, '', { htmlBody });
}

function sendDropSyncLogEmail_Job2(deletedArr, notFoundArr, errorObj, exceptions) {
  deletedArr = Array.isArray(deletedArr) ? deletedArr : [];
  notFoundArr = Array.isArray(notFoundArr) ? notFoundArr : [];
  exceptions = Array.isArray(exceptions) ? exceptions : [];

  const dateStr = Utilities.formatDate(new Date(), DROP_TZ, 'yyyy-MM-dd');
  const subject =
    `LOG - Dropped USRP - OD Move-outs (CLEANUP) | ${dateStr} | Deleted: ${deletedArr.length} | Not Found: ${notFoundArr.length}`;

  const htmlBody = drop_buildLogHtml_({
    title: 'USRP → Move-Outs — Job 2 (Cleanup / Delete from USRP)',
    dateStr,
    sections: [
      { title: 'Deleted from USRP', items: deletedArr },
      { title: 'Not found in USRP at delete time', items: notFoundArr }
    ],
    exceptions,
    errorObj
  });

  GmailApp.sendEmail(DROP_LOG_RECIPIENTS.join(','), subject, '', { htmlBody });
}

function drop_buildLogHtml_({ title, dateStr, sections, exceptions, errorObj }) {
  const tableStyle = "width:100%;border-collapse:collapse;margin:6px 0 14px;font-size:13px;";
  const thStyle = "background:#007F8C;color:#fff;text-align:left;padding:8px 10px;border:1px solid #e0e0e0;";
  const tdStyle = "padding:8px 10px;border:1px solid #e0e0e0;color:#111;";
  const wrapStyle = "border:1px solid #e0e0e0;border-radius:8px;padding:12px;";

  const sectionTable = (title, items) => {
    items = Array.isArray(items) ? items : [];
    const total = items.length;
    const header = `<h3 style='margin:16px 0 8px;'>${title} — <span style='font-weight:600;'>${total}</span></h3>`;
    if (total === 0) return `${header}<p>None.</p>`;

    const rows = items.slice().map((v, i) =>
      `<tr><td style='${tdStyle}'>${i + 1}</td><td style='${tdStyle}'>${drop_asText(v)}</td></tr>`
    ).join('');

    return `
      ${header}
      <table style='${tableStyle}'>
        <thead><tr><th style='${thStyle}'>#</th><th style='${thStyle}'>City-PO</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  };

  const exceptionsTable = (() => {
    exceptions = Array.isArray(exceptions) ? exceptions : [];
    const total = exceptions.length;
    const header = `<h3 style='margin:16px 0 8px;'>Exceptions / Notes — <span style='font-weight:600;'>${total}</span></h3>`;
    if (total === 0) return `${header}<p>No exceptions.</p>`;

    const rows = exceptions.slice().map((e, i) =>
      `<tr>
        <td style='${tdStyle}'>${i + 1}</td>
        <td style='${tdStyle}'>${drop_asText(e.cityPO)}</td>
        <td style='${tdStyle}'>${drop_asText(e.note)}</td>
      </tr>`
    ).join('');

    return `
      ${header}
      <table style='${tableStyle}'>
        <thead><tr><th style='${thStyle}'>#</th><th style='${thStyle}'>City-PO</th><th style='${thStyle}'>Note</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  })();

  const errorBlock = errorObj
    ? `<div style='border:1px solid #e57373;background:#ffebee;padding:12px;border-radius:8px;margin-top:8px;'>
         <strong>Error:</strong> ${drop_asText(errorObj && errorObj.message ? errorObj.message : errorObj)}
       </div>`
    : '';

  const sectionsHtml = (sections || []).map(s => sectionTable(s.title, s.items)).join('');

  return `
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111;">
      <div style="max-width:700px;margin:0 auto;">
        <h2 style="margin:0 0 8px;">${title}</h2>
        <p>Date: <strong>${dateStr} (${DROP_TZ})</strong></p>
        <div style="${wrapStyle}">
          ${sectionsHtml}
          ${exceptionsTable}
        </div>
        ${errorBlock}
      </div>
    </div>
  `;
}

/* ====================================================================== */
/* ============================= TRIGGERS =============================== */
/* ====================================================================== */
/**
 * Install DAILY Sync trigger (00:00 BRT).
 * Run manually ONCE.
 */
function createDailyTrigger_DropSync() {
  drop_deleteTriggersByHandler_('syncOnDemandDrops');

  ScriptApp.newTrigger('syncOnDemandDrops')
    .timeBased()
    .everyDays(1)
    .atHour(0)
    .inTimezone(DROP_TZ)
    .create();
}

/**
 * Install DAILY Cleanup triggers (up to 5 attempts, 30 minutes apart).
 * - 05:00
 * - 05:30
 * - 06:00
 * - 06:30
 * - 07:00
 * Run manually ONCE.
 */
function createDailyTriggers_DropCleanup_5Passes() {
  drop_deleteTriggersByHandler_('cleanupOnDemandDropsFromUSRP');

  ScriptApp.newTrigger('cleanupOnDemandDropsFromUSRP')
    .timeBased().everyDays(1).atHour(5).nearMinute(0).inTimezone(DROP_TZ).create();

  ScriptApp.newTrigger('cleanupOnDemandDropsFromUSRP')
    .timeBased().everyDays(1).atHour(5).nearMinute(30).inTimezone(DROP_TZ).create();

  ScriptApp.newTrigger('cleanupOnDemandDropsFromUSRP')
    .timeBased().everyDays(1).atHour(6).nearMinute(0).inTimezone(DROP_TZ).create();

  ScriptApp.newTrigger('cleanupOnDemandDropsFromUSRP')
    .timeBased().everyDays(1).atHour(6).nearMinute(30).inTimezone(DROP_TZ).create();

  ScriptApp.newTrigger('cleanupOnDemandDropsFromUSRP')
    .timeBased().everyDays(1).atHour(7).nearMinute(0).inTimezone(DROP_TZ).create();
}

function drop_deleteTriggersByHandler_(handlerName) {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction && t.getHandlerFunction() === handlerName) {
      ScriptApp.deleteTrigger(t);
    }
  });
}

