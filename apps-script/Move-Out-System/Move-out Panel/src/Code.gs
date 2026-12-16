/*******************************************************
 * UNIFIED CONTROL PANEL - SINGLE FILE
 *
 * Put this in ONE .gs file.
 *
 * IMPORTANT:
 * 1) Keep your original functions in the project:
 *    - copyDataBetweenSheetsSafely
 *    - copyContactsSafely
 *    - copyCurrentBalancesSafely
 *    - copyAcmeDeltasSafely
 *    - sendOverpaymentEmails
 *    - sendOverpaymentEmailsSample
 *
 * 2) Delete or rename any other onOpen() in the project.
 *
 * 3) This file creates:
 *    - one unified onOpen()
 *    - one custom menu
 *    - one sidebar panel with buttons
 *******************************************************/

/* -------------------- SINGLE ON OPEN -------------------- */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Operations Panel")
    .addItem("Open Control Panel", "showOperationsPanel")
    .addSeparator()
    .addItem("Refresh Imported Data", "copyDataBetweenSheetsSafely")
    .addItem("Refresh Contacts", "copyContactsSafely")
    .addItem("Refresh Current Balances", "copyCurrentBalancesSafely")
    .addItem("Refresh Acme Deltas", "copyAcmeDeltasSafely")
    .addSeparator()
    .addItem("Send Overpayment Emails", "sendOverpaymentEmails")
    .addItem("Send Overpayment Emails Sample", "sendOverpaymentEmailsSample")
    .addToUi();
}

/* -------------------- SIDEBAR -------------------- */

function showOperationsPanel() {
  var html = HtmlService.createHtmlOutput(`
    <!DOCTYPE html>
    <html>
      <head>
        <base target="_top">
        <style>
          body {
            font-family: Arial, Helvetica, sans-serif;
            margin: 0;
            padding: 16px;
            background: #f7f9fc;
            color: #1f2937;
          }

          .title {
            font-size: 18px;
            font-weight: 700;
            color: #2F4F6F;
            margin-bottom: 6px;
          }

          .subtitle {
            font-size: 12px;
            color: #6b7280;
            margin-bottom: 16px;
          }

          .section {
            background: #ffffff;
            border: 1px solid #e5e7eb;
            border-radius: 10px;
            padding: 14px;
            margin-bottom: 14px;
            box-shadow: 0 1px 3px rgba(0,0,0,0.06);
          }

          .section h3 {
            margin: 0 0 10px 0;
            font-size: 14px;
            color: #2F4F6F;
          }

          .btn {
            width: 100%;
            border: none;
            border-radius: 8px;
            padding: 10px 12px;
            margin-bottom: 8px;
            cursor: pointer;
            font-size: 13px;
            font-weight: 600;
            text-align: left;
            background: #2F4F6F;
            color: white;
          }

          .btn:hover {
            opacity: 0.95;
          }

          .btn.secondary {
            background: #8B0000;
          }

          .status {
            margin-top: 14px;
            padding: 10px;
            border-radius: 8px;
            font-size: 12px;
            white-space: pre-wrap;
            display: none;
          }

          .status.info {
            display: block;
            background: #eef4ff;
            color: #1d4ed8;
            border: 1px solid #bfdbfe;
          }

          .status.success {
            display: block;
            background: #ecfdf5;
            color: #047857;
            border: 1px solid #a7f3d0;
          }

          .status.error {
            display: block;
            background: #fef2f2;
            color: #b91c1c;
            border: 1px solid #fecaca;
          }

          .footer {
            margin-top: 10px;
            font-size: 11px;
            color: #6b7280;
          }
        </style>
      </head>
      <body>
        <div class="title">Operations Control Panel</div>
        <div class="subtitle">Data refresh + overpayment email actions</div>

        <div class="section">
          <h3>Data Imports</h3>
          <button class="btn" onclick="runAction('runCopyDataBetweenSheetsSafelyPanel')">Refresh Imported Data</button>
          <button class="btn" onclick="runAction('runCopyContactsSafelyPanel')">Refresh Contacts</button>
          <button class="btn" onclick="runAction('runCopyCurrentBalancesSafelyPanel')">Refresh Current Balances</button>
          <button class="btn" onclick="runAction('runCopyAcmeDeltasSafelyPanel')">Refresh Acme Deltas</button>
        </div>

        <div class="section">
          <h3>Overpayment Emails</h3>
          <button class="btn secondary" onclick="runAction('runSendOverpaymentEmailsPanel')">Send Overpayment Emails</button>
          <button class="btn secondary" onclick="runAction('runSendOverpaymentEmailsSamplePanel')">Send Overpayment Emails Sample</button>
        </div>

        <div id="status" class="status"></div>

        <div class="footer">
          Keep this panel open while running actions.
        </div>

        <script>
          function setStatus(type, text) {
            var el = document.getElementById('status');
            el.className = 'status ' + type;
            el.textContent = text;
          }

          function runAction(functionName) {
            setStatus('info', 'Running: ' + functionName + ' ...');

            google.script.run
              .withSuccessHandler(function(res) {
                if (res && res.ok) {
                  setStatus('success', res.message);
                } else {
                  setStatus('error', (res && res.message) ? res.message : 'Unknown error.');
                }
              })
              .withFailureHandler(function(err) {
                setStatus('error', err && err.message ? err.message : String(err));
              })[functionName]();
          }
        </script>
      </body>
    </html>
  `).setTitle("Control Panel");

  SpreadsheetApp.getUi().showSidebar(html);
}

/* -------------------- PANEL WRAPPERS -------------------- */

function runCopyDataBetweenSheetsSafelyPanel() {
  return runPanelAction_("Refresh Imported Data", function () {
    copyDataBetweenSheetsSafely();
  });
}

function runCopyContactsSafelyPanel() {
  return runPanelAction_("Refresh Contacts", function () {
    copyContactsSafely();
  });
}

function runCopyCurrentBalancesSafelyPanel() {
  return runPanelAction_("Refresh Current Balances", function () {
    copyCurrentBalancesSafely();
  });
}

function runCopyAcmeDeltasSafelyPanel() {
  return runPanelAction_("Refresh Acme Deltas", function () {
    copyAcmeDeltasSafely();
  });
}

function runSendOverpaymentEmailsPanel() {
  return runPanelAction_("Send Overpayment Emails", function () {
    sendOverpaymentEmails();
  });
}

function runSendOverpaymentEmailsSamplePanel() {
  return runPanelAction_("Send Overpayment Emails Sample", function () {
    sendOverpaymentEmailsSample();
  });
}

/* -------------------- GENERIC RUNNER -------------------- */

function runPanelAction_(actionName, callback) {
  var startedAt = new Date();

  try {
    callback();

    return {
      ok: true,
      action: actionName,
      message: actionName + " completed successfully.",
      startedAt: startedAt,
      finishedAt: new Date()
    };
  } catch (err) {
    return {
      ok: false,
      action: actionName,
      message: String(err),
      startedAt: startedAt,
      finishedAt: new Date()
    };
  }
}
