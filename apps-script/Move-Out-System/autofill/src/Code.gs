/**
 * MOS Autofill Script – Formula-Safe (Final)
 * -----------------------------------------
 * Fills ONLY the target columns in MOS:
 * - Payment Method
 * - Portal Provider
 * - AutoPay Set
 * - PX Portal Link
 * - Email
 * - Password
 *
 * Sources (USRP):
 * - OnDemand (primary for Payment Method, Portal Provider, AutoPay Set)
 * - Migrating POs (fallback for Payment Method & Portal Provider; primary for Link/Email/Password)
 *
 * Safety rules:
 * - Writes ONLY to blank cells in those target columns.
 * - NEVER rewrites full rows or entire ranges beyond target columns.
 * - NEVER touches formulas in other columns.
 * - Optional guard: if target cell has a formula, it will not be overwritten.
 *
 * Created by Mari Harouche
 */

const AUTOFILL_MOS_LOG_SS_ID = "YOUR_SHEET_ID";
const AUTOFILL_MOS_LOG_TAB = "Autofill MOS OD";

function autofillMOS() {
  const startTime = new Date();
  const functionName = "autofillMOS";
  let status = "OK";
  let comment = "Function ran successfully.";
  let warnings = [];
  let updatedCells = 0;

  const USRP_ID = "YOUR_SHEET_ID";
  const MOS_SS = SpreadsheetApp.getActiveSpreadsheet();
  const MOS_TABS = ["Dropped", "Dropped Relo/App"];

  try {
    const usrpSS = SpreadsheetApp.openById(USRP_ID);

    // =========================
    // Build OnDemand map
    // =========================
    const shOD = usrpSS.getSheetByName("OnDemand");
    if (!shOD) throw new Error("USRP sheet 'OnDemand' not found");

    const odValues = shOD.getDataRange().getValues();
    if (odValues.length < 2) throw new Error("USRP 'OnDemand' has no data rows.");

    const odHead = odValues[0].map(h => String(h).trim());
    const odIdx = (name) => odHead.indexOf(name);

    const iODCity = odIdx("City-PO");
    const iODPay = odIdx("Payment Method");
    const iODPortal = odIdx("Portal Provider");
    const iODAuto = odIdx("AutoPay Set");

    if ([iODCity, iODPay, iODPortal, iODAuto].some(i => i < 0)) {
      throw new Error("USRP 'OnDemand' missing one or more required headers: City-PO, Payment Method, Portal Provider, AutoPay Set");
    }

    const mapOD = {};
    for (let r = 1; r < odValues.length; r++) {
      const row = odValues[r];
      const city = row[iODCity];
      if (!city) continue;
      const key = String(city).trim();
      mapOD[key] = {
        pay: row[iODPay],
        portal: row[iODPortal],
        auto: row[iODAuto],
      };
    }

    // =========================
    // Build Migrating POs map
    // =========================
    const shMG = usrpSS.getSheetByName("Migrating POs");
    if (!shMG) throw new Error("USRP sheet 'Migrating POs' not found");

    const mgValues = shMG.getDataRange().getValues();
    if (mgValues.length < 2) throw new Error("USRP 'Migrating POs' has no data rows.");

    const mgHead = mgValues[0].map(h => String(h).trim());
    const mgIdx = (name) => mgHead.indexOf(name);

    const iMCity = mgIdx("City-PO");
    const iMPay = mgIdx("Method of Payment");
    const iMPortal = mgIdx("Portal Provider");
    const iMLink = mgIdx("Portal Link");
    const iMEmail = mgIdx("Email");
    const iMPass = mgIdx("Password");

    if ([iMCity, iMPay, iMPortal, iMLink, iMEmail, iMPass].some(i => i < 0)) {
      throw new Error("USRP 'Migrating POs' missing one or more required headers: City-PO, Method of Payment, Portal Provider, Portal Link, Email, Password");
    }

    const mapMG = {};
    for (let r = 1; r < mgValues.length; r++) {
      const row = mgValues[r];
      const city = row[iMCity];
      if (!city) continue;
      const key = String(city).trim();
      mapMG[key] = {
        pay: row[iMPay],
        portal: row[iMPortal],
        link: row[iMLink],
        email: row[iMEmail],
        password: row[iMPass],
      };
    }

    // =========================
    // Update MOS tabs (write only to target columns)
    // =========================
    MOS_TABS.forEach(tabName => {
      const sh = MOS_SS.getSheetByName(tabName);
      if (!sh) {
        warnings.push("MOS tab '" + tabName + "' not found.");
        return;
      }

      const lastRow = sh.getLastRow();
      const lastCol = sh.getLastColumn();
      if (lastRow < 2) {
        warnings.push("MOS tab '" + tabName + "' has no data rows.");
        return;
      }

      // Read headers
      const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());
      const col = (name) => headers.indexOf(name) + 1; // 1-based

      const cCity = col("City-PO");
      const cPay = col("Payment Method");
      const cPortal = col("Portal Provider");
      const cAuto = col("AutoPay Set");
      const cLink = col("PX Portal Link");
      const cEmail = col("Email");
      const cPass = col("Password");

      if ([cCity, cPay, cPortal, cAuto, cLink, cEmail, cPass].some(c => c <= 0)) {
        warnings.push("MOS tab '" + tabName + "' missing one or more required headers.");
        return;
      }

      const n = lastRow - 1;

      // Read only the required columns (values)
      const cityVals = sh.getRange(2, cCity, n, 1).getValues();

      const payRange = sh.getRange(2, cPay, n, 1);
      const portalRange = sh.getRange(2, cPortal, n, 1);
      const autoRange = sh.getRange(2, cAuto, n, 1);
      const linkRange = sh.getRange(2, cLink, n, 1);
      const emailRange = sh.getRange(2, cEmail, n, 1);
      const passRange = sh.getRange(2, cPass, n, 1);

      const payVals = payRange.getValues();
      const portalVals = portalRange.getValues();
      const autoVals = autoRange.getValues();
      const linkVals = linkRange.getValues();
      const emailVals = emailRange.getValues();
      const passVals = passRange.getValues();

      // Guard: do not overwrite formulas in target cells
      const payF = payRange.getFormulas();
      const portalF = portalRange.getFormulas();
      const autoF = autoRange.getFormulas();
      const linkF = linkRange.getFormulas();
      const emailF = emailRange.getFormulas();
      const passF = passRange.getFormulas();

      let chPay=false, chPortal=false, chAuto=false, chLink=false, chEmail=false, chPass=false;

      for (let i = 0; i < n; i++) {
        const cityRaw = cityVals[i][0];
        if (!cityRaw) continue;
        const key = String(cityRaw).trim();

        const od = mapOD[key] || {};
        const mg = mapMG[key] || {};

        // Payment Method (OD -> MG)
        if (!payVals[i][0] && !payF[i][0] && (od.pay || mg.pay)) {
          payVals[i][0] = od.pay || mg.pay;
          chPay = true;
          updatedCells++;
        }

        // Portal Provider (OD -> MG)
        if (!portalVals[i][0] && !portalF[i][0] && (od.portal || mg.portal)) {
          portalVals[i][0] = od.portal || mg.portal;
          chPortal = true;
          updatedCells++;
        }

        // AutoPay (OD only)
        if (!autoVals[i][0] && !autoF[i][0] && od.auto) {
          autoVals[i][0] = od.auto;
          chAuto = true;
          updatedCells++;
        }

        // Link/Email/Password (MG only)
        if (!linkVals[i][0] && !linkF[i][0] && mg.link) {
          linkVals[i][0] = mg.link;
          chLink = true;
          updatedCells++;
        }
        if (!emailVals[i][0] && !emailF[i][0] && mg.email) {
          emailVals[i][0] = mg.email;
          chEmail = true;
          updatedCells++;
        }
        if (!passVals[i][0] && !passF[i][0] && mg.password) {
          passVals[i][0] = mg.password;
          chPass = true;
          updatedCells++;
        }
      }

      // Write back ONLY the target columns that changed
      if (chPay) payRange.setValues(payVals);
      if (chPortal) portalRange.setValues(portalVals);
      if (chAuto) autoRange.setValues(autoVals);
      if (chLink) linkRange.setValues(linkVals);
      if (chEmail) emailRange.setValues(emailVals);
      if (chPass) passRange.setValues(passVals);
    });

    if (warnings.length > 0) {
      status = "REVIEW";
      comment = "Function ran with warnings. Updated cells: " + updatedCells + ". " + warnings.join(" ");
    } else if (updatedCells === 0) {
      comment = "Function ran successfully. No blank eligible cells found to update.";
    } else {
      comment = "Function ran successfully. Updated cells: " + updatedCells + ".";
    }

  } catch (err) {
    status = "ERROR";
    comment = "Error: " + (err && err.message ? err.message : err);
    Logger.log("Error in autofillMOS: " + (err && err.message ? err.message : err));
  } finally {
    logAutofillMOSRun_(functionName, startTime, status, comment);
  }
}

function logAutofillMOSRun_(functionName, startTime, status, comment) {
  const endTime = new Date();
  const durationSec = Math.round(((endTime.getTime() - startTime.getTime()) / 1000) * 100) / 100;

  try {
    const ss = SpreadsheetApp.openById(AUTOFILL_MOS_LOG_SS_ID);
    const sh = ss.getSheetByName(AUTOFILL_MOS_LOG_TAB);
    if (!sh) throw new Error("Log tab '" + AUTOFILL_MOS_LOG_TAB + "' not found.");

    sh.appendRow([
      functionName,
      endTime,
      status,
      durationSec,
      comment
    ]);

  } catch (logErr) {
    Logger.log("Failed to write execution log: " + (logErr && logErr.message ? logErr.message : logErr));
  }
}
