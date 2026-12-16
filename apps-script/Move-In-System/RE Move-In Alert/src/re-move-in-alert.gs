// ============================================================
//  RE Admin – Move-in Daily Pulse  |  Google Apps Script
//
//  SETUP (run once):
//  1. In the editor: Project Settings (gear icon)
//     → Time zone → select "America/Sao_Paulo (UTC-03:00)"
//  2. Run  installTrigger()  to register the daily trigger
//     (also cleans up the old 16h trigger, if any)
//  3. Authorize the requested permissions when prompted
//
//  NOTE: Columns are referenced by POSITION (0-based index), not by
//  header name, so renaming headers won't break the script. If someone
//  INSERTS or MOVES a column, update the COL map below.
// ============================================================

// ─── Spreadsheet IDs & tab names ────────────────────────────
var MAIN_SS_ID = 'YOUR_SHEET_ID';
var MAIN_TAB   = 'RE Admin Main';
var LOG_SS_ID  = 'YOUR_SHEET_ID';
var LOG_TAB    = 'RE Move Ins';

// ─── Slack Webhooks ──────────────────────────────────────────
var WEBHOOK_PROD_PROPERTY = 'RE_MOVE_IN_PROD_SLACK_WEBHOOK_URL';

// Manual-preview webhook (used by manualMari)
var WEBHOOK_MANUAL_PROPERTY = 'RE_MOVE_IN_MANUAL_SLACK_WEBHOOK_URL';

// ─── Column positions (0-based index in "RE Admin Main") ────
//  Fixed by POSITION so renaming a header doesn't break anything.
//  A=0, B=1, C=2, ...  (update here if columns are inserted/moved)
var COL = {
  PO:         0,   // A  – PO
  ASSIGNEE:   2,   // C  – Assignee
  BUILDING:   4,   // E  – Building Name
  OPS_ACCESS: 7,   // H  – OPS Access
  MOVEIN:     8,   // I  – Client Move-in
  LEASE:     27,   // AB – Lease Signed
  FUNDS:     29    // AD – Move-in Funds
};

// ─── Assignee → Slack user ID (for @-mentions in alerts) ─────
//  Matching is by whole word, accent-insensitive, case-insensitive.
//  So "Teammate C", "teammate c", "Teammate Í" all resolve.
var ASSIGNEE_SLACK = [
  { id: 'U00000000', aliases: ['f'] },                    // Teammate F
  { id: 'U00000000',   aliases: ['c'] },                  // Teammate C
  { id: 'U00000000', aliases: ['g'] },                    // Teammate G
  { id: 'U00000000', aliases: ['b'] },                    // Teammate B
  { id: 'U00000000', aliases: ['h'] },                    // Teammate H
  { id: 'U00000000', aliases: ['i'] }                     // Teammate I
];

// ─── Spreadsheet hyperlink for Slack messages ────────────────
var SHEET_LINK = '<https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit|RE Admin Tracking>';

// ─── Timezone ────────────────────────────────────────────────
var TZ = 'America/Sao_Paulo';

// ============================================================
//  TRIGGER INSTALLER  — run manually once
//  Registers the single unified daily trigger:
//    · sendMoveInPulse2 at 17h BRT (Move-in + OPS Access sections)
//  Also deletes any old sendMoveInPulse (16h) trigger.
// ============================================================
function installTrigger() {
  // Remove any existing triggers for both functions to avoid duplicates
  // (also clears the old 16h sendMoveInPulse trigger)
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sendMoveInPulse' ||
        t.getHandlerFunction() === 'sendMoveInPulse2') {
      ScriptApp.deleteTrigger(t);
    }
  });

  // Unified alert → 17h BRT, independent of the script project's timezone
  ScriptApp.newTrigger('sendMoveInPulse2')
    .timeBased()
    .atHour(17)
    .nearMinute(0)
    .everyDays(1)
    .inTimezone(TZ)
    .create();

  Logger.log('Trigger installed: sendMoveInPulse2 at 17h BRT (unified alert).');
}

