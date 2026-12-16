const V9 = {
  MATCH_SS_ID: 'YOUR_SHEET_ID',

  BANK_SS_ID: 'YOUR_SHEET_ID',
  BANK_TAB_EXPORT: 'USA',
  BANK_TABS_MATCH: ['USA', 'USA_PX'],

  NY_SS_ID: 'YOUR_SHEET_ID',
  NY_TAB: 'ALL',

  ONDEMAND_SS_ID: 'YOUR_SHEET_ID',
  ONDEMAND_TABS: ['Dropped', 'Dropped Relo/App'],

  CORE_SS_ID: 'YOUR_SHEET_ID',
  CORE_TAB: 'dropped-core',

  DATA_NY_SHEET: 'NY Checks Sheet Data',
  DATA_BT_SHEET: 'Bank Trasaction Data',

  OUT_VALUE: 'Results by value',
  OUT_NAME: 'Results by Name',
  OUT_MAIN: 'Results Values x Names (MAIN)',

  NAME_SIM_MED: 0.60,

  MAX_BT_CANDS: 25,
  MAX_NY_CANDS: 20,

  AMOUNT_DECIMALS: 2
};

/********************
 * Orchestrator
 ********************/
function runMatchingTool_V9_All() {
  syncDataSources_V9_();
  runResultsByValue_V9();
  runResultsByName_V9();
  runResultsMain_V9();
}

/********************
 * Trigger setup (every 3 hours)
 ********************/
function setupTrigger_MatchingEvery3Hours_V9() {
  const handler = 'runMatchingTool_V9_All';
  deleteTriggersByHandler_(handler);
  ScriptApp.newTrigger(handler).timeBased().everyHours(3).create();
}

function removeTrigger_MatchingEvery3Hours_V9() {
  deleteTriggersByHandler_('runMatchingTool_V9_All');
}

/********************
 * 1) RESULTS BY VALUE (Exact value only, independent)
 ********************/
function runResultsByValue_V9() {
  const ss = SpreadsheetApp.openById(V9.MATCH_SS_ID);

  const expected = buildExpectedTargets_V9_();
  const nyRows = readNYChecks_V9_();
  const btRows = readBankTransactions_V9_();

  const nyMap = groupByAmountAbs_(nyRows, 'amount', V9.AMOUNT_DECIMALS);
  const btMap = groupByAmountAbs_(btRows, 'creditAmount', V9.AMOUNT_DECIMALS);

  const out = [];

  for (let i = 0; i < expected.length; i++) {
    const exp = expected[i];
    const key = roundKeyAbs_(exp.amountExpected, V9.AMOUNT_DECIMALS);

    const nyList = nyMap[key] || [];
    const btList = btMap[key] || [];

    for (let n = 0; n < nyList.length; n++) {
      const ny = nyList[n];
      out.push(buildStandardRow_({
        origin: 'NY Check',
        btTab: '',
        matchedPair: 'NY Value Match (AMOUNT = Expected)',
        similarity: '',
        sourceTab: exp.sourceTab,
        cityPO: exp.cityPO,
        landlord: exp.landlord,
        name: ny.name,
        client: '',
        txDate: '',
        txType: '',
        desc: '',
        checkNo: ny.check,
        checkDate: ny.date,
        nyAmount: ny.amount,
        btCredit: '',
        amountExpected: exp.amountExpected,
        financeOps: exp.financeOps
      }));
    }

    for (let b = 0; b < btList.length; b++) {
      const bt = btList[b];
      out.push(buildStandardRow_({
        origin: 'BT',
        btTab: bt.btTab,
        matchedPair: 'BT Value Match (Credit Amount = Expected)',
        similarity: '',
        sourceTab: exp.sourceTab,
        cityPO: exp.cityPO,
        landlord: exp.landlord,
        name: '',
        client: bt.client,
        txDate: bt.transactionDate,
        txType: bt.transactionType,
        desc: bt.description,
        checkNo: '',
        checkDate: '',
        nyAmount: '',
        btCredit: bt.creditAmount,
        amountExpected: exp.amountExpected,
        financeOps: exp.financeOps
      }));
    }
  }

  writeResultsInPlace_(ss, V9.OUT_VALUE, standardHeader_(), out);
}

/********************
 * 2) RESULTS BY NAME (independent, approx allowed)
 ********************/
