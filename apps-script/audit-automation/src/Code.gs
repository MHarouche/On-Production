function runAudit_V32() {
  const CFG = {
    MATCH_SS_ID: 'YOUR_SHEET_ID',
    BANK_SHEET: 'Bank Trasaction Data',
    NY_SHEET: 'NY Checks Sheet Data',
    OUT_SHEET: 'Audit',
    // ID da planilha externa para buscar DATE DEPOSITED
    EXTERNAL_DATA_SS_ID: 'YOUR_SHEET_ID',
    EXTERNAL_DATA_SHEET: 'ALL', // Nome da aba na planilha externa

    ACCOUNT_FILTER: '0000000000',
    BANK_START: new Date(2025, 8, 25), // 09/25/2025
    BANK_TYPES: ['remote deposit', 'commercial deposit', 'mobile deposit', 'deposit', 'deposit correction'],
  };
  CFG.BANK_START.setHours(0, 0, 0, 0);

  const now = new Date();
  CFG.BANK_END = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  CFG.BANK_END.setHours(23, 59, 59, 999);

  const ss = SpreadsheetApp.openById(CFG.MATCH_SS_ID);
  const bankSh = mustGetSheet_(ss, CFG.BANK_SHEET);
  const nySh = mustGetSheet_(ss, CFG.NY_SHEET);
  const out = getOrCreateSheet_(ss, CFG.OUT_SHEET);

  out.clearContents();
  setPlainTextFormatting_(out);

  // 1) Summary
  const summary = buildAuditSummary_V32_(bankSh, nySh, CFG);
  let nextRow = writeAuditSummary_V32_(out, summary, CFG);

  // 2) BTR -> NY Admin missing (exact match)
  nextRow = buildBankMissingOnNY_V32_(out, bankSh, nySh, CFG, nextRow);

  // 3) NY Admin -> BTR missing (exact match) COM DATE DEPOSITED EXTERNO
  nextRow = buildNYMissingOnBank_V32_(out, bankSh, nySh, CFG, nextRow);

  out.autoResizeColumns(1, Math.min(40, out.getLastColumn()));
}

/* =========================================================
   1) SUMMARY (Títulos Atualizados)
========================================================= */

function buildAuditSummary_V32_(bankSh, nySh, CFG) {
  const bankHeaderRow = detectBankHeaderRow_(bankSh, 25);
  const nyHeaderRow = detectNYHeaderRow_(nySh, 25);

  // BTR total (filtered)
  const bankMeta = readSheetBelowHeader_(bankSh, bankHeaderRow);
  const bankCols = mapHeaders_(bankMeta.headers, {
    txDate: ['Transaction Date'],
    txType: ['Transaction Type'],
    credit: ['Credit Amount'],
    account: ['Account']
  });

  let bankTotalCents = 0;
  let bankIncludedCount = 0;

  for (let i = 0; i < bankMeta.rows.length; i++) {
    const r = bankMeta.rows[i];

    const txDate = parseDate_(r[bankCols.txDate]);
    if (!txDate) continue;
    if (txDate < CFG.BANK_START || txDate > CFG.BANK_END) continue;

    const acctDigits = digitsOnly_(r[bankCols.account]);
    if (!acctDigits || acctDigits !== digitsOnly_(CFG.ACCOUNT_FILTER)) continue;

    const typeNorm = normType_(r[bankCols.txType]);
    if (!CFG.BANK_TYPES.includes(typeNorm)) continue;

    const cents = parseMoneyCentsSigned_FromDisplay_(r[bankCols.credit]);
    if (cents === null) continue;

    bankTotalCents += cents;
    bankIncludedCount++;
  }

  // NY Admin total - from SUM cell
  const nyTotalCents = getNYTotalFromSUM_(nySh);
  const nyCountInfo = countNYRows_(nySh, nyHeaderRow);

  const diffCents = bankTotalCents - nyTotalCents;

  return {
    bankHeaderRow,
    nyHeaderRow,
    bankTotalCents,
    bankIncludedCount,
    nyTotalCents: nyTotalCents,
    nyIncludedCount: nyCountInfo.totalRows,
    nySkippedCount: nyCountInfo.skippedRows,
    nyHeaderDuplicatesSkipped: 0,
    diffCents
  };
}

