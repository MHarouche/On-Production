const CONFIG = {
  SHEET_NAME: 'Results Values x Names (MAIN)',
  HEADER_ROW: 1,

  SLACK_WEBHOOK_PROPERTY: 'MATCHING_TOOL_SLACK_WEBHOOK_URL',

  SLACK_MAX_CHARS: 3500,
  MAX_ROWS_PER_MESSAGE: 45,

  MAX_COL_WIDTH: 26,
  HEADER_MAX_LEN: 10,
  WIDTH_SAMPLE_ROWS: 80,

  INCLUDED_HEADERS: [
    'Origin',
    'City-PO',
    'Landlord - Building',
    'Description',
    'CHECK #',
    'Amount Expected',
    'Finance Ops',
  ],

  MONEY_HEADERS: new Set(['Amount Expected']),

  NOTIFY_WEEKDAY: 4, // Thursday

  SNAPSHOT_KEY_PREFIX: 'snapshotSent',
  HASH_KEY_PREFIX: 'snapshotHashSent'
};

function notifySlackOnNewRows() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) throw new Error('Sheet not found');

  const now = new Date();
  if (now.getDay() !== CONFIG.NOTIFY_WEEKDAY) return;

  const ctx = getSheetContext_();

  const props = PropertiesService.getScriptProperties();
  const snapshotKey = getSnapshotKey_(ctx.ss);
  const hashKey = getHashKey_(ctx.ss);

  const currentSnapshot = buildSnapshot_(ctx.allValues, ctx.selectedCols);
  const currentHash = hashSnapshot_(currentSnapshot);

  const previousHash = props.getProperty(hashKey);
  const previousSnapshot = props.getProperty(snapshotKey);

  // first run -> baseline only
  if (!previousHash || !previousSnapshot) {
    props.setProperty(snapshotKey, JSON.stringify(currentSnapshot));
    props.setProperty(hashKey, currentHash);
    return;
  }

  if (previousHash === currentHash) return;

  const diff = diffSnapshots_(JSON.parse(previousSnapshot).rows, currentSnapshot.rows);
  const messages = buildSlackMessages_(ctx.ss, ctx.sheet, ctx.allValues, ctx.selectedCols, diff);

  messages.forEach(m => postToSlack_(m));

  props.setProperty(snapshotKey, JSON.stringify(currentSnapshot));
  props.setProperty(hashKey, currentHash);
}

/**
 * Manually registers the CURRENT sheet state as the baseline snapshot.
 * Does not send anything to Slack.
 */
function registerSnapshotManually() {
  const ctx = getSheetContext_();
  const props = PropertiesService.getScriptProperties();

  const snapshot = buildSnapshot_(ctx.allValues, ctx.selectedCols);
  const hash = hashSnapshot_(snapshot);

  props.setProperty(getSnapshotKey_(ctx.ss), JSON.stringify(snapshot));
  props.setProperty(getHashKey_(ctx.ss), hash);
}

/**
 * Sends a SAMPLE snapshot to Slack right now.
 * Does not overwrite the saved baseline snapshot.
 */
function sendSlackSample() {
  const ctx = getSheetContext_();
  const sampleDiff = { added: 0, removed: 0 };

  const messages = buildSlackMessages_(ctx.ss, ctx.sheet, ctx.allValues, ctx.selectedCols, sampleDiff, true);
  messages.forEach(m => postToSlack_(m));
}

/* CONTEXT */

function getSheetContext_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) throw new Error('Sheet not found');

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastCol <= 0) throw new Error('Sheet has no columns');

  const headers = sheet
    .getRange(CONFIG.HEADER_ROW, 1, 1, lastCol)
    .getValues()[0]
    .map(h => String(h || '').trim());

  const headerIndexMap = {};
  headers.forEach((h, i) => { headerIndexMap[h] = i; });

  const missing = CONFIG.INCLUDED_HEADERS.filter(h => headerIndexMap[h] === undefined);
  if (missing.length) {
    throw new Error('Missing headers: ' + missing.join(' | '));
  }

  const selectedCols = CONFIG.INCLUDED_HEADERS.map(h => ({
    header: h,
    index: headerIndexMap[h]
  }));

  const numRows = Math.max(0, lastRow - CONFIG.HEADER_ROW);
  const allValues = numRows > 0
    ? sheet.getRange(CONFIG.HEADER_ROW + 1, 1, numRows, lastCol).getValues()
    : [];

  return { ss, sheet, headers, selectedCols, allValues };
}

