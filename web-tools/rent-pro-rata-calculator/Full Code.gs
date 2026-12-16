<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Real Estate Rent Calculator (v2)</title>
  <style>
    :root{
      --bg-1:#eef2ff; --bg-2:#f3e8ff; --panel:#ffffff; --panel-2:#f8faff;
      --text:#0f172a; --muted:#475569; --brand:#4f46e5; --brand-2:#8b5cf6;
      --ring:rgba(79,70,229,.28); --shadow:0 10px 30px rgba(24,39,75,.18);
      --radius:22px;
    }
    *{box-sizing:border-box}
    html,body{height:100%}
    body{
      margin:0; font:16px/1.45 ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Inter, Arial;
      color:var(--text);
      background:
        radial-gradient(900px 420px at 10% -10%, rgba(147,197,253,.35), transparent 60%),
        radial-gradient(800px 520px at 100% -5%, rgba(139,92,246,.28), transparent 62%),
        linear-gradient(180deg, var(--bg-1), var(--bg-2));
      display:grid; place-items:start center; padding:24px; overflow-y:auto;
    }
    .app{
      width:100%; max-width:1100px; border-radius:var(--radius);
      background:linear-gradient(180deg,#f8f7ff,#f3e8ff);
      border:1px solid rgba(79,70,229,.15); box-shadow:var(--shadow);
      padding:18px;
    }

    .header{display:flex; gap:14px; align-items:center; justify-content:space-between; flex-wrap:wrap}
    .title{display:flex; align-items:center; gap:10px; font-weight:800; letter-spacing:.2px; font-size: clamp(20px, 3vw, 28px)}
    .subtitle{color:var(--muted); font-size:14px; margin:6px 0 14px}
    .house{width:28px; height:28px} .house .roof{fill:var(--brand)} .house .body{fill:var(--brand-2)}
    .currency-toggle{display:flex; gap:8px; align-items:center; flex-wrap:wrap}
    .ct-btn{border:1px solid rgba(79,70,229,.25); background:#fff; padding:8px 12px; border-radius:999px; cursor:pointer; font-weight:700; font-size:12px}
    .ct-btn.active{background:linear-gradient(180deg,#6366f1,#4f46e5); color:#fff; border-color:transparent}
    #statusMsg{color:var(--muted); font-size:12px; margin-left:6px}

    .grid{display:grid; grid-template-columns:1.15fr .85fr; gap:16px}
    @media (max-width:900px){.grid{grid-template-columns:1fr}}

    .card{background:linear-gradient(180deg, var(--panel), var(--panel-2)); border:1px solid rgba(79,70,229,.12); border-radius:18px; box-shadow:var(--shadow)}
    .card .hd{padding:14px 16px; border-bottom:1px solid rgba(79,70,229,.10); display:flex; align-items:center; justify-content:space-between; gap:12px}
    .card .bd{padding:16px}

    .row{display:grid; grid-template-columns:1fr 1fr; gap:12px}
    @media (max-width:560px){.row{grid-template-columns:1fr}}

    label{display:block; font-size:12px; color:var(--muted); margin:4px 0 8px}

    input[type="number"], input[type="text"], input[type="date"]{
      width:100%; appearance:none; background:#f6f8ff; color:#0f172a;
      border:1px solid rgba(79,70,229,.2); outline:none; border-radius:12px; padding:12px 14px;
      transition: box-shadow .2s ease, border-color .2s ease;
    }
    input:focus{ border-color:var(--brand-2); box-shadow:0 0 0 6px var(--ring) }

    .chips{display:flex; gap:8px; flex-wrap:wrap; margin-top:6px} /* micro space entre datas e chips */
    .chip{border:1px solid rgba(79,70,229,.2); background:#f6f8ff; color:#111827; padding:8px 10px; border-radius:999px; cursor:pointer; font-size:12px}
    .chip:hover{border-color:var(--brand)}
    .chips .chip.active{border-color:var(--brand); background:#e0e7ff}

    .lease-block{margin-bottom:18px}

    .btns{display:flex; gap:10px; flex-wrap:wrap}
    .btn{border:1px solid rgba(79,70,229,.2); background: linear-gradient(180deg, #c7d2fe, #a5b4fc); color:#111827; padding:11px 14px; border-radius:12px; cursor:pointer; font-weight:600}
    .btn.primary{background: linear-gradient(180deg, #6366f1, #4f46e5); color:white; border-color:transparent}
    .btn.ghost{background:transparent}
    .btn:active{transform: translateY(1px)}

    .result{display:grid; gap:12px; grid-template-columns:1fr; margin-top:10px}
    .pill{display:flex; align-items:center; justify-content:space-between; gap:10px; padding:14px; border:1px dashed rgba(139,92,246,.35); background:rgba(241,245,255,.75); border-radius:14px}
    .pill strong{font-size:18px}
    .result .note{margin-right:4px}

    .note{font-size:12px; color:var(--muted)}
    .footer{margin-top:16px; text-align:center; color:var(--muted); font-size:12px}
    .footer a{color:var(--brand)}
  </style>

  <!-- Google tag -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXXXXX"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', 'G-XXXXXXXXXX');
  </script>
</head>
<body>
  <div class="app">
    <div class="header">
      <div class="title">
        <svg class="house" viewBox="0 0 64 64" aria-hidden="true"><path d="M2 32 L32 6 L62 32 Z" class="roof"/><path d="M12 30 H52 V58 H12 Z" class="body"/></svg>
        Real Estate Rent Calculator
      </div>
      <div class="currency-toggle" id="currencyToggle">
        <button class="ct-btn active" data-curr="USD">USD</button>
        <button class="ct-btn" data-curr="CAD">CAD</button>
        <button class="ct-btn" data-curr="EUR">EUR</button>
        <span id="statusMsg">Ready</span>
      </div>
    </div>
    <div class="subtitle">Fast proportional splits with up to 3 leases</div>

    <div class="grid">
      <section class="card" aria-label="inputs">
        <div class="hd">
          <strong>Inputs</strong>
          <!-- único botão que vale para os 3 leases -->
          <label class="note" style="display:inline-flex;gap:8px;align-items:center">
            <input type="checkbox" id="exclAll"> Exclude end day (all leases)
          </label>
        </div>
        <div class="bd">
          <form id="calcForm" onsubmit="return false;">
            <div class="row">
              <div>
                <label for="monthly">Monthly rent</label>
                <input id="monthly" type="text" inputmode="decimal" placeholder="e.g., 2500.00" />
              </div>
              <div class="note" style="display:flex;align-items:center">Choose month length per lease below.</div>
            </div>

            <!-- Lease 1 -->
            <div class="lease-block">
              <div class="row">
                <div>
                  <label>1st lease start</label>
                  <input type="date" id="start1" />
                </div>
                <div>
                  <label>1st lease end</label>
                  <input type="date" id="end1" />
                </div>
              </div>
              <div class="chips" data-for="dim1">
                <span class="note" style="margin-right:6px">Days in month (1st):</span>
                <button class="chip" type="button" data-dim="28">28</button>
                <button class="chip" type="button" data-dim="29">29</button>
                <button class="chip" type="button" data-dim="30">30</button>
                <button class="chip" type="button" data-dim="31">31</button>
              </div>
            </div>

            <!-- Lease 2 -->
            <div class="lease-block">
              <div class="row">
                <div>
                  <label>2nd lease start</label>
                  <input type="date" id="start2" />
                </div>
                <div>
                  <label>2nd lease end</label>
                  <input type="date" id="end2" />
                </div>
              </div>
              <div class="chips" data-for="dim2">
                <span class="note" style="margin-right:6px">Days in month (2nd):</span>
                <button class="chip" type="button" data-dim="28">28</button>
                <button class="chip" type="button" data-dim="29">29</button>
                <button class="chip" type="button" data-dim="30">30</button>
                <button class="chip" type="button" data-dim="31">31</button>
              </div>
            </div>

            <!-- Lease 3 -->
            <div class="lease-block">
              <div class="row">
                <div>
                  <label>3rd lease start</label>
                  <input type="date" id="start3" />
                </div>
                <div>
                  <label>3rd lease end</label>
                  <input type="date" id="end3" />
                </div>
              </div>
              <div class="chips" data-for="dim3">
                <span class="note" style="margin-right:6px">Days in month (3rd):</span>
                <button class="chip" type="button" data-dim="28">28</button>
                <button class="chip" type="button" data-dim="29">29</button>
                <button class="chip" type="button" data-dim="30">30</button>
                <button class="chip" type="button" data-dim="31">31</button>
              </div>
            </div>

            <div class="btns" style="margin-top:10px">
              <button class="btn primary" id="calcBtn" type="button">Calculate</button>
              <button class="btn ghost" id="clearBtn" type="button">Clear</button>
            </div>
          </form>
        </div>
      </section>

      <section class="card" aria-label="results">
        <div class="hd"><strong>Results</strong>
          <div class="btns">
            <button class="btn" id="downloadCsvBtn" type="button">Download CSV</button>
            <button class="btn" id="downloadXlsxBtn" type="button">Download XLSX</button>
          </div>
        </div>
        <div class="bd">
          <div class="result">
            <div class="pill"><span class="note">Per day (reference = 1st selected month length)</span> <strong id="perDay">—</strong></div>
            <div class="pill"><span class="note">1st lease <span id="d1" class="note"></span></span> <strong id="range1">—</strong></div>
            <div class="pill"><span class="note">2nd lease <span id="d2" class="note"></span></span> <strong id="range2">—</strong></div>
            <div class="pill"><span class="note">3rd lease <span id="d3" class="note"></span></span> <strong id="range3">—</strong></div>
            <div class="pill"><span class="note">Total</span> <strong id="total">—</strong></div>
          </div>
        </div>
      </section>
    </div>

    <div class="footer">
      Made by <strong>Mari Harouche</strong> with love &lt;3<br>
      <span class="note">Calculator v2 — Last updated September 9, 2025.</span>
    </div>
  </div>

  <!-- External libs for export -->
  <script src="https://cdn.jsdelivr.net/npm/file-saver@2.0.5/dist/FileSaver.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js"></script>

  <script>
  document.addEventListener('DOMContentLoaded', () => {
    // Elements
    const monthly = document.getElementById('monthly');
    const start1 = document.getElementById('start1'); const end1 = document.getElementById('end1');
    const start2 = document.getElementById('start2'); const end2 = document.getElementById('end2');
    const start3 = document.getElementById('start3'); const end3 = document.getElementById('end3');

    const exclAll = document.getElementById('exclAll');

    let dim1 = null, dim2 = null, dim3 = null; // month length per lease

    const perDayEl = document.getElementById('perDay');
    const r1El = document.getElementById('range1'); const r2El = document.getElementById('range2'); const r3El = document.getElementById('range3');
    const totalEl = document.getElementById('total');
    const d1Label = document.getElementById('d1'); const d2Label = document.getElementById('d2'); const d3Label = document.getElementById('d3');

    const statusMsg = document.getElementById('statusMsg');
    const calcBtn = document.getElementById('calcBtn'); const clearBtn = document.getElementById('clearBtn');
    const downloadCsvBtn = document.getElementById('downloadCsvBtn'); const downloadXlsxBtn = document.getElementById('downloadXlsxBtn');
    const toggle = document.getElementById('currencyToggle');

    let currency = 'USD';

    // Helpers
    function setStatus(msg){ if(statusMsg) statusMsg.textContent = msg; }

    function parseMoney(input){
      if(input === null || input === undefined) return NaN;
      const s = String(input).trim().replace(/\s/g,'').replace(/\.(?=\d{3}(\D|$))/g,'').replace(/,/g,'.');
      return Number(s);
    }
    function fmt(value){
      if(!isFinite(value)) return '—';
      try{ return new Intl.NumberFormat('en-US', { style:'currency', currency }).format(value); }
      catch(e){ return value.toFixed(2); }
    }
    function daysBetween(start, end, excludeEnd=false){
      if(!start || !end) return 0;
      const [sy, sm, sd] = start.split('-').map(Number);
      const [ey, em, ed] = end.split('-').map(Number);
      const a = Date.UTC(sy, (sm||1)-1, sd||1);
      const b = Date.UTC(ey, (em||1)-1, ed||1);
      let diff = Math.floor((b - a) / (1000*60*60*24)) + 1; // inclusive
      if (excludeEnd && diff > 0) diff -= 1;                // exclusive
      return diff > 0 ? diff : 0;
    }
    function highlightChips(container, value){
      container.querySelectorAll('.chip').forEach(btn=>{
        btn.classList.toggle('active', btn.dataset.dim === String(value));
      });
    }

    // Core compute
    function compute(){
      const m = parseMoney(monthly.value);
      const excl = !!exclAll.checked;

      const dLease1 = daysBetween(start1.value, end1.value, excl);
      const dLease2 = daysBetween(start2.value, end2.value, excl);
      const dLease3 = daysBetween(start3.value, end3.value, excl);

      d1Label.textContent = dLease1 ? `• ${dLease1} days (${dim1 ?? '—'} days/month${excl?', end excl.':''})` : '';
      d2Label.textContent = dLease2 ? `• ${dLease2} days (${dim2 ?? '—'} days/month${excl?', end excl.':''})` : '';
      d3Label.textContent = dLease3 ? `• ${dLease3} days (${dim3 ?? '—'} days/month${excl?', end excl.':''})` : '';

      // Per-day (reference = first selected month length)
      const chosen = [dim1, dim2, dim3].find(x=>Number(x)>0);
      if(!isFinite(m) || !chosen){ perDayEl.textContent = '—'; }
      else { perDayEl.textContent = fmt(m / chosen); }

      // per lease (uses its own selected month length)
      const v1 = (isFinite(m) && Number(dim1)>0) ? (m/dim1) * dLease1 : 0;
      const v2 = (isFinite(m) && Number(dim2)>0) ? (m/dim2) * dLease2 : 0;
      const v3 = (isFinite(m) && Number(dim3)>0) ? (m/dim3) * dLease3 : 0;

      r1El.textContent = (dLease1 && Number(dim1)>0) ? fmt(v1) : '—';
      r2El.textContent = (dLease2 && Number(dim2)>0) ? fmt(v2) : '—';
      r3El.textContent = (dLease3 && Number(dim3)>0) ? fmt(v3) : '—';

      const total = ((dLease1 && Number(dim1)>0)?v1:0) + ((dLease2 && Number(dim2)>0)?v2:0) + ((dLease3 && Number(dim3)>0)?v3:0);
      totalEl.textContent = total>0 ? fmt(total) : '—';

      setStatus('Calculated ✓');
      return {
        currency, monthly:m, excludeEndAll: excl,
        dLease1, dLease2, dLease3,
        dim1:Number(dim1)||0, dim2:Number(dim2)||0, dim3:Number(dim3)||0,
        v1, v2, v3, total
      };
    }

    // Clear
    function clearAll(){
      monthly.value='';
      start1.value=end1.value=start2.value=end2.value=start3.value=end3.value='';
      exclAll.checked=false;
      dim1=dim2=dim3=null;
      document.querySelectorAll('.chips').forEach(box=>box.querySelectorAll('.chip').forEach(b=>b.classList.remove('active')));
      perDayEl.textContent=r1El.textContent=r2El.textContent=r3El.textContent=totalEl.textContent='—';
      d1Label.textContent=d2Label.textContent=d3Label.textContent='';
      setStatus('Cleared');
    }

    // CSV / XLSX
    function toCSVRow(arr){ return arr.map(v=>{ const s=String(v??''); return /[",\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s; }).join(','); }
    function stamp(){ const d=new Date(), y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,'0'), day=String(d.getDate()).padStart(2,'0'); return `${y}-${m}-${day}`; }

    function downloadCSV(){
      const data = compute();
      if(!data){ alert('Fill monthly and select 28/29/30/31 for each lease.'); return; }
      const rows = [];
      rows.push(toCSVRow(['Currency', data.currency]));
      rows.push(toCSVRow(['Monthly', data.monthly.toFixed(2)]));
      rows.push(toCSVRow(['ExcludeEndAll', data.excludeEndAll ? 'Yes' : 'No']));
      rows.push('');
      rows.push(toCSVRow(['LeaseNo','DaysInMonth(lease)','LeaseDays','Amount']));
      if(data.dLease1>0 && data.dim1>0) rows.push(toCSVRow(['1st', data.dim1, data.dLease1, data.v1.toFixed(2)]));
      if(data.dLease2>0 && data.dim2>0) rows.push(toCSVRow(['2nd', data.dim2, data.dLease2, data.v2.toFixed(2)]));
      if(data.dLease3>0 && data.dim3>0) rows.push(toCSVRow(['3rd', data.dim3, data.dLease3, data.v3.toFixed(2)]));
      rows.push(toCSVRow(['Total','', '', data.total.toFixed(2)]));
      const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      saveAs(blob, `rent-calculation_${stamp()}.csv`);
    }

    async function downloadXLSX(){
      const data = compute();
      if(!data){ alert('Fill monthly and select 28/29/30/31 for each lease.'); return; }
      if(!window.ExcelJS || !window.saveAs){ alert('Exporter not loaded.'); return; }
      const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Rent Split');
      ws.columns = [{ header:'Field', key:'field', width:28 }, { header:'Value', key:'value', width:24 }];
      ws.getRow(1).font = { bold:true };

      ws.addRow({ field:'Currency', value:data.currency });
      ws.addRow({ field:'Monthly', value:data.monthly });
      ws.addRow({ field:'ExcludeEndAll', value:data.excludeEndAll ? 'Yes' : 'No' });
      ws.addRow({ field:'Note', value:'Per lease: month length can be 28/29/30/31. If ExcludeEndAll is Yes, last day is not billed.' });

      ws.addRow({});
      ws.addRow({ field:'LeaseNo', value:'DaysInMonth / LeaseDays / Amount' });
      ws.getRow(ws.rowCount).font = { bold:true };

      if(data.dLease1>0 && data.dim1>0) ws.addRow({ field:'1st', value: `${data.dim1} / ${data.dLease1} / ${data.v1.toFixed(2)}` });
      if(data.dLease2>0 && data.dim2>0) ws.addRow({ field:'2nd', value: `${data.dim2} / ${data.dLease2} / ${data.v2.toFixed(2)}` });
      if(data.dLease3>0 && data.dim3>0) ws.addRow({ field:'3rd', value: `${data.dim3} / ${data.dLease3} / ${data.v3.toFixed(2)}` });

      ws.addRow({});
      ws.addRow({ field:'Total', value:data.total });
      ws.getRow(ws.rowCount).font = { bold:true };
      ws.getColumn('value').numFmt = '#,##0.00';

      const buf = await wb.xlsx.writeBuffer();
      saveAs(new Blob([buf], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), `rent-calculation_${stamp()}.xlsx`);
    }

    // Events
    document.addEventListener('click', (e)=>{
      // chips
      const chip = e.target.closest('.chips .chip[data-dim]');
      if(chip){
        const box = chip.closest('.chips'); const val = Number(chip.dataset.dim);
        const target = box?.dataset?.for; if(!target || !val) return;
        if(target==='dim1') dim1 = val; if(target==='dim2') dim2 = val; if(target==='dim3') dim3 = val;
        highlightChips(box, val); compute(); return;
      }
      // currency toggle
      const btn = e.target.closest('.ct-btn[data-curr]');
      if(btn){
        currency = btn.dataset.curr;
        [...toggle.querySelectorAll('.ct-btn')].forEach(b=>b.classList.remove('active'));
        btn.classList.add('active'); compute(); return;
      }
    });

    [monthly, start1, end1, start2, end2, start3, end3].forEach(el=>{
      el.addEventListener('input', compute); el.addEventListener('change', compute);
    });
    document.getElementById('exclAll').addEventListener('change', compute);

    calcBtn.addEventListener('click', compute);
    clearBtn.addEventListener('click', clearAll);
    downloadCsvBtn.addEventListener('click', downloadCSV);
    downloadXlsxBtn.addEventListener('click', downloadXLSX);

    setStatus('Ready');
  });
  </script>
</body>
</html>