function writeAuditSummary_V32_(out, summary, CFG) {
  const rows = [
    ['Audit', 'V32 (Exact Match)'],
    ['Last Run', formatDateTime_(new Date())],
    ['BTR Date Start', formatDate_(CFG.BANK_START)],
    ['BTR Date End', formatDate_(CFG.BANK_END)],
    ['Account Filter', digitsOnly_(CFG.ACCOUNT_FILTER)],
    ['Included BTR Rows (after filters)', String(summary.bankIncludedCount)],
    ['NY Admin Rows Included in SUM', String(summary.nyIncludedCount)],
    ['NY Admin rows skipped', String(summary.nySkippedCount)], // Título alterado
    ['BTR after 9/25/2025', centsToText_(summary.bankTotalCents)], // Título alterado
    ['NY Admin Checks Gsheet', centsToText_(summary.nyTotalCents)], // Título alterado
    ['Difference (BTR - NY Admin)', centsToText_(summary.diffCents)], // Título alterado
    ['', ''],
    ['NOTE:', 'Matching uses EXACT values only.']
  ];

  out.getRange(1, 1, rows.length, 2).setValues(rows);
  out.getRange(1, 1, 1, 2).setFontWeight('bold');
  return rows.length + 2;
}

/* =========================================================
   2) BTR MISSING ON NY ADMIN (exact match)
========================================================= */

function buildBankMissingOnNY_V32_(out, bankSh, nySh, CFG, startRow) {
  const bankHeaderRow = detectBankHeaderRow_(bankSh, 25);
  const nyHeaderRow = detectNYHeaderRow_(nySh, 25);

  // NY Admin multiset with counts (EXATO)
  const nyAmounts = getNYAmountsExact_(nySh, nyHeaderRow);

  // Bank data
  const bankMeta = readSheetBelowHeader_(bankSh, bankHeaderRow);
  const bankCols = mapHeaders_(bankMeta.headers, {
    txDate: ['Transaction Date'],
    txType: ['Transaction Type'],
    credit: ['Credit Amount'],
    account: ['Account'],
    desc: ['Description'],
    client: ['Client']
  });

  let r = startRow;
  out.getRange(r, 1).setValue('BTR Missing on NY Admin (BTR filtered; exact match)').setFontWeight('bold');
  r++;

  const header = ['Status', 'BTR Amount', 'BTR Cents', 'Match Found', 'Date', 'Type', 'Description'];
  out.getRange(r, 1, 1, header.length).setValues([header]).setFontWeight('bold');
  r++;

  const missing = [];
  let missingTotal = 0;
  let matchedCount = 0;

  for (let i = 0; i < bankMeta.rows.length; i++) {
    const row = bankMeta.rows[i];

    const txDate = parseDate_(row[bankCols.txDate]);
    if (!txDate) continue;
    if (txDate < CFG.BANK_START || txDate > CFG.BANK_END) continue;

    const acctDigits = digitsOnly_(row[bankCols.account]);
    if (!acctDigits || acctDigits !== digitsOnly_(CFG.ACCOUNT_FILTER)) continue;

    const typeNorm = normType_(row[bankCols.txType]);
    if (!CFG.BANK_TYPES.includes(typeNorm)) continue;

    const bankCents = parseMoneyCentsSigned_FromDisplay_(row[bankCols.credit]);
    if (bankCents === null) continue;

    // Check EXACT match only
    let matched = false;
    if (nyAmounts[bankCents] && nyAmounts[bankCents] > 0) {
      nyAmounts[bankCents]--;
      matched = true;
      matchedCount++;
    }

    if (!matched) {
      missingTotal += bankCents;
      missing.push([
        'Missing on NY Admin',
        String(row[bankCols.credit] || ''),
        String(bankCents),
        'NO',
        formatDate_(txDate),
        String(row[bankCols.txType] || ''),
        String(row[bankCols.desc] || '').substring(0, 50)
      ]);
    }
  }

  if (missing.length) {
    out.getRange(r, 1, missing.length, header.length).setValues(missing);
    r += missing.length;
  } else {
    out.getRange(r, 1).setValue('None.');
    r++;
  }

  r++;
  out.getRange(r, 1).setValue('Matched transactions:');
  out.getRange(r, 2).setValue(String(matchedCount));
  r++;
  
  out.getRange(r, 1).setValue('BTR Missing on NY Admin Total (signed sum):');
  out.getRange(r, 2).setValue(centsToText_(missingTotal));
  r += 2;

  return r;
}