function runResultsByName_V9() {
  const ss = SpreadsheetApp.openById(V9.MATCH_SS_ID);

  const expected = buildExpectedTargets_V9_();
  const nyRows = readNYChecks_V9_();
  const btRows = readBankTransactions_V9_();

  const nyTokenIndex = buildTokenIndex_(nyRows, r => r._tok);
  const btTokenIndex = buildTokenIndex_(btRows, r => r._clientTok);

  const out = [];

  for (let i = 0; i < expected.length; i++) {
    const exp = expected[i];

    const nyCand = collectCandidatesByTokens_(
      nyRows,
      nyTokenIndex,
      exp._llTok,
      V9.MAX_NY_CANDS,
      ny => similarityEntity_(ny._ent, ny._tok, exp._llEnt, exp._llTok)
    );

    const btCand = collectCandidatesByTokens_(
      btRows,
      btTokenIndex,
      exp._llTok,
      V9.MAX_BT_CANDS,
      bt => similarityEntity_(bt._clientEnt, bt._clientTok, exp._llEnt, exp._llTok)
    );

    // A) Landlord x NAME (NY)
    for (let a = 0; a < nyCand.length; a++) {
      const ny = nyCand[a].item;
      const sim = similarityEntity_(ny._ent, ny._tok, exp._llEnt, exp._llTok);
      const sub = substringMatchNormalized_(ny.name, exp.landlord);
      if (sim >= V9.NAME_SIM_MED || sub) {
        out.push(buildStandardRow_({
          origin: 'NY Check',
          btTab: '',
          matchedPair: 'Landlord x NAME',
          similarity: sim,
          sourceTab: exp.sourceTab,
          cityPO: exp.cityPO,
          landlord: exp.landlord,
          name: ny.name,
          client: '',
          txDate: '',
          txType: '',
          desc: '',
          checkNo: ny.check,
          checkDate: ny.date,
          nyAmount: ny.amount,
          btCredit: '',
          amountExpected: exp.amountExpected,
          financeOps: exp.financeOps
        }));
      }
    }

    // B) Client x Landlord (BT)
    for (let b = 0; b < btCand.length; b++) {
      const bt = btCand[b].item;
      const sim = similarityEntity_(bt._clientEnt, bt._clientTok, exp._llEnt, exp._llTok);
      const sub = substringMatchNormalized_(bt.client, exp.landlord);
      if (sim >= V9.NAME_SIM_MED || sub) {
        out.push(buildStandardRow_({
          origin: 'BT',
          btTab: bt.btTab,
          matchedPair: 'Client x Landlord',
          similarity: sim,
          sourceTab: exp.sourceTab,
          cityPO: exp.cityPO,
          landlord: exp.landlord,
          name: '',
          client: bt.client,
          txDate: bt.transactionDate,
          txType: bt.transactionType,
          desc: bt.description,
          checkNo: '',
          checkDate: '',
          nyAmount: '',
          btCredit: bt.creditAmount,
          amountExpected: exp.amountExpected,
          financeOps: exp.financeOps
        }));
      }
    }
  }

  writeResultsInPlace_(ss, V9.OUT_NAME, standardHeader_(), out);
}

/********************
 * 3) MAIN (Name rule + Exact value, independent)
 ********************/
