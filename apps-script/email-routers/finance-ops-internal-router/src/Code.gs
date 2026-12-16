const ODMAIL_CFG_MOS = {
  REQUIRED_USER: 'finance-team@example.com',

  SPREADSHEET_ID: 'YOUR_SHEET_ID',
  SHEET_NAMES: ['Dropped', 'Dropped Relo/App'],

  LOG_SPREADSHEET_ID: 'YOUR_SHEET_ID',
  LOG_SHEET_NAME: 'Email Router Finance-Ops-US',

  COL_CITY_PO: 'City-PO',
  COL_FINANCE_OPS: 'Finance Ops',

  LABEL_OD: 'OD',
  LABEL_TEAMMATE_A: 'OD/Teammate A',
  LABEL_DONE: 'Done!',

  SUBJECT_TITLES: [
    'Security Deposit Return Status',
    'Security Deposit Return & Move-out',
    'Follow-up Security Deposit Return & Move-out'
  ],

  LOOKBACK_DAYS: 3,
  RECOVER_LOOKBACK_DAYS: 3,

  INBOX_BATCH: 40,
  INBOX_MAX_MESSAGES: 80,

  OD_BATCH: 25,
  OD_MAX_THREADS: 60,

  SENT_BATCH: 25,
  SENT_MAX_THREADS: 50,

  RECOVER_BATCH: 25,
  RECOVER_MAX_THREADS: 80,

  PROCESSED_STORE_PREFIX: 'ODMAIL_PROCESSED_MSG_IDS_CHUNK_V7_',
  PROCESSED_INDEX_KEY: 'ODMAIL_PROCESSED_MSG_IDS_CHUNK_COUNT_V7',
  PROCESSED_TTL_DAYS: 14,
  PROCESSED_MAX_IDS: 1500,

  LABEL_CACHE_KEY: 'ODMAIL_LABEL_IDS_CACHE'
};



function runOdMosClassifierMOS() {
  const functionName = 'runOdMosClassifierMOS';
  const startedAt = new Date();
  const startMs = Date.now();

  let status = 'OK';
  let comment = '';

  const stats = {
    inboxScanned: 0,
    inboxRouted: 0,
    inboxRemovedFromInbox: 0,
    odThreadsScanned: 0,
    odPendingRepliesLabeled: 0,
    sentThreadsScanned: 0,
    sentMovedToDone: 0,
    sentPendingRepliesRouted: 0,
    skippedAlreadyProcessed: 0
  };

  try {
    const activeUser = Session.getActiveUser().getEmail();

    if (activeUser !== ODMAIL_CFG_MOS.REQUIRED_USER) {
      throw new Error(
        'This script must run under: ' + ODMAIL_CFG_MOS.REQUIRED_USER +
        ' | Current user: ' + activeUser
      );
    }

    const poMap = buildOdMailCityPoMapMOS_();
    const labelIds = ensureRouterLabelsMOS_();
    const processedStore = loadProcessedMessageStoreMOS_();

    processInboxMessagesMOS_(poMap, labelIds, processedStore, stats);
    processSentMessagesMOS_(poMap, labelIds, processedStore, stats);
    processODMainLabelThreadsMOS_(poMap, labelIds, processedStore, stats);

    saveProcessedMessageStoreMOS_(processedStore);

    comment =
      'Run completed successfully. Stats: ' +
      JSON.stringify(stats);

  } catch (err) {
    status = 'ERROR';
    comment = err && err.stack ? err.stack : String(err);
    throw err;

  } finally {
    const durationSec = ((Date.now() - startMs) / 1000).toFixed(2);
    logEmailRouterRunMOS_(functionName, startedAt, status, durationSec, comment);
  }
}