function getNYAmountsExact_(nySh, headerRow) {
  const lastRow = nySh.getLastRow();
  const lastCol = nySh.getLastColumn();
  const headers = nySh.getRange(headerRow, 1, 1, lastCol).getDisplayValues()[0];
  const idx = findHeaderIndexStrict_(headers, 'AMOUNT');
  
  if (idx < 0) return {};

  if (lastRow <= headerRow) return {};

  const numRows = lastRow - headerRow;
  const range = nySh.getRange(headerRow + 1, idx + 1, numRows, 1);
  const values = range.getValues();

  const amounts = {};

  for (let r = 0; r < numRows; r++) {
    const rawValue = values[r][0];
    
    if (typeof rawValue === 'number' && !isNaN(rawValue)) {
      const cents = Math.trunc(rawValue * 100);
      amounts[cents] = (amounts[cents] || 0) + 1;
    }
  }

  return amounts;
}

/* =========================================================
   3) NY ADMIN MISSING ON BTR (exact match + DATE DEPOSITED Externo)
========================================================= */

function buildNYMissingOnBank_V32_(out, bankSh, nySh, CFG, startRow) {
  const bankHeaderRow = detectBankHeaderRow_(bankSh, 25);
  const nyHeaderRow = detectNYHeaderRow_(nySh, 25);

  // Get bank amounts (exact)
  const bankAmounts = getBankAmountsFiltered_(bankSh, bankHeaderRow, CFG);

  // Get NY Admin data (INCLUINDO CHECK # PARA BUSCA DA DATA)
  const nyData = getNYDataForMatching_(nySh, nyHeaderRow);
  
  // *** ADICIONAR: Buscar o mapa de datas depositadas da planilha externa ***
  const depositDateMap = fetchNyAdminDepositDate_(CFG);

  let r = startRow;
  out.getRange(r, 1).setValue('NY Admin Missing on BTR (exact match)').setFontWeight('bold');
  r++;

  const header = ['Status', 'NY Admin Amount', 'NY Admin Cents', 'Match Found', 'DATE DEPOSITED', 'Check #', 'Name'];
  out.getRange(r, 1, 1, header.length).setValues([header]).setFontWeight('bold');
  r++;

  const missing = [];
  let missingTotal = 0;
  let matchedCount = 0;

  // Find check # column index from NY data headers
  const lastCol = nySh.getLastColumn();
  const headers = nySh.getRange(nyHeaderRow, 1, 1, lastCol).getDisplayValues()[0];
  const checkIdx = findHeaderIndexStrict_(headers, 'CHECK #') !== -1 ? 
                   findHeaderIndexStrict_(headers, 'CHECK #') : 
                   findHeaderIndexStrict_(headers, 'CHECK');
  const nameIdx = findHeaderIndexStrict_(headers, 'NAME:') !== -1 ? 
                  findHeaderIndexStrict_(headers, 'NAME:') : 
                  findHeaderIndexStrict_(headers, 'NAME');

  // Process each NY Admin amount
  for (let i = 0; i < nyData.amounts.length; i++) {
    const nyCents = nyData.amounts[i];
    const nyDisplay = nyData.displays[i];
    
    // Get Check # and Name from the row data
    const checkValue = checkIdx !== -1 ? String(nyData.rows[i][checkIdx] || '').trim() : '';
    const nameValue = nameIdx !== -1 ? String(nyData.rows[i][nameIdx] || '').trim() : '';
    
    // *** NOVO: Buscar DATE DEPOSITED usando o Check # ***
    let depositedDateValue = '';
    if (checkValue) {
        depositedDateValue = depositDateMap[checkValue] || 'Not Found in Source';
    } else {
        depositedDateValue = 'No Check #';
    }

    // Try to find EXACT match
    let matched = false;
    if (bankAmounts[nyCents] && bankAmounts[nyCents] > 0) {
      bankAmounts[nyCents]--;
      matched = true;
      matchedCount++;
    }

    if (!matched) {
      missingTotal += nyCents;
      missing.push([
        'Missing on BTR',
        nyDisplay,
        String(nyCents),
        'NO',
        depositedDateValue, // Usa a data buscada externamente
        checkValue,
        nameValue
      ]);
    }
  }

  // Show results
  if (missing.length) {
    out.getRange(r, 1, missing.length, header.length).setValues(missing);
    r += missing.length;
  } else {
    out.getRange(r, 1).setValue('None.');
    r++;
  }

  r++;
  out.getRange(r, 1).setValue('Matched transactions:');
  out.getRange(r, 2).setValue(String(matchedCount));
  r++;
  
  out.getRange(r, 1).setValue('NY Admin Missing on BTR Total (signed sum):');
  out.getRange(r, 2).setValue(centsToText_(missingTotal));
  r += 2;

  return r;
}