function runResultsMain_V9() {
  const ss = SpreadsheetApp.openById(V9.MATCH_SS_ID);

  const expected = buildExpectedTargets_V9_();
  const nyRows = readNYChecks_V9_();
  const btRows = readBankTransactions_V9_();

  const nyMap = groupByAmountAbs_(nyRows, 'amount', V9.AMOUNT_DECIMALS);
  const btMap = groupByAmountAbs_(btRows, 'creditAmount', V9.AMOUNT_DECIMALS);

  const out = [];

  for (let i = 0; i < expected.length; i++) {
    const exp = expected[i];
    const key = roundKeyAbs_(exp.amountExpected, V9.AMOUNT_DECIMALS);

    const nyList = nyMap[key] || [];
    const btList = btMap[key] || [];

    // NY MAIN: exact value by bucket; require Landlord x NAME name match
    for (let n = 0; n < nyList.length; n++) {
      const ny = nyList[n];
      const sim = similarityEntity_(ny._ent, ny._tok, exp._llEnt, exp._llTok);
      const sub = substringMatchNormalized_(ny.name, exp.landlord);
      if (sim >= V9.NAME_SIM_MED || sub) {
        out.push(buildStandardRow_({
          origin: 'NY Check',
          btTab: '',
          matchedPair: 'NY Exact Value + Landlord x NAME',
          similarity: sim,
          sourceTab: exp.sourceTab,
          cityPO: exp.cityPO,
          landlord: exp.landlord,
          name: ny.name,
          client: '',
          txDate: '',
          txType: '',
          desc: '',
          checkNo: ny.check,
          checkDate: ny.date,
          nyAmount: ny.amount,
          btCredit: '',
          amountExpected: exp.amountExpected,
          financeOps: exp.financeOps
        }));
      }
    }

    // BT MAIN: exact value by bucket; require Client x Landlord name match
    for (let b = 0; b < btList.length; b++) {
      const bt = btList[b];
      const sim = similarityEntity_(bt._clientEnt, bt._clientTok, exp._llEnt, exp._llTok);
      const sub = substringMatchNormalized_(bt.client, exp.landlord);
      if (sim >= V9.NAME_SIM_MED || sub) {
        out.push(buildStandardRow_({
          origin: 'BT',
          btTab: bt.btTab,
          matchedPair: 'BT Exact Value + Client x Landlord',
          similarity: sim,
          sourceTab: exp.sourceTab,
          cityPO: exp.cityPO,
          landlord: exp.landlord,
          name: '',
          client: bt.client,
          txDate: bt.transactionDate,
          txType: bt.transactionType,
          desc: bt.description,
          checkNo: '',
          checkDate: '',
          nyAmount: '',
          btCredit: bt.creditAmount,
          amountExpected: exp.amountExpected,
          financeOps: exp.financeOps
        }));
      }
    }
  }

  writeResultsInPlace_(ss, V9.OUT_MAIN, standardHeader_(), out);
}

/********************
 * DATA SYNC
 ********************/
function syncDataSources_V9_() {
  const ss = SpreadsheetApp.openById(V9.MATCH_SS_ID);

  // NY ALL -> NY Checks Sheet Data
  const nySS = SpreadsheetApp.openById(V9.NY_SS_ID);
  const nySh = nySS.getSheetByName(V9.NY_TAB);
  if (!nySh) throw new Error('NY sheet not found: ' + V9.NY_TAB);
  const nyData = nySh.getDataRange().getValues();
  const outNy = getOrCreateSheet_(ss, V9.DATA_NY_SHEET);
outNy.clearContents();

if (nyData.length) {
  outNy.getRange(1, 1, nyData.length, nyData[0].length).setValues(nyData);

  // ===== ADD TOTAL ROW FOR AMOUNT (COLUMN D) =====
  const lastDataRow = nyData.length;
  const totalRow = lastDataRow + 1;

  // Label
  outNy.getRange(totalRow, 3).setValue('TOTAL');

  // SUM formula for column D (AMOUNT)
  outNy.getRange(totalRow, 4).setFormula(
    `=SUM(D2:D${lastDataRow})`
  );

  // Currency format $
  outNy.getRange(totalRow, 4).setNumberFormat('$#,##0.00');
}


  // Bank USA -> Bank Trasaction Data
  const bankSS = SpreadsheetApp.openById(V9.BANK_SS_ID);
  const bankSh = bankSS.getSheetByName(V9.BANK_TAB_EXPORT);
  if (!bankSh) throw new Error('Bank sheet not found: ' + V9.BANK_TAB_EXPORT);
  const btData = bankSh.getDataRange().getValues();
  const outBt = getOrCreateSheet_(ss, V9.DATA_BT_SHEET);
  outBt.clearContents();
  if (btData.length) outBt.getRange(1, 1, btData.length, btData[0].length).setValues(btData);
}

/********************
 * SOURCE READERS
 ********************/
function readNYChecks_V9_() {
  const nySS = SpreadsheetApp.openById(V9.NY_SS_ID);
  const sh = nySS.getSheetByName(V9.NY_TAB);
  if (!sh) throw new Error('NY sheet not found: ' + V9.NY_TAB);

  const data = sh.getDataRange().getValues();
  if (data.length < 2) return [];

  const idx = getHeaderIndexes_(data[0], { name: 'NAME:', check: 'CHECK #', amount: 'AMOUNT', date: 'DATE' });

  const out = [];
  for (let r = 1; r < data.length; r++) {
    const amt = normalizeAmount_(data[r][idx.amount]);
    if (amt === null) continue;

    const name = String(data[r][idx.name] || '').trim();

    out.push({
      name,
      check: String(data[r][idx.check] || '').trim(),
      amount: amt,
      date: data[r][idx.date] || '',
      _ent: normEntity_(name),
      _tok: tokenizeEntity_(name)
    });
  }
  return out;
}