function installOdMosTriggerMOS() {
  const triggers = ScriptApp.getProjectTriggers();

  triggers.forEach(t => {
    if (t.getHandlerFunction() === 'runOdMosClassifierMOS') {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger('runOdMosClassifierMOS')
    .timeBased()
    .everyMinutes(15)
    .create();
}



/**
 * MANUAL RECOVERY ONLY.
 *
 * This function is NOT called by runOdMosClassifierMOS().
 *
 * It looks for external replies in Done! from the last 3 days,
 * where:
 * - the message is external;
 * - it contains / belongs to a thread with a valid OD City-PO;
 * - there is no later response from finance-team.
 *
 * Then it removes Done! from that specific external message and re-adds OD/Teammate A.
 */
function recoverDoneExternalRepliesMOSTeammateA() {
  const functionName = 'recoverDoneExternalRepliesMOSTeammateA';
  const startedAt = new Date();
  const startMs = Date.now();

  let status = 'OK';
  let comment = '';

  const stats = {
    doneThreadsScanned: 0,
    doneExternalRepliesReopened: 0,
    skippedNoPo: 0,
    skippedAlreadyAnsweredByFinanceOps: 0
  };

  try {
    const activeUser = Session.getActiveUser().getEmail();

    if (activeUser !== ODMAIL_CFG_MOS.REQUIRED_USER) {
      throw new Error(
        'This script must run under: ' + ODMAIL_CFG_MOS.REQUIRED_USER +
        ' | Current user: ' + activeUser
      );
    }

    const poMap = buildOdMailCityPoMapMOS_();
    const labelIds = ensureRouterLabelsMOS_();

    let start = 0;
    let processed = 0;

    const query =
      'label:"' + ODMAIL_CFG_MOS.LABEL_DONE + '" ' +
      'newer_than:' + ODMAIL_CFG_MOS.RECOVER_LOOKBACK_DAYS + 'd';

    while (processed < ODMAIL_CFG_MOS.RECOVER_MAX_THREADS) {
      const threads = GmailApp.search(query, start, ODMAIL_CFG_MOS.RECOVER_BATCH);
      if (!threads.length) break;

      threads.forEach(function(thread) {
        if (processed >= ODMAIL_CFG_MOS.RECOVER_MAX_THREADS) return;

        processed++;
        stats.doneThreadsScanned++;

        const messages = thread.getMessages() || [];
        if (!messages.length) return;

        const threadText = buildThreadSearchTextMOS_(messages);
        const posFound = collectAllValidOdPosForMessageMOS_(threadText, '', poMap);

        if (!posFound.length) {
          stats.skippedNoPo++;
          return;
        }

        const doneExternalMessages = messages.filter(function(m) {
          return isExternalMessageMOS_(m) && messageHasLabelIdMOS_(m.getId(), labelIds.done);
        });

        doneExternalMessages.forEach(function(m) {
          if (hasLaterFinanceOpsReplyMOS_(messages, m.getDate())) {
            stats.skippedAlreadyAnsweredByFinanceOps++;
            return;
          }

          modifyMessageLabelsMOS_(m.getId(), {
            add: [labelIds.teammateA],
            remove: [labelIds.done]
          });

          stats.doneExternalRepliesReopened++;
        });
      });

      start += threads.length;
    }

    comment =
      'Manual recovery completed successfully. Stats: ' +
      JSON.stringify(stats);

  } catch (err) {
    status = 'ERROR';
    comment = err && err.stack ? err.stack : String(err);
    throw err;

  } finally {
    const durationSec = ((Date.now() - startMs) / 1000).toFixed(2);
    logEmailRouterRunMOS_(functionName, startedAt, status, durationSec, comment);
  }
}



/******** helpers ********/

// Reads the MOS spreadsheet. Every valid City-PO is routed to TEAMMATE_A,
// regardless of the Finance Ops column.
function buildOdMailCityPoMapMOS_() {
  const ss = SpreadsheetApp.openById(ODMAIL_CFG_MOS.SPREADSHEET_ID);
  const result = {};

  ODMAIL_CFG_MOS.SHEET_NAMES.forEach(name => {
    const sh = ss.getSheetByName(name);
    if (!sh) return;

    const data = sh.getDataRange().getValues();
    if (!data || !data.length) return;

    const headers = data[0];
    const colPo = headers.indexOf(ODMAIL_CFG_MOS.COL_CITY_PO);

    if (colPo === -1) return;

    for (let i = 1; i < data.length; i++) {
      const po = normalizePoMOS_(data[i][colPo]);
      if (!po) continue;

      result[po] = 'TEAMMATE_A';
    }
  });

  return result;
}



function startsWithAllowedTitleMOS_(subject) {
  const s = normalizeSubjectMOS_(subject);

  return ODMAIL_CFG_MOS.SUBJECT_TITLES.some(function(title) {
    return s.startsWith(title.toUpperCase());
  });
}



function isStrictOdSubjectMOS_(subject) {
  const s = normalizeSubjectMOS_(subject);

  if (!startsWithAllowedTitleMOS_(s)) return false;
  if (s.indexOf('ACME US') === -1) return false;
  if (s.startsWith('MOVE-OUT & SECURITY DEPOSIT RETURN')) return false;

  return true;
}



function isSentNoReplyCleanupSubjectMOS_(subject) {
  const s = normalizeSubjectMOS_(subject);

  const poPattern = '[A-Z]{3}-\\d+[A-Z]?';

  const followUpPattern = new RegExp(
    '^FOLLOW-UP SECURITY DEPOSIT RETURN & MOVE-OUT\\s*-\\s*.+\\s*-\\s*.+\\s*-\\s*.+\\s*-\\s*ACME US\\s*-\\s*' +
    poPattern +
    '\\s+\\d+(ST|ND|RD|TH)\\s+ATTEMPT$'
  );

  const followUpPatternShort = new RegExp(
    '^FOLLOW-UP SECURITY DEPOSIT RETURN & MOVE-OUT\\s*-\\s*.+\\s*-\\s*.+\\s*-\\s*ACME US\\s*-\\s*' +
    poPattern +
    '\\s+\\d+(ST|ND|RD|TH)\\s+ATTEMPT$'
  );

  const statusPattern = new RegExp(
    '^SECURITY DEPOSIT RETURN STATUS\\s*-\\s*.+\\s*-\\s*.+\\s*-\\s*' +
    poPattern +
    '\\s*-\\s*ACME US$'
  );

  const moveOutPattern = new RegExp(
    '^SECURITY DEPOSIT RETURN & MOVE-OUT\\s+.+\\s*-\\s*.+\\s*-\\s*.+\\s*-\\s*ACME US\\s*-\\s*' +
    poPattern +
    '$'
  );

  const moveOutPatternShort = new RegExp(
    '^SECURITY DEPOSIT RETURN & MOVE-OUT\\s+.+\\s*-\\s*.+\\s*-\\s*ACME US\\s*-\\s*' +
    poPattern +
    '$'
  );

  return (
    followUpPattern.test(s) ||
    followUpPatternShort.test(s) ||
    statusPattern.test(s) ||
    moveOutPattern.test(s) ||
    moveOutPatternShort.test(s)
  );
}



function normalizeSubjectMOS_(subject) {
  return String(subject || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}



function getLabelMOS_(name) {
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}



/******** routing core ********/

function processInboxMessagesMOS_(poMap, labelIds, processedStore, stats) {
  let pageToken = null;
  let processed = 0;

  const query =
    'in:inbox newer_than:' + ODMAIL_CFG_MOS.LOOKBACK_DAYS + 'd';

  do {
    const res = Gmail.Users.Messages.list('me', {
      q: query,
      maxResults: Math.min(
        ODMAIL_CFG_MOS.INBOX_BATCH,
        ODMAIL_CFG_MOS.INBOX_MAX_MESSAGES - processed
      ),
      pageToken: pageToken
    });

    const messages = (res && res.messages) ? res.messages : [];
    if (!messages.length) break;

    for (let i = 0; i < messages.length; i++) {
      if (processed >= ODMAIL_CFG_MOS.INBOX_MAX_MESSAGES) break;

      const msgId = messages[i].id;

      if (isAlreadyProcessedMOS_(processedStore, msgId)) {
        stats.skippedAlreadyProcessed++;
        processed++;
        continue;
      }

      if (messageHasLabelIdMOS_(msgId, labelIds.done)) {
        markProcessedMOS_(processedStore, msgId);
        processed++;
        continue;
      }

      const msg = safeGetMessageMetadataMOS_(msgId);
      if (!msg) {
        processed++;
        continue;
      }

      stats.inboxScanned++;
      processed++;

      const meta = getHeaderMapMOS_(msg);
      const subject = meta['subject'] || '';
      const subjectNormalized = normalizeSubjectMOS_(subject);

      const addressText = [
        meta['to'] || '',
        meta['cc'] || '',
        meta['delivered-to'] || '',
        meta['x-forwarded-to'] || ''
      ].join(' | ');

      const subjectAllowed = isStrictOdSubjectMOS_(subjectNormalized);

      const posFromSubject = collectAllValidOdPosForMessageMOS_(subjectNormalized, '', poMap);
      const posFromAddresses = collectAllValidOdPosForMessageMOS_('', addressText, poMap);
      const posFound = uniqueArrayMOS_(posFromSubject.concat(posFromAddresses));

      const qualifies =
        (subjectAllowed && posFound.length > 0) ||
        (posFromAddresses.length > 0);

      if (!qualifies) {
        continue;
      }

      const removeLabels = ['INBOX'];

      modifyMessageLabelsMOS_(msgId, {
        add: [labelIds.teammateA],
        remove: uniqueArrayMOS_(removeLabels)
      });

      markProcessedMOS_(processedStore, msgId);

      stats.inboxRouted++;
      stats.inboxRemovedFromInbox++;
    }

    pageToken = res.nextPageToken || null;

  } while (pageToken && processed < ODMAIL_CFG_MOS.INBOX_MAX_MESSAGES);
}



function processSentMessagesMOS_(poMap, labelIds, processedStore, stats) {
  let start = 0;
  let processed = 0;

  const query =
    'in:sent ' +
    'newer_than:' + ODMAIL_CFG_MOS.LOOKBACK_DAYS + 'd ' +
    '(' +
      'subject:"Follow-up Security Deposit Return & Move-out" OR ' +
      'subject:"Security Deposit Return Status" OR ' +
      'subject:"Security Deposit Return & Move-out"' +
    ')';

  while (processed < ODMAIL_CFG_MOS.SENT_MAX_THREADS) {
    const threads = GmailApp.search(query, start, ODMAIL_CFG_MOS.SENT_BATCH);
    if (!threads.length) break;

    threads.forEach(function(thread) {
      if (processed >= ODMAIL_CFG_MOS.SENT_MAX_THREADS) return;

      stats.sentThreadsScanned++;
      processed++;

      const messages = thread.getMessages();

      const originalMsg = messages.find(function(m) {
        const from = String(m.getFrom() || '').toLowerCase();
        const subject = m.getSubject() || '';

        return (
          from.indexOf(ODMAIL_CFG_MOS.REQUIRED_USER.toLowerCase()) !== -1 &&
          isSentNoReplyCleanupSubjectMOS_(subject)
        );
      });

      if (!originalMsg) return;

      const originalMsgId = originalMsg.getId();

      if (messageHasLabelIdMOS_(originalMsgId, labelIds.done)) {
        return;
      }

      const subject = originalMsg.getSubject() || '';
      const subjectNormalized = normalizeSubjectMOS_(subject);

      const posInSubject = collectAllValidOdPosForMessageMOS_(subjectNormalized, '', poMap);

      const externalReplyMessages = getExternalReplyMessagesMOS_(messages, originalMsgId);
      const pendingExternalMessages = getPendingExternalMessagesMOS_(messages, labelIds);
      const externalReplyExists = externalReplyMessages.length > 0;

      const threadReplyKey = buildThreadReplyProcessedKeyMOS_(thread, pendingExternalMessages);

      if (externalReplyExists && pendingExternalMessages.length > 0) {
        if (isAlreadyProcessedMOS_(processedStore, threadReplyKey)) {
          stats.skippedAlreadyProcessed++;
          return;
        }

        pendingExternalMessages.forEach(function(m) {
          modifyMessageLabelsMOS_(m.getId(), {
            add: [labelIds.teammateA],
            remove: []
          });
        });

        markProcessedMOS_(processedStore, threadReplyKey);
        stats.sentPendingRepliesRouted++;
        return;
      }

      if (externalReplyExists && pendingExternalMessages.length === 0) {
        clearOperationalLabelsFromThreadMOS_(messages, labelIds);
        return;
      }

      if (isAlreadyProcessedMOS_(processedStore, originalMsgId)) {
        stats.skippedAlreadyProcessed++;
        return;
      }

      if (!posInSubject.length) {
        markProcessedMOS_(processedStore, originalMsgId);
        return;
      }

      const removeLabels = [];
      if (labelIds.teammateA) removeLabels.push(labelIds.teammateA);

      modifyMessageLabelsMOS_(originalMsgId, {
        add: [labelIds.done],
        remove: uniqueArrayMOS_(removeLabels)
      });

      markProcessedMOS_(processedStore, originalMsgId);
      stats.sentMovedToDone++;
    });

    start += threads.length;
  }
}



function processODMainLabelThreadsMOS_(poMap, labelIds, processedStore, stats) {
  let start = 0;
  let processed = 0;

  const query =
    'label:"' + ODMAIL_CFG_MOS.LABEL_OD + '" ' +
    'newer_than:' + ODMAIL_CFG_MOS.LOOKBACK_DAYS + 'd';

  while (processed < ODMAIL_CFG_MOS.OD_MAX_THREADS) {
    const threads = GmailApp.search(query, start, ODMAIL_CFG_MOS.OD_BATCH);
    if (!threads.length) break;

    threads.forEach(function(thread) {
      if (processed >= ODMAIL_CFG_MOS.OD_MAX_THREADS) return;

      processed++;
      stats.odThreadsScanned++;

      routeOnlyPendingExternalMessagesMOS_(thread, poMap, labelIds, stats);
    });

    start += threads.length;
  }
}



/******** pending-message routing ********/

function routeOnlyPendingExternalMessagesMOS_(thread, poMap, labelIds, stats) {
  const messages = thread.getMessages() || [];
  if (!messages.length) return false;

  const allText = buildThreadSearchTextMOS_(messages);
  const posFound = collectAllValidOdPosForMessageMOS_(allText, '', poMap);

  if (!posFound.length) return false;

  const pendingExternalMessages = getPendingExternalMessagesMOS_(messages, labelIds);

  if (!pendingExternalMessages.length) {
    return false;
  }

  pendingExternalMessages.forEach(function(m) {
    modifyMessageLabelsMOS_(m.getId(), {
      add: [labelIds.teammateA],
      remove: []
    });
  });

  stats.odPendingRepliesLabeled++;
  return true;
}



function getLatestFinanceOpsReplyTimeMOS_(messages) {
  let latest = 0;

  (messages || []).forEach(function(m) {
    if (!isExternalMessageMOS_(m)) {
      const d = m.getDate();
      const t = d instanceof Date ? d.getTime() : 0;
      if (t > latest) latest = t;
    }
  });

  return latest;
}



function getPendingExternalMessagesMOS_(messages, labelIds) {
  const lastInternalTime = getLatestFinanceOpsReplyTimeMOS_(messages);

  return (messages || []).filter(function(m) {
    if (!isExternalMessageMOS_(m)) return false;

    const d = m.getDate();
    const t = d instanceof Date ? d.getTime() : 0;

    if (t <= lastInternalTime) return false;

    if (messageHasLabelIdMOS_(m.getId(), labelIds.done)) return false;

    return true;
  });
}



function clearOperationalLabelsFromThreadMOS_(messages, labelIds) {
  const removeLabels = [];

  if (labelIds.teammateA) removeLabels.push(labelIds.teammateA);

  (messages || []).forEach(function(m) {
    if (messageHasLabelIdMOS_(m.getId(), labelIds.done)) return;

    modifyMessageLabelsMOS_(m.getId(), {
      add: [],
      remove: uniqueArrayMOS_(removeLabels)
    });
  });
}



/******** label helpers with cache ********/

function ensureRouterLabelsMOS_() {
  const cached = loadLabelCacheMOS_();

  const labels = {
    od: getOrResolveLabelIdMOS_(ODMAIL_CFG_MOS.LABEL_OD, cached),
    teammateA: getOrResolveLabelIdMOS_(ODMAIL_CFG_MOS.LABEL_TEAMMATE_A, cached),
    done: getOrResolveLabelIdMOS_(ODMAIL_CFG_MOS.LABEL_DONE, cached)
  };

  saveLabelCacheMOS_(cached);
  return labels;
}



function getOrResolveLabelIdMOS_(labelName, cache) {
  if (cache[labelName]) return cache[labelName];

  const labelsRes = Gmail.Users.Labels.list('me');
  const labels = (labelsRes && labelsRes.labels) ? labelsRes.labels : [];

  const existing = labels.find(function(l) {
    return l.type === 'user' && l.name === labelName;
  });

  if (existing) {
    cache[labelName] = existing.id;
    return existing.id;
  }

  const created = Gmail.Users.Labels.create({
    name: labelName,
    labelListVisibility: 'labelShow',
    messageListVisibility: 'show'
  }, 'me');

  cache[labelName] = created.id;
  return created.id;
}



function loadLabelCacheMOS_() {
  const raw = PropertiesService
    .getScriptProperties()
    .getProperty(ODMAIL_CFG_MOS.LABEL_CACHE_KEY);

  try {
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}



function saveLabelCacheMOS_(cache) {
  PropertiesService
    .getScriptProperties()
    .setProperty(ODMAIL_CFG_MOS.LABEL_CACHE_KEY, JSON.stringify(cache || {}));
}



function modifyMessageLabelsMOS_(messageId, cfg) {
  Gmail.Users.Messages.modify({
    addLabelIds: cfg.add || [],
    removeLabelIds: cfg.remove || []
  }, 'me', messageId);
}



/******** parsing helpers ********/

function getHeaderMapMOS_(message) {
  const headers = (((message || {}).payload || {}).headers || []);
  const out = {};

  headers.forEach(function(h) {
    if (!h || !h.name) return;
    out[String(h.name || '').toLowerCase()] = h.value || '';
  });

  return out;
}



function collectAllValidOdPosForMessageMOS_(subjectText, addressText, poMap) {
  const found = {};

  extractPosFromTextMOS_(subjectText).forEach(function(po) {
    if (poMap[po]) found[po] = true;
  });

  extractPosFromTextMOS_(addressText).forEach(function(po) {
    if (poMap[po]) found[po] = true;
  });

  return Object.keys(found);
}



function extractPosFromTextMOS_(text) {
  const raw = String(text || '').toUpperCase();

  const matches = raw.match(/\b[A-Z]{3}-\d+[A-Z]\b/g) || [];

  return uniqueArrayMOS_(
    matches.map(function(po) {
      return normalizePoMOS_(po);
    }).filter(Boolean)
  );
}



function normalizePoMOS_(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}



function uniqueArrayMOS_(arr) {
  const seen = {};
  const out = [];

  (arr || []).forEach(function(v) {
    const key = String(v || '');
    if (!key || seen[key]) return;
    seen[key] = true;
    out.push(v);
  });

  return out;
}



function buildThreadSearchTextMOS_(messages) {
  const parts = [];

  (messages || []).forEach(function(m) {
    try {
      parts.push(m.getSubject() || '');
      parts.push(m.getTo() || '');
      parts.push(m.getCc() || '');
      parts.push(m.getFrom() || '');

      const body = m.getPlainBody ? m.getPlainBody() : '';
      if (body) parts.push(body.slice(0, 12000));

    } catch (e) {
      Logger.log('Failed to read message text for PO routing: ' + e);
    }
  });

  return parts.join('\n');
}



/******** reply helpers ********/

function hasExternalReplyMOS_(messages, originalMsgId) {
  return getExternalReplyMessagesMOS_(messages, originalMsgId).length > 0;
}



function getExternalReplyMessagesMOS_(messages, originalMsgId) {
  return (messages || []).filter(function(m) {
    if (m.getId() === originalMsgId) return false;
    return isExternalMessageMOS_(m);
  });
}



function isExternalMessageMOS_(m) {
  const from = String(m.getFrom() || '').toLowerCase();
  return from.indexOf(ODMAIL_CFG_MOS.REQUIRED_USER.toLowerCase()) === -1;
}



function hasLaterFinanceOpsReplyMOS_(messages, dateObj) {
  const baseTime = dateObj instanceof Date ? dateObj.getTime() : 0;

  return (messages || []).some(function(m) {
    const from = String(m.getFrom() || '').toLowerCase();
    const dt = m.getDate();
    const t = dt instanceof Date ? dt.getTime() : 0;

    return (
      from.indexOf(ODMAIL_CFG_MOS.REQUIRED_USER.toLowerCase()) !== -1 &&
      t > baseTime
    );
  });
}



function buildThreadReplyProcessedKeyMOS_(thread, externalReplyMessages) {
  const latestExternalReplyId = externalReplyMessages
    .map(function(m) { return m.getId(); })
    .sort()
    .join(',');

  return 'THREAD_REPLY|' + thread.getId() + '|' + latestExternalReplyId;
}



/******** safe Gmail helpers ********/

function safeGetMessageMetadataMOS_(msgId) {
  const options = {
    format: 'metadata',
    metadataHeaders: ['Subject', 'To', 'Cc', 'Delivered-To', 'X-Forwarded-To', 'From']
  };

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return Gmail.Users.Messages.get('me', msgId, options);
    } catch (err) {
      const msg = String(err || '');
      if (msg.indexOf('Empty response') !== -1 && attempt < 3) {
        Utilities.sleep(500 * attempt);
        continue;
      }
      Logger.log('Skipped message due to Gmail get error: ' + msgId + ' | ' + msg);
      return null;
    }
  }

  return null;
}



function messageHasLabelIdMOS_(msgId, labelId) {
  if (!msgId || !labelId) return false;

  try {
    const msg = Gmail.Users.Messages.get('me', msgId, {
      format: 'minimal'
    });

    const labelIds = msg && msg.labelIds ? msg.labelIds : [];
    return labelIds.indexOf(labelId) !== -1;

  } catch (e) {
    Logger.log('Failed to read message labels: ' + msgId + ' | ' + e);
    return false;
  }
}



/******** processed ids backend store - chunked ********/

function loadProcessedMessageStoreMOS_() {
  const props = PropertiesService.getScriptProperties();
  const chunkCount = Number(props.getProperty(ODMAIL_CFG_MOS.PROCESSED_INDEX_KEY) || 0);

  const store = {};

  for (let i = 0; i < chunkCount; i++) {
    const raw = props.getProperty(ODMAIL_CFG_MOS.PROCESSED_STORE_PREFIX + i);
    if (!raw) continue;

    raw.split('\n').forEach(function(line) {
      const parts = line.split('|');
      if (parts.length !== 2) return;

      const id = parts[0];
      const ts = Number(parts[1] || 0);
      if (id && ts) store[id] = ts;
    });
  }

  pruneProcessedStoreMOS_(store);
  return store;
}



function saveProcessedMessageStoreMOS_(store) {
  pruneProcessedStoreMOS_(store);

  const props = PropertiesService.getScriptProperties();
  const oldCount = Number(props.getProperty(ODMAIL_CFG_MOS.PROCESSED_INDEX_KEY) || 0);

  for (let i = 0; i < oldCount; i++) {
    props.deleteProperty(ODMAIL_CFG_MOS.PROCESSED_STORE_PREFIX + i);
  }

  const lines = Object.keys(store).map(function(id) {
    return id + '|' + store[id];
  });

  const chunkSize = 250;
  const chunks = [];

  for (let i = 0; i < lines.length; i += chunkSize) {
    chunks.push(lines.slice(i, i + chunkSize).join('\n'));
  }

  chunks.forEach(function(chunk, idx) {
    props.setProperty(ODMAIL_CFG_MOS.PROCESSED_STORE_PREFIX + idx, chunk);
  });

  props.setProperty(ODMAIL_CFG_MOS.PROCESSED_INDEX_KEY, String(chunks.length));
}



function isAlreadyProcessedMOS_(store, msgId) {
  return !!store[msgId];
}



function markProcessedMOS_(store, msgId) {
  store[msgId] = Date.now();
}



function pruneProcessedStoreMOS_(store) {
  const now = Date.now();
  const ttlMs = ODMAIL_CFG_MOS.PROCESSED_TTL_DAYS * 24 * 60 * 60 * 1000;

  Object.keys(store).forEach(function(msgId) {
    const ts = Number(store[msgId] || 0);
    if (!ts || (now - ts) > ttlMs) {
      delete store[msgId];
    }
  });

  const ids = Object.keys(store);
  if (ids.length <= ODMAIL_CFG_MOS.PROCESSED_MAX_IDS) return;

  ids.sort(function(a, b) {
    return Number(store[a] || 0) - Number(store[b] || 0);
  });

  const excess = ids.length - ODMAIL_CFG_MOS.PROCESSED_MAX_IDS;
  for (let i = 0; i < excess; i++) {
    delete store[ids[i]];
  }
}



/******** execution log ********/

function logEmailRouterRunMOS_(functionName, timestamp, status, durationSec, comment) {
  try {
    const ss = SpreadsheetApp.openById(ODMAIL_CFG_MOS.LOG_SPREADSHEET_ID);
    let sh = ss.getSheetByName(ODMAIL_CFG_MOS.LOG_SHEET_NAME);

    if (!sh) {
      sh = ss.insertSheet(ODMAIL_CFG_MOS.LOG_SHEET_NAME);
    }

    if (sh.getLastRow() === 0) {
      sh.appendRow(['Function', 'Timestamp', 'Status', 'Duration (sec)', 'Comment']);
    }

    sh.appendRow([
      functionName,
      timestamp,
      status,
      Number(durationSec),
      String(comment || '').slice(0, 45000)
    ]);

  } catch (logErr) {
    Logger.log('Failed to write Email Router log: ' + logErr);
  }
}