function getNYDataForMatching_(nySh, headerRow) {
  const lastRow = nySh.getLastRow();
  const lastCol = nySh.getLastColumn();
  
  if (lastRow <= headerRow) return { amounts: [], displays: [], rows: [] };

  const headers = nySh.getRange(headerRow, 1, 1, lastCol).getDisplayValues()[0];
  const amountColIndex = findHeaderIndexStrict_(headers, 'AMOUNT');
  
  if (amountColIndex < 0) return { amounts: [], displays: [], rows: [] };

  const numRows = lastRow - headerRow;
  const amountRange = nySh.getRange(headerRow + 1, amountColIndex + 1, numRows, 1);
  const values = amountRange.getValues();
  const displays = amountRange.getDisplayValues();
  
  // Get all rows for additional data (INCLUINDO CHECK #)
  const allRowsRange = nySh.getRange(headerRow + 1, 1, numRows, lastCol);
  const allRows = allRowsRange.getDisplayValues();

  const amounts = [];
  const displayValues = [];

  for (let r = 0; r < numRows; r++) {
    const rawValue = values[r][0];
    const displayValue = displays[r][0];
    
    if (typeof rawValue === 'number' && !isNaN(rawValue)) {
      const cents = Math.trunc(rawValue * 100);
      amounts.push(cents);
      displayValues.push(String(displayValue || ''));
    }
  }

  return { amounts, displays: displayValues, rows: allRows };
}

function getBankAmountsFiltered_(bankSh, headerRow, CFG) {
  const bankMeta = readSheetBelowHeader_(bankSh, headerRow);
  const bankCols = mapHeaders_(bankMeta.headers, {
    txDate: ['Transaction Date'],
    txType: ['Transaction Type'],
    credit: ['Credit Amount'],
    account: ['Account']
  });

  const amounts = {};

  for (let i = 0; i < bankMeta.rows.length; i++) {
    const row = bankMeta.rows[i];

    const txDate = parseDate_(row[bankCols.txDate]);
    if (!txDate) continue;
    if (txDate < CFG.BANK_START || txDate > CFG.BANK_END) continue;

    const acctDigits = digitsOnly_(row[bankCols.account]);
    if (!acctDigits || acctDigits !== digitsOnly_(CFG.ACCOUNT_FILTER)) continue;

    const typeNorm = normType_(row[bankCols.txType]);
    if (!CFG.BANK_TYPES.includes(typeNorm)) continue;

    const cents = parseMoneyCentsSigned_FromDisplay_(row[bankCols.credit]);
    if (cents === null) continue;

    amounts[cents] = (amounts[cents] || 0) + 1;
  }

  return amounts;
}