// ============================================================
//  MANUAL PREVIEW  (run on demand → posts a SAMPLE message to me)
//  No rules at all: ignores weekend, sheet and dates. It just builds
//  the Block Kit layout with dummy example rows (both big sections)
//  and sends it to WEBHOOK_MANUAL so I can visualise the model.
// ============================================================
function manualMari() {
  var moveIn = {
    leaseOnly: [ { po: '100001', assignee: 'Teammate F',        building: 'Building A',     opsAccess: '25-Jul-2026', moveIn: '25-Jul-2026' } ],
    fundsOnly: [ { po: '100002', assignee: 'Teammate C',    building: 'Building B',      opsAccess: '–',           moveIn: '25-Jul-2026' } ],
    both:      [ { po: '100003', assignee: 'Teammate Í',        building: 'Building C',      opsAccess: '–',           moveIn: '25-Jul-2026' } ]
  };
  var ops = {
    leaseOnly: [ { po: '200001', assignee: 'Teammate G', building: 'Building D', opsAccess: '25-Jul-2026', moveIn: '28-Jul-2026' } ],
    fundsOnly: [ { po: '200002', assignee: 'Teammate H', building: 'Building E', opsAccess: '25-Jul-2026', moveIn: '29-Jul-2026' } ],
    both:      [ { po: '200003', assignee: 'Teammate B',  building: 'Building F',     opsAccess: '25-Jul-2026', moveIn: '30-Jul-2026' } ]
  };

  var sections = [
    { title: 'Client Move-in Date', emoji: '📦', groups: moveIn },
    { title: 'OPS Access Date',     emoji: '🔑', groups: ops }
  ];

  var blocks = _buildSlackBlocks('', 'tomorrow', sections);
  _postSlack(_getRequiredScriptProperty(WEBHOOK_MANUAL_PROPERTY), { blocks: blocks, text: 'Move-in Pulse — layout preview' });
  Logger.log('manualMari: sample message sent to WEBHOOK_MANUAL.');
}

// ============================================================
//  UNIFIED ALERT  (trigger: daily 17h BRT)
//  Two big sections: Client Move-in Date & OPS Access Date,
//  each split into Lease / Funds / Both subcategories.
// ============================================================
function sendMoveInPulse2() {
  var start = new Date();
  var status = 'OK', comment = '';
  try {
    var result = _pulse2([_getRequiredScriptProperty(WEBHOOK_PROD_PROPERTY)], '');
    status  = result.status;
    comment = result.comment;
  } catch (e) {
    status  = 'ERROR';
    comment = e.message;
  }
  _writeLog('sendMoveInPulse2', start, status, comment);
}