function getSnapshotKey_(ss) {
  return `${CONFIG.SNAPSHOT_KEY_PREFIX}_${ss.getId()}`;
}

function getHashKey_(ss) {
  return `${CONFIG.HASH_KEY_PREFIX}_${ss.getId()}`;
}

/* SNAPSHOT */

function buildSnapshot_(values, cols) {
  const rows = values
    .filter(r => r.some(c => c !== '' && c !== null))
    .map(r => cols.map(c => normalizeCell_(r[c.index], c.header)).join('|'))
    .sort();

  return { rows };
}

function hashSnapshot_(snapshot) {
  const raw = JSON.stringify(snapshot.rows);
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    raw,
    Utilities.Charset.UTF_8
  );

  return digest.map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}

function diffSnapshots_(oldRows, newRows) {
  const oldSet = new Set(oldRows);
  const newSet = new Set(newRows);

  let added = 0;
  let removed = 0;

  newSet.forEach(r => { if (!oldSet.has(r)) added++; });
  oldSet.forEach(r => { if (!newSet.has(r)) removed++; });

  return { added, removed };
}

/* SLACK TABLE */

function buildSlackMessages_(ss, sheet, values, cols, diff, isSample) {
  const sheetUrl = `${ss.getUrl()}#gid=${sheet.getSheetId()}`;

  const displayRows = values
    .filter(r => r.some(c => c !== '' && c !== null))
    .map(r => cols.map(c => normalizeCell_(r[c.index], c.header)));

  const headers = cols.map(c => truncate_(c.header, CONFIG.HEADER_MAX_LEN));
  const widths = computeWidths_(headers, displayRows);

  const chunks = [];
  for (let i = 0; i < displayRows.length; i += CONFIG.MAX_ROWS_PER_MESSAGE) {
    chunks.push(displayRows.slice(i, i + CONFIG.MAX_ROWS_PER_MESSAGE));
  }
  if (!chunks.length) chunks.push([]);

  const msgs = [];
  chunks.forEach((part, idx) => {
    const table = renderTable_(headers, part, widths);
    const partLabel = chunks.length > 1 ? `\nPart ${idx + 1}/${chunks.length}` : '';

    const intro = isSample
      ? `Matching Tool Sample${partLabel}\nCurrent rows: ${displayRows.length}\n`
      : `Matching Tool Update${partLabel}\nAdded rows: ${diff.added}\nRemoved rows: ${diff.removed}\nCurrent rows: ${displayRows.length}\n`;

    msgs.push(
      intro +
      `\n<${sheetUrl}|Open sheet>\n\n` +
      '```' + `\n${table}\n` + '```'
    );
  });

  return msgs;
}

function computeWidths_(headers, rows) {
  const w = headers.map(h => h.length);

  rows.slice(0, CONFIG.WIDTH_SAMPLE_ROWS).forEach(r => {
    r.forEach((c, i) => {
      w[i] = Math.min(CONFIG.MAX_COL_WIDTH, Math.max(w[i], String(c).length));
    });
  });

  return w;
}

function renderTable_(headers, rows, widths) {
  const pad = (s, w) => {
    s = String(s ?? '');
    if (s.length > w) s = s.slice(0, Math.max(0, w - 1)) + '…';
    return s.padEnd(w, ' ');
  };

  const lines = [
    '|' + headers.map((h, i) => pad(h, widths[i])).join('|') + '|',
    '|' + widths.map(w => '-'.repeat(w)).join('|') + '|'
  ];

  rows.forEach(r => {
    lines.push('|' + r.map((c, i) => pad(c, widths[i])).join('|') + '|');
  });

  return lines.join('\n');
}

function normalizeCell_(v, header) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  if (CONFIG.MONEY_HEADERS.has(header) && typeof v === 'number') {
    return v.toFixed(2);
  }
  return String(v || '').replace(/\s+/g, ' ').trim();
}

function truncate_(s, max) {
  s = String(s);
  return s.length <= max ? s : s.slice(0, max - 1) + '…';
}

function postToSlack_(text) {
  const webhookUrl = getRequiredScriptPropertyMatching_(CONFIG.SLACK_WEBHOOK_PROPERTY);
  const res = UrlFetchApp.fetch(webhookUrl, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ text }),
    muteHttpExceptions: true
  });

  const code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error(`Slack webhook post failed. HTTP ${code}. Response: ${res.getContentText()}`);
  }
}

function getRequiredScriptPropertyMatching_(key) {
  const value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value) throw new Error('Missing required Script Property: ' + key);
  return value;
}