/* =========================================================
   NOVA FUNÇÃO: Buscar DATE DEPOSITED da planilha externa
========================================================= */

function fetchNyAdminDepositDate_(CFG) {
  const depositDateMap = {};
  
  try {
    const externalSS = SpreadsheetApp.openById(CFG.EXTERNAL_DATA_SS_ID);
    const externalSheet = externalSS.getSheetByName(CFG.EXTERNAL_DATA_SHEET);
    
    if (!externalSheet) {
      console.warn(`External sheet "${CFG.EXTERNAL_DATA_SHEET}" not found.`);
      return depositDateMap;
    }
    
    const lastRow = externalSheet.getLastRow();
    const lastCol = externalSheet.getLastColumn();
    
    if (lastRow < 2) return depositDateMap; // Apenas cabeçalho
    
    // Detectar cabeçalhos
    const headers = externalSheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
    const checkColIdx = headers.findIndex(h => 
      String(h).toLowerCase().includes('check') || String(h).toLowerCase().includes('check #')
    );
    const dateColIdx = headers.findIndex(h => 
      String(h).toLowerCase().includes('date deposited')
    );
    
    if (checkColIdx === -1 || dateColIdx === -1) {
      console.warn('Required columns (CHECK # or DATE DEPOSITED) not found in external sheet.');
      return depositDateMap;
    }
    
    // Ler dados
    const data = externalSheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
    
    for (const row of data) {
      const checkNum = String(row[checkColIdx] || '').trim();
      const dateStr = String(row[dateColIdx] || '').trim();
      
      if (checkNum && dateStr) {
        depositDateMap[checkNum] = dateStr; // Mapeia Check # -> Date Deposited
      }
    }
    
    console.log(`Fetched ${Object.keys(depositDateMap).length} deposit dates from external source.`);
  } catch (error) {
    console.error(`Error fetching external deposit dates: ${error.message}`);
  }
  
  return depositDateMap;
}

/* =========================================================
   FUNÇÕES AUXILIARES COMPLETAS
========================================================= */

function mustGetSheet_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error('Sheet not found: ' + name);
  return sh;
}

function getOrCreateSheet_(ss, name) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  return sh;
}

function setPlainTextFormatting_(sh) {
  const maxColumns = Math.max(100, sh.getMaxColumns());
  sh.getRange(1, 1, sh.getMaxRows(), maxColumns).setNumberFormat('@');
  sh.getRange(1, 1, sh.getMaxRows(), maxColumns).setFontFamily('Arial').setFontSize(10);
}

function readSheetBelowHeader_(sh, headerRow) {
  const lastRow = sh.getLastRow();
  const lastCol = Math.max(1, sh.getLastColumn());
  const headers = sh.getRange(headerRow, 1, 1, lastCol).getDisplayValues()[0];
  if (lastRow <= headerRow) return { headers, rows: [] };
  const rows = sh.getRange(headerRow + 1, 1, lastRow - headerRow, lastCol).getDisplayValues();
  return { headers, rows };
}

function detectBankHeaderRow_(sh, maxScanRows) {
  const scan = Math.min(maxScanRows, sh.getLastRow() || 1);
  const lastCol = Math.max(1, sh.getLastColumn());
  const block = sh.getRange(1, 1, scan, lastCol).getDisplayValues();

  for (let r = 0; r < block.length; r++) {
    const norm = block[r].map(normHeader_);
    if (norm.includes('transaction date') &&
        norm.includes('transaction type') &&
        norm.includes('credit amount') &&
        norm.includes('account')) {
      return r + 1;
    }
  }
  return 1;
}