function readBankTransactions_V9_() {
  const bankSS = SpreadsheetApp.openById(V9.BANK_SS_ID);
  const out = [];

  for (let t = 0; t < V9.BANK_TABS_MATCH.length; t++) {
    const tabName = V9.BANK_TABS_MATCH[t];
    const sh = bankSS.getSheetByName(tabName);
    if (!sh) continue;

    const data = sh.getDataRange().getValues();
    if (data.length < 2) continue;

    const idx = getHeaderIndexes_(data[0], {
      transactionDate: 'Transaction Date',
      transactionType: 'Transaction Type',
      description: 'Description',
      client: 'Client',
      creditAmount: 'Credit Amount'
    });

    for (let r = 1; r < data.length; r++) {
      const credit = normalizeAmount_(data[r][idx.creditAmount]);
      if (credit === null) continue;

      const desc = String(data[r][idx.description] || '').trim();
      const client = String(data[r][idx.client] || '').trim();

      out.push({
        btTab: tabName,
        transactionDate: data[r][idx.transactionDate] || '',
        transactionType: data[r][idx.transactionType] || '',
        description: desc,
        client: client,
        creditAmount: credit,
        _clientEnt: normEntity_(client),
        _clientTok: tokenizeEntity_(client)
      });
    }
  }
  return out;
}

function buildExpectedTargets_V9_() {
  const targets = [];

  // OnDemand
  const odSS = SpreadsheetApp.openById(V9.ONDEMAND_SS_ID);
  for (let i = 0; i < V9.ONDEMAND_TABS.length; i++) {
    const tab = V9.ONDEMAND_TABS[i];
    const sh = odSS.getSheetByName(tab);
    if (!sh) throw new Error('OnDemand sheet not found: ' + tab);

    const data = sh.getDataRange().getValues();
    if (data.length < 2) continue;

    const idx = getHeaderIndexes_(data[0], {
      cityPO: 'City-PO',
      landlord: 'Landlord - Building',
      amountExpected: 'Amount Expected',
      financeOps: 'Finance Ops',
      propertySettled: 'Property Settled'
    });

    for (let r = 1; r < data.length; r++) {
      if (String(data[r][idx.propertySettled] || '').trim() !== '') continue;

      const amt = normalizeAmount_(data[r][idx.amountExpected]);
      if (amt === null || Math.abs(amt) < 0.000001) continue;

      const landlord = String(data[r][idx.landlord] || '').trim();
      const cityPO = String(data[r][idx.cityPO] || '').trim();

      targets.push({
        amountExpected: amt,
        cityPO,
        landlord,
        financeOps: String(data[r][idx.financeOps] || '').trim(),
        sourceTab: tab,
        _llEnt: normEntity_(landlord),
        _llTok: tokenizeEntity_(landlord)
      });
    }
  }

  // Core
  const coreSS = SpreadsheetApp.openById(V9.CORE_SS_ID);
  const coreSh = coreSS.getSheetByName(V9.CORE_TAB);
  if (!coreSh) throw new Error('Core sheet not found: ' + V9.CORE_TAB);

  const coreData = coreSh.getDataRange().getValues();
  if (coreData.length >= 2) {
    const idx = getHeaderIndexes_(coreData[0], {
      cityPO: 'City-PO',
      landlord: 'Landlord - Building',
      isSettled: 'Is it settled?',
      amountExp: 'Amount expecting to get back / amount received'
    });

    for (let r = 1; r < coreData.length; r++) {
      if (String(coreData[r][idx.isSettled] || '').trim() !== '') continue;

      const amt = normalizeAmount_(coreData[r][idx.amountExp]);
      if (amt === null || Math.abs(amt) < 0.000001) continue;

      const landlord = String(coreData[r][idx.landlord] || '').trim();
      const cityPO = String(coreData[r][idx.cityPO] || '').trim();

      targets.push({
        amountExpected: amt,
        cityPO,
        landlord,
        financeOps: 'CORE',
        sourceTab: V9.CORE_TAB,
        _llEnt: normEntity_(landlord),
        _llTok: tokenizeEntity_(landlord)
      });
    }
  }

  return targets;
}

