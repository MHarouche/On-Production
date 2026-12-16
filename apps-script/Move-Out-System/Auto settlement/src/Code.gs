/************ AUTO SETTLEMENT OD - SHARED DRIVE SAFE VERSION ************/

const AUTO_SETTLEMENT_OD_CONFIG = {
  SOURCE_SPREADSHEET_ID: "YOUR_SHEET_ID",

  SOURCE_TABS: [
    "Dropped",
    "Dropped Relo/APP"
  ],

  SOURCE_FOLDERS: [
    "YOUR_DRIVE_ID",
    "YOUR_DRIVE_ID"
  ],

  DESTINATION_FOLDER_ID: "YOUR_DRIVE_ID",

  LOG_SPREADSHEET_ID: "YOUR_SHEET_ID",
  LOG_TAB: "Settlement OD",

  TRIGGER_MINUTES: 5
};

/************ MAIN ************/

function runAutoSettlementOD() {
  const functionName = "runAutoSettlementOD";
  const startTime = new Date();

  let status = "OK";
  let comment = "";

  let checked = 0;
  let matched = 0;
  let moved = 0;
  let skippedAlreadyClosed = 0;
  let errors = [];

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(30000);

    const settledCityPOs = getSettledCityPOsForAutoSettlementOD_();
    checked = settledCityPOs.length;

    settledCityPOs.forEach(cityPO => {
      let foundForThisPO = false;

      AUTO_SETTLEMENT_OD_CONFIG.SOURCE_FOLDERS.forEach(sourceFolderId => {
        try {


          const items = findExactItemsInFolderAutoSettlementOD_(cityPO, sourceFolderId);

          items.forEach(item => {
            try {
              if (isItemInParentAutoSettlementOD_(item.id, AUTO_SETTLEMENT_OD_CONFIG.DESTINATION_FOLDER_ID)) {
                skippedAlreadyClosed++;
                foundForThisPO = true;
                return;
              }

              moveDriveItemAutoSettlementOD_(
                item.id,
                sourceFolderId,
                AUTO_SETTLEMENT_OD_CONFIG.DESTINATION_FOLDER_ID
              );

              moved++;
              foundForThisPO = true;

            } catch (moveErr) {
              errors.push(
                "MOVE ERROR | " +
                cityPO + " | " +
                item.id + " | " +
                item.name + " | " +
                (moveErr.message || moveErr)
              );
            }
          });

        } catch (folderErr) {
          errors.push(
            "FOLDER/SEARCH ERROR | " +
            cityPO + " | Folder " +
            sourceFolderId + " | " +
            (folderErr.message || folderErr)
          );
        }
      });

      if (foundForThisPO) matched++;
    });

    comment =
      "Execution completed. Eligible settled City-POs checked: " + checked +
      ". Matched City-POs: " + matched +
      ". Items moved: " + moved +
      ". Already in closed folder skipped: " + skippedAlreadyClosed + ".";

    if (errors.length > 0) {
      status = "REVIEW";
      comment += " Drive errors: " + errors.slice(0, 30).join(" || ");
    }

  } catch (err) {
    status = "ERROR";
    comment = "Error: " + (err && err.stack ? err.stack : err);

  } finally {
    try {
      lock.releaseLock();
    } catch (e) {}

    logAutoSettlementOD_(functionName, startTime, status, comment);
  }
}

/************ READ SOURCE SHEETS ************/

function getSettledCityPOsForAutoSettlementOD_() {
  const ss = SpreadsheetApp.openById(AUTO_SETTLEMENT_OD_CONFIG.SOURCE_SPREADSHEET_ID);
  const cityPOs = new Set();

  AUTO_SETTLEMENT_OD_CONFIG.SOURCE_TABS.forEach(tabName => {
    const sheet = ss.getSheetByName(tabName);

    if (!sheet) {
      throw new Error("Sheet not found: " + tabName);
    }

    const values = sheet.getDataRange().getDisplayValues();

    if (values.length < 2) return;

    const headers = values[0].map(h => String(h).trim());

    const cityPOCol = headers.indexOf("City-PO");
    const propertySettledCol = headers.indexOf("Property Settled");

    if (cityPOCol === -1) {
      throw new Error("Header not found in " + tabName + ": City-PO");
    }

    if (propertySettledCol === -1) {
      throw new Error("Header not found in " + tabName + ": Property Settled");
    }

    for (let r = 1; r < values.length; r++) {
      const cityPO = String(values[r][cityPOCol]).trim();
      const propertySettled = String(values[r][propertySettledCol]).trim().toUpperCase();

      if (!cityPO) continue;

      if (propertySettled === "Y") {
        cityPOs.add(cityPO);
      }
    }
  });

  return Array.from(cityPOs);
}