// ============================================================
//  CORE LOGIC — builds both date sections in a single message
// ============================================================
function _pulse2(webhooks, msgPrefix) {

  // ── Day-of-week logic (BRT) ───────────────────────────────
  // u: 1=Mon 2=Tue 3=Wed 4=Thu 5=Fri 6=Sat 7=Sun
  var dow = parseInt(Utilities.formatDate(new Date(), TZ, 'u'), 10);

  // Saturday or Sunday → no notification
  if (dow === 6 || dow === 7) {
    return { status: 'REVIEW', comment: 'Weekend day — no notification sent.' };
  }

  // Friday → cover Sat (+1), Sun (+2), Mon (+3); otherwise just tomorrow (+1)
  var isFriday   = (dow === 5);
  var daysAhead  = isFriday ? [1, 2, 3] : [1];
  var todayBRT   = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  var tp         = todayBRT.split('-');
  var todayMidnight = new Date(Date.UTC(+tp[0], +tp[1] - 1, +tp[2], 12, 0, 0));
  var targetDates = daysAhead.map(function (d) {
    return Utilities.formatDate(new Date(todayMidnight.getTime() + d * 86400000), TZ, 'd-MMM-yyyy');
  });
  var dateLabel = isFriday ? 'this weekend and Monday' : 'tomorrow';

  // ── Open the main sheet ────────────────────────────────────
  var ss    = SpreadsheetApp.openById(MAIN_SS_ID);
  var sheet = ss.getSheetByName(MAIN_TAB);
  if (!sheet) {
    throw new Error('Tab "' + MAIN_TAB + '" not found in spreadsheet ID ' + MAIN_SS_ID + '.');
  }

  var data = sheet.getDataRange().getValues();

  var moveIn = { leaseOnly: [], fundsOnly: [], both: [] };
  var ops    = { leaseOnly: [], fundsOnly: [], both: [] };

  for (var r = 1; r < data.length; r++) {
    var row = data[r];

    var leaseBlank = _blank(row[COL.LEASE]);
    var fundsBlank = _blank(row[COL.FUNDS]);
    if (!leaseBlank && !fundsBlank) continue; // nothing pending → skip row entirely

    var opsStr  = _toDateStr(row[COL.OPS_ACCESS]);
    var moveStr = _toDateStr(row[COL.MOVEIN]);

    var hit = {
      po:        (row[COL.PO]       + '').trim() || '–',
      assignee:  (row[COL.ASSIGNEE] + '').trim() || '–',
      building:  (row[COL.BUILDING] + '').trim() || '–',
      opsAccess: opsStr  || '–',
      moveIn:    moveStr || '–'
    };

    // Section 1 — by Client Move-in date
    if (moveStr && targetDates.indexOf(moveStr) !== -1) {
      _classify(moveIn, hit, leaseBlank, fundsBlank);
    }
    // Section 2 — by OPS Access date
    if (opsStr && targetDates.indexOf(opsStr) !== -1) {
      _classify(ops, hit, leaseBlank, fundsBlank);
    }
  }

  // ── Nothing to send ───────────────────────────────────────
  var total =
    moveIn.leaseOnly.length + moveIn.fundsOnly.length + moveIn.both.length +
    ops.leaseOnly.length    + ops.fundsOnly.length    + ops.both.length;

  if (total === 0) {
    return {
      status:  'REVIEW',
      comment: 'No pending move-ins found for ' + targetDates.join(', ') + '. No Slack message sent.'
    };
  }

  // ── Build Block Kit message & send ────────────────────────
  var sections = [
    { title: 'Client Move-in Date', emoji: '📦', groups: moveIn },
    { title: 'OPS Access Date',     emoji: '🔑', groups: ops }
  ];
  var blocks   = _buildSlackBlocks(msgPrefix, dateLabel, sections);
  var fallback = msgPrefix + total + ' pending move-in(s) for ' + dateLabel;
  webhooks.forEach(function (url) { _postSlack(url, { blocks: blocks, text: fallback }); });

  return {
    status:  'OK',
    comment: total + ' hit(s) for ' + targetDates.join(', ') + ' sent to ' + webhooks.length + ' webhook(s). ' +
             '(Move-in — L:' + moveIn.leaseOnly.length + ' F:' + moveIn.fundsOnly.length + ' B:' + moveIn.both.length + ' | ' +
             'OPS Access — L:' + ops.leaseOnly.length + ' F:' + ops.fundsOnly.length + ' B:' + ops.both.length + ')'
  };
}

// ============================================================
//  UTILITY FUNCTIONS
// ============================================================

/** Pushes a hit into the right subcategory of a section bucket */
function _classify(bucket, hit, leaseBlank, fundsBlank) {
  if (leaseBlank && fundsBlank)      bucket.both.push(hit);
  else if (leaseBlank)               bucket.leaseOnly.push(hit);
  else                               bucket.fundsOnly.push(hit);
}

/**
 * Builds a Slack Block Kit layout with big date sections, each split into
 * Lease / Funds / Both subcategories.
 * sections = [{ title, emoji, groups: { leaseOnly, fundsOnly, both } }, ...]
 */
function _buildSlackBlocks(msgPrefix, dateLabel, sections) {
  var blocks = [];

  blocks.push({
    type: 'header',
    text: { type: 'plain_text', text: (msgPrefix ? '🧪 ' : '') + '🏠 Move-in Pulse — ' + dateLabel, emoji: true }
  });
  blocks.push({
    type: 'section',
    text: { type: 'mrkdwn', text: msgPrefix + 'Hello, RE Admins! Quick heads up: below are the pending move-ins for *' + dateLabel + '* (Lease not signed or Move-in Funds not paid), grouped by date. Please take a look:' }
  });
  blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: '📄 ' + SHEET_LINK }] });

  var MAX_ROWS = 35; // stay under Slack's 50-block ceiling (2 sections + subheaders)
  var shown = 0, hidden = 0;

  function addSub(title, emoji, arr) {
    if (!arr.length) return;
    blocks.push({ type: 'section', text: { type: 'mrkdwn', text: emoji + ' *' + title + '*  (' + arr.length + ')' } });
    arr.forEach(function (h) {
      if (shown >= MAX_ROWS) { hidden++; return; }
      shown++;
      blocks.push({
        type: 'section',
        text: { type: 'mrkdwn', text:
          '*PO ' + h.po + '*  ·  ' + _assigneeTag(h.assignee) + '\n' +
          '🏢 ' + h.building + '\n' +
          '🔑 OPS Access: `' + h.opsAccess + '`   📦 Client Move-in: `' + h.moveIn + '`'
        }
      });
    });
  }

  sections.forEach(function (sec) {
    var g = sec.groups;
    var secTotal = g.leaseOnly.length + g.fundsOnly.length + g.both.length;
    if (secTotal === 0) return; // skip an empty big section

    blocks.push({ type: 'divider' });
    blocks.push({ type: 'header', text: { type: 'plain_text', text: sec.emoji + ' ' + sec.title + ' (' + secTotal + ')', emoji: true } });

    addSub('Lease Not Signed', '📝', g.leaseOnly);
    addSub('Move-in Funds not Paid', '💰', g.fundsOnly);
    addSub('Lease Not Signed & Move-in Funds not Paid', '⛔', g.both);
  });

  if (hidden > 0) {
    blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: '…and *' + hidden + '* more — see the sheet.' }] });
  }
  return blocks;
}