/********************
 * OUTPUT
 ********************/
function standardHeader_() {
  return [
    'Origin',
    'BT TAB',
    'Matched Pair',
    'Similarity',
    'Source Tab',
    'City-PO',
    'Landlord - Building',
    'NAME:',
    'Client',
    'Transaction Date',
    'Transaction Type',
    'Description',
    'CHECK #',
    'Date',
    'AMOUNT',
    'Credit Amount',
    'Amount Expected',
    'Finance Ops'
  ];
}

function buildStandardRow_(p) {
  return {
    'Origin': p.origin || '',
    'BT TAB': p.btTab || '',
    'Matched Pair': p.matchedPair || '',
    'Similarity': (p.similarity === '' || p.similarity === null || p.similarity === undefined) ? '' : p.similarity,
    'Source Tab': p.sourceTab || '',
    'City-PO': p.cityPO || '',
    'Landlord - Building': p.landlord || '',
    'NAME:': p.name || '',
    'Client': p.client || '',
    'Transaction Date': p.txDate || '',
    'Transaction Type': p.txType || '',
    'Description': p.desc || '',
    'CHECK #': p.checkNo || '',
    'Date': p.checkDate || '',
    'AMOUNT': (p.nyAmount === null || p.nyAmount === undefined) ? '' : p.nyAmount,
    'Credit Amount': (p.btCredit === null || p.btCredit === undefined) ? '' : p.btCredit,
    'Amount Expected': (p.amountExpected === null || p.amountExpected === undefined) ? '' : p.amountExpected,
    'Finance Ops': p.financeOps || ''
  };
}

function writeResultsInPlace_(ss, sheetName, header, rowsObjArray) {
  const sh = getOrCreateSheet_(ss, sheetName);

  sh.getRange(1, 1, 1, header.length).setValues([header]);

  const lastRow = sh.getLastRow();
  if (lastRow > 1) sh.getRange(2, 1, lastRow - 1, header.length).clearContent();

  if (!rowsObjArray || !rowsObjArray.length) return;

  const values = rowsObjArray.map(r => header.map(h => (r[h] === undefined || r[h] === null) ? '' : r[h]));
  sh.getRange(2, 1, values.length, header.length).setValues(values);
}

/********************
 * Token candidate index (FIXED: was missing)
 ********************/
function buildTokenIndex_(items, tokenFn) {
  const idx = {};
  for (let i = 0; i < items.length; i++) {
    const toks = tokenFn(items[i]) || [];
    const seen = {};
    for (let j = 0; j < toks.length; j++) {
      const tok = toks[j];
      if (!tok || tok.length < 3) continue;
      if (seen[tok]) continue;
      seen[tok] = true;
      if (!idx[tok]) idx[tok] = [];
      if (idx[tok].length < 1500) idx[tok].push(i);
    }
  }
  return idx;
}

function collectCandidatesByTokens_(items, index, tokens, maxN, scoreFn) {
  const ids = {};
  const out = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const bucket = index[tok];
    if (!bucket) continue;

    for (let j = 0; j < bucket.length; j++) {
      const id = bucket[j];
      if (ids[id]) continue;
      ids[id] = true;
      out.push({ item: items[id], score: scoreFn(items[id]) });
    }
  }

  out.sort((a, b) => b.score - a.score);
  return out.slice(0, maxN);
}

/********************
 * Name match helper
 ********************/
function substringMatchNormalized_(aRaw, bRaw) {
  const a = normEntity_(aRaw);
  const b = normEntity_(bRaw);
  if (!a || !b) return false;
  if (a.length >= 5 && b.indexOf(a) >= 0) return true;
  if (b.length >= 5 && a.indexOf(b) >= 0) return true;
  return false;
}

function similarityEntity_(entA, tokA, entB, tokB) {
  const a = String(entA || '').trim();
  const b = String(entB || '').trim();
  if (!a || !b) return 0;
  if (a === b) return 1;

  const ta = (tokA && tokA.length) ? tokA : a.split(/\s+/);
  const tb = (tokB && tokB.length) ? tokB : b.split(/\s+/);
  return tokenOverlap_(ta, tb);
}