function detectNYHeaderRow_(sh, maxScanRows) {
  const scan = Math.min(maxScanRows, sh.getLastRow() || 1);
  const lastCol = Math.max(1, sh.getLastColumn());
  const block = sh.getRange(1, 1, scan, lastCol).getDisplayValues();

  for (let r = 0; r < block.length; r++) {
    const norm = block[r].map(normHeader_);
    const hasAmount = norm.includes('amount');
    const hasNameOrCheck = norm.includes('name:') || norm.includes('name') || norm.includes('check #') || norm.includes('check');
    if (hasAmount && hasNameOrCheck) return r + 1;
  }
  return 1;
}

function mapHeaders_(headersRow, needed) {
  const normToIdx = Object.create(null);
  for (let i = 0; i < headersRow.length; i++) {
    const n = normHeader_(headersRow[i]);
    if (!n) continue;
    if (normToIdx[n] === undefined) normToIdx[n] = i;
  }

  const out = {};
  for (const k in needed) {
    const candidates = needed[k];
    let found = -1;
    for (let i = 0; i < candidates.length; i++) {
      const n = normHeader_(candidates[i]);
      if (normToIdx[n] !== undefined) { found = normToIdx[n]; break; }
    }
    if (found < 0) throw new Error('Header not found: ' + candidates.join(' OR '));
    out[k] = found;
  }
  return out;
}

function findHeaderIndexStrict_(headers, target) {
  const t = normHeader_(target);
  for (let i = 0; i < headers.length; i++) {
    if (normHeader_(headers[i]) === t) return i;
  }
  return -1;
}

function parseMoneyCentsSigned_FromDisplay_(displayStr) {
  let s = String(displayStr || '').replace(/\u00A0/g, ' ').trim();
  if (!s) return null;
  
  let neg = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    neg = true;
    s = s.substring(1, s.length - 1).trim();
  }
  
  s = s.replace(/[^\d.,\-]/g, '');
  
  if (s.startsWith('-')) {
    neg = true;
    s = s.substring(1);
  }
  
  const dotCount = (s.match(/\./g) || []).length;
  const commaCount = (s.match(/,/g) || []).length;
  
  let intPart = '';
  let fracPart = '';
  
  if (dotCount > 1 || commaCount > 1) return null;
  
  if (dotCount === 1 && commaCount === 0) {
    const parts = s.split('.');
    intPart = parts[0].replace(/,/g, '');
    fracPart = parts[1] || '00';
  } else if (commaCount === 1 && dotCount === 0) {
    const parts = s.split(',');
    intPart = parts[0].replace(/\./g, '');
    fracPart = parts[1] || '00';
  } else if (dotCount === 0 && commaCount === 0) {
    intPart = s;
    fracPart = '00';
  } else {
    return null;
  }
  
  if (!intPart || !/^\d+$/.test(intPart)) return null;
  if (fracPart && !/^\d+$/.test(fracPart)) return null;
  
  if (fracPart.length === 0) fracPart = '00';
  else if (fracPart.length === 1) fracPart = fracPart + '0';
  else if (fracPart.length > 2) fracPart = fracPart.substring(0, 2);
  
  const cents = parseInt(intPart + fracPart, 10);
  if (isNaN(cents)) return null;
  
  return neg ? -cents : cents;
}

function parseDate_(s) {
  const txt = String(s || '').replace(/\u00A0/g, ' ').trim();
  if (!txt) return null;

  let d = new Date(txt);
  if (!isNaN(d.getTime())) return d;

  const m1 = txt.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m1) return new Date(parseInt(m1[3],10), parseInt(m1[1],10)-1, parseInt(m1[2],10));

  const m2 = txt.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m2) return new Date(parseInt(m2[1],10), parseInt(m2[2],10)-1, parseInt(m2[3],10));

  return null;
}