/************ DRIVE API V3 HELPERS ************/


function findExactItemsInFolderAutoSettlementOD_(cityPO, sourceFolderId) {
  const escapedCityPO = escapeDriveQueryValueAutoSettlementOD_(cityPO);

  const query =
    "'" + sourceFolderId + "' in parents " +
    "and name = '" + escapedCityPO + "' " +
    "and trashed = false";

  let allItems = [];
  let pageToken;

  do {
    const response = Drive.Files.list({
      q: query,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      corpora: "allDrives",
      fields: "nextPageToken, files(id,name,mimeType,parents)",
      pageToken: pageToken
    });

    if (response.files && response.files.length) {
      response.files.forEach(item => {
        if (item.name === cityPO) {
          allItems.push(item);
        }
      });
    }

    pageToken = response.nextPageToken;

  } while (pageToken);

  return allItems;
}

function moveDriveItemAutoSettlementOD_(itemId, sourceFolderId, destinationFolderId) {
  let lastErr = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      Drive.Files.update(
        {},
        itemId,
        null,
        {
          addParents: destinationFolderId,
          removeParents: sourceFolderId,
          supportsAllDrives: true,
          fields: "id,name,parents"
        }
      );
      return;

    } catch (err) {
      lastErr = err;
      Utilities.sleep(1000 * attempt);
    }
  }

  throw lastErr;
}

function isItemInParentAutoSettlementOD_(itemId, parentFolderId) {
  const item = Drive.Files.get(itemId, {
    supportsAllDrives: true,
    fields: "id,parents"
  });

  const parents = item.parents || [];
  return parents.indexOf(parentFolderId) !== -1;
}

function escapeDriveQueryValueAutoSettlementOD_(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

/************ LOGGING ************/

function logAutoSettlementOD_(functionName, startTime, status, comment) {
  const endTime = new Date();
  const durationSec = Math.round(((endTime.getTime() - startTime.getTime()) / 1000) * 100) / 100;

  try {
    const ss = SpreadsheetApp.openById(AUTO_SETTLEMENT_OD_CONFIG.LOG_SPREADSHEET_ID);
    let sheet = ss.getSheetByName(AUTO_SETTLEMENT_OD_CONFIG.LOG_TAB);

    if (!sheet) {
      sheet = ss.insertSheet(AUTO_SETTLEMENT_OD_CONFIG.LOG_TAB);
      sheet.appendRow(["Function", "Timestamp", "Status", "Duration (sec)", "Comment"]);
    }

    sheet.appendRow([
      functionName,
      endTime,
      status,
      durationSec,
      comment
    ]);

  } catch (logErr) {
    Logger.log("Failed to write Auto Settlement OD log: " + (logErr && logErr.message ? logErr.message : logErr));
  }
}

/************ TRIGGER ************/

function installAutoSettlementODTrigger() {
  deleteAutoSettlementODTrigger();

  ScriptApp.newTrigger("runAutoSettlementOD")
    .timeBased()
    .everyMinutes(AUTO_SETTLEMENT_OD_CONFIG.TRIGGER_MINUTES)
    .create();
}

function deleteAutoSettlementODTrigger() {
  const triggers = ScriptApp.getProjectTriggers();

  triggers.forEach(trigger => {
    if (trigger.getHandlerFunction && trigger.getHandlerFunction() === "runAutoSettlementOD") {
      ScriptApp.deleteTrigger(trigger);
    }
  });
}