function tokenOverlap_(a, b) {
  if (!a || !b || !a.length || !b.length) return 0;
  const setA = {};
  for (let i = 0; i < a.length; i++) setA[a[i]] = true;

  let hit = 0;
  let denom = 0;
  const setB = {};
  for (let j = 0; j < b.length; j++) {
    const t = b[j];
    if (setB[t]) continue;
    setB[t] = true;
    denom++;
    if (setA[t]) hit++;
  }
  return denom ? (hit / denom) : 0;
}

/********************
 * Amount helpers
 ********************/
function groupByAmountAbs_(rows, field, decimals) {
  const map = {};
  for (let i = 0; i < rows.length; i++) {
    const amt = rows[i][field];
    if (amt === null || amt === undefined || amt === '') continue;
    const key = roundKeyAbs_(amt, decimals);
    if (!map[key]) map[key] = [];
    map[key].push(rows[i]);
  }
  return map;
}

function roundKeyAbs_(n, decimals) {
  const p = Math.pow(10, decimals);
  const v = Math.round((Math.abs(Number(n)) + Number.EPSILON) * p) / p;
  return v.toFixed(decimals);
}

function normalizeAmount_(value) {
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value === 'number') return value;

  let s = String(value).trim();
  if (!s) return null;

  let mult = 1;
  if (/^\(.*\)$/.test(s)) {
    mult = -1;
    s = s.slice(1, -1);
  }

  s = s.replace(/[$,]/g, '').replace(/\s/g, '');
  const n = parseFloat(s);
  if (isNaN(n)) return null;
  return n * mult;
}

/********************
 * Entity normalization
 ********************/
function normText_(v) {
  return String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normEntity_(name) {
  const s = normText_(name);
  const kill = {
    'llc': true, 'inc': true, 'ltd': true, 'lp': true, 'llp': true,
    'corp': true, 'co': true, 'company': true, 'corporation': true,
    'pllc': true, 'holdings': true, 'group': true,
    'the': true, 'and': true, 'of': true, 'at': true, 'for': true,
    'properties': true, 'property': true, 'mgmt': true, 'management': true
  };

  const parts = s.split(/\s+/);
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p) continue;
    if (kill[p]) continue;
    if (p.length < 2) continue;
    out.push(p);
  }
  return out.join(' ').trim();
}

function tokenizeEntity_(name) {
  const n = normEntity_(name);
  if (!n) return [];
  const parts = n.split(/\s+/);
  const out = [];
  const seen = {};
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p || p.length < 3) continue;
    if (seen[p]) continue;
    seen[p] = true;
    out.push(p);
    if (out.length >= 25) break;
  }
  return out;
}

/********************
 * Header indexing + sheet utils
 ********************/
function getHeaderIndexes_(headersRow, headerMap) {
  const normToCol = {};
  for (let c = 0; c < headersRow.length; c++) {
    const norm = normalizeHeader_(headersRow[c]);
    if (!norm) continue;
    if (normToCol[norm] === undefined) normToCol[norm] = c;
  }

  const idx = {};
  for (const k in headerMap) {
    const expected = headerMap[k];
    const expectedNorm = normalizeHeader_(expected);

    let col = normToCol[expectedNorm];
    if (col === undefined) {
      const alts = headerAlternatives_(expected);
      for (let i = 0; i < alts.length; i++) {
        const altNorm = normalizeHeader_(alts[i]);
        if (normToCol[altNorm] !== undefined) {
          col = normToCol[altNorm];
          break;
        }
      }
    }
    if (col === undefined) throw new Error('Header not found: ' + expected);
    idx[k] = col;
  }
  return idx;
}

function normalizeHeader_(v) {
  return String(v || '')
    .replace(/\u00A0/g, ' ')
    .replace(/：/g, ':')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function headerAlternatives_(expected) {
  const s = String(expected || '');
  const out = {};
  out[s] = true;
  out[s.replace(/：/g, ':')] = true;
  out[s.replace(/:/g, '：')] = true;
  out[s.replace(/\s*:\s*/g, ':')] = true;
  out[s.replace(/\s*:\s*/g, ': ')] = true;
  out[s.replace(/\s*:\s*/g, ' :')] = true;
  out[s + ' '] = true;
  out[' ' + s] = true;
  out[s.replace(/:/g, '')] = true;
  return Object.keys(out);
}

function getOrCreateSheet_(ss, name) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  return sh;
}

function deleteTriggersByHandler_(handlerName) {
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    const t = triggers[i];
    if (t.getHandlerFunction && t.getHandlerFunction() === handlerName) {
      ScriptApp.deleteTrigger(t);
    }
  }
}