function normType_(v) {
  return String(v || '')
    .replace(/\u00A0/g, ' ')
    .toLowerCase()
    .replace(/[_\-]+/g, ' ')
    .replace(/[^\w\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function digitsOnly_(v) { 
  return String(v || '').replace(/[^0-9]/g, ''); 
}

function normHeader_(v) {
  return String(v || '')
    .replace(/\u00A0/g, ' ')
    .replace(/：/g, ':')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function centsToText_(centsSigned) {
  const n = parseInt(centsSigned, 10) || 0;
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const dollars = Math.floor(abs / 100);
  const cents = abs % 100;
  return sign + dollars.toLocaleString('en-US') + '.' + String(cents).padStart(2, '0');
}

function formatDate_(d) {
  let mm = String(d.getMonth() + 1); 
  if (mm.length < 2) mm = '0' + mm;
  
  let dd = String(d.getDate()); 
  if (dd.length < 2) dd = '0' + dd;
  
  return mm + '/' + dd + '/' + d.getFullYear();
}

function formatDateTime_(d) {
  return formatDate_(d) + ' ' + 
         String(d.getHours()).padStart(2,'0') + ':' + 
         String(d.getMinutes()).padStart(2,'0');
}

function getNYTotalFromSUM_(nySh) {
  // Procurar por células com fórmula SUM
  const lastRow = Math.min(nySh.getLastRow(), 700);
  const lastCol = nySh.getLastColumn();
  
  for (let row = 1; row <= lastRow; row++) {
    for (let col = 1; col <= lastCol; col++) {
      const cell = nySh.getRange(row, col);
      const formula = cell.getFormula();
      
      if (formula && formula.toUpperCase().includes('SUM')) {
        const value = cell.getValue();
        if (typeof value === 'number') {
          return Math.trunc(value * 100);
        }
      }
    }
  }
  
  // Calcular manualmente se não encontrar SUM
  return calculateNYTotalManual_(nySh);
}

function calculateNYTotalManual_(nySh) {
  const nyHeaderRow = detectNYHeaderRow_(nySh, 25);
  const lastRow = nySh.getLastRow();
  const lastCol = nySh.getLastColumn();
  
  if (lastRow <= nyHeaderRow) return 0;

  const headers = nySh.getRange(nyHeaderRow, 1, 1, lastCol).getDisplayValues()[0];
  const amountColIndex = findHeaderIndexStrict_(headers, 'AMOUNT');
  
  if (amountColIndex < 0) return 0;

  const numRows = lastRow - nyHeaderRow;
  const amountRange = nySh.getRange(nyHeaderRow + 1, amountColIndex + 1, numRows, 1);
  const values = amountRange.getValues();
  
  let totalCents = 0;
  
  for (let r = 0; r < numRows; r++) {
    const rawValue = values[r][0];
    
    if (typeof rawValue === 'number' && !isNaN(rawValue)) {
      totalCents += Math.trunc(rawValue * 100);
    }
  }
  
  return totalCents;
}

function countNYRows_(nySh, headerRow) {
  const lastRow = nySh.getLastRow();
  const lastCol = nySh.getLastColumn();
  
  if (lastRow <= headerRow) return { totalRows: 0, skippedRows: 0 };

  const headers = nySh.getRange(headerRow, 1, 1, lastCol).getDisplayValues()[0];
  const amountColIndex = findHeaderIndexStrict_(headers, 'AMOUNT');
  
  if (amountColIndex < 0) return { totalRows: 0, skippedRows: 0 };

  const numRows = lastRow - headerRow;
  const amountRange = nySh.getRange(headerRow + 1, amountColIndex + 1, numRows, 1);
  const values = amountRange.getValues();
  
  let totalRows = 0;
  let skippedRows = 0;
  
  for (let r = 0; r < numRows; r++) {
    const rawValue = values[r][0];
    
    if (rawValue === '' || rawValue === null || isNaN(rawValue)) {
      skippedRows++;
    } else {
      totalRows++;
    }
  }
  
  return { totalRows, skippedRows };
}

function setupTrigger_AuditEvery3Hours_V32() {
  const handler = 'runAudit_V32';
  deleteTriggersByHandler_(handler);
  ScriptApp.newTrigger(handler).timeBased().everyHours(3).create();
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