/**
 * Returns a Slack <@USERID> mention for a known assignee, otherwise the
 * raw name. Matching is accent-insensitive, case-insensitive, whole-word.
 */
function _assigneeTag(name) {
  if (!name || name === '–') return name || '–';

  var norm = String(name).toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  var tokens = norm.split(/[^a-z]+/).filter(function (t) { return t; });

  for (var i = 0; i < ASSIGNEE_SLACK.length; i++) {
    var entry = ASSIGNEE_SLACK[i];
    for (var a = 0; a < entry.aliases.length; a++) {
      if (tokens.indexOf(entry.aliases[a]) !== -1) {
        return '<@' + entry.id + '>';
      }
    }
  }
  return name; // unknown assignee → keep the plain text
}

/**
 * Converts a cell value (Date object or "D-Mon-YYYY" string) to a
 * normalised "D-Mon-YYYY" string in BRT. Returns null if unparseable.
 */
function _toDateStr(val) {
  if (!val && val !== 0) return null;

  var d;
  if (val instanceof Date) {
    d = val;
  } else {
    var s = String(val).trim();
    var m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
    if (m) {
      var MONTHS = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 };
      var mIdx   = MONTHS[m[2].toLowerCase()];
      if (mIdx === undefined) return null;
      d = new Date(Date.UTC(+m[3], mIdx, +m[1], 12, 0, 0));
    } else {
      d = new Date(s);
    }
  }

  if (!d || isNaN(d.getTime())) return null;
  return Utilities.formatDate(d, TZ, 'd-MMM-yyyy');
}

/** Returns true if the cell value is considered blank/empty */
function _blank(val) {
  return val === '' || val === null || val === undefined || val === false;
}

/** POSTs to a Slack incoming webhook; accepts a text string or a full payload object */
function _postSlack(url, payload) {
  var body = (typeof payload === 'string') ? { text: payload } : payload;
  var resp = UrlFetchApp.fetch(url, {
    method:             'post',
    contentType:        'application/json',
    payload:            JSON.stringify(body),
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    throw new Error('Slack webhook HTTP error ' + resp.getResponseCode() + ': ' + resp.getContentText());
  }
}

/** Appends one execution log row to the log spreadsheet */
function _writeLog(fnName, startTime, status, comment) {
  try {
    var durationSec = ((new Date() - startTime) / 1000).toFixed(2);
    var ss          = SpreadsheetApp.openById(LOG_SS_ID);

    // Robust sheet lookup: try exact match first, then trimmed match
    var logSheet = ss.getSheetByName(LOG_TAB);
    if (!logSheet) {
      var allSheets = ss.getSheets();
      for (var i = 0; i < allSheets.length; i++) {
        if (allSheets[i].getName().trim() === LOG_TAB.trim()) {
          logSheet = allSheets[i];
          break;
        }
      }
    }
    if (!logSheet) throw new Error(
      'Log tab "' + LOG_TAB + '" not found. Available tabs: [' +
      ss.getSheets().map(function (s) { return '"' + s.getName() + '"'; }).join(', ') + ']'
    );

    logSheet.appendRow([
      fnName,
      Utilities.formatDate(startTime, TZ, 'yyyy-MM-dd HH:mm:ss'),
      status,
      Number(durationSec),
      comment,
      ''
    ]);
  } catch (logErr) {
    Logger.log('_writeLog() failed: ' + logErr.message);
  }
}

function _getRequiredScriptProperty(key) {
  var value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value) throw new Error('Missing required Script Property: ' + key);
  return value;
}
