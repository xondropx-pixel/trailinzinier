export const HTML_PAGE = `<!DOCTYPE html>
<html lang="sk">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TRAILINŽINIER</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"></script>
<script type="importmap">
{
  "imports": {
    "three": "https://unpkg.com/three@0.160.0/build/three.module.js",
    "three/addons/": "https://unpkg.com/three@0.160.0/examples/jsm/"
  }
}
</script>
<style>
  :root{
    --bg:#0d1410; --panel:#151d18; --panel2:#1c261f; --line:#2a362d;
    --accent:#7fd858; --accent2:#e8c34a; --danger:#e2604f; --text:#eaf0ea; --muted:#8fa08f;
  }
  *{box-sizing:border-box}
  body{margin:0;font-family:-apple-system,'Segoe UI',Roboto,sans-serif;background:var(--bg);color:var(--text)}
  #layout{display:grid;grid-template-columns:1fr 440px;height:100vh}
  #map{height:55vh}
  #panel{background:var(--panel);border-left:1px solid var(--line);overflow-y:auto;padding:16px 18px;height:100vh}
  #chartWrap{height:45vh;background:var(--panel);border-top:1px solid var(--line);padding:10px 14px}
  h1{font-size:18px;margin:0 0 4px;color:var(--accent)}
  .sub{color:var(--muted);font-size:12px;margin-bottom:16px}
  section{background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:14px}
  section h2{font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin:0 0 10px}
  label{font-size:12px;color:var(--muted);display:block;margin-top:8px}
  input,button,select{font-family:inherit;font-size:13px}
  input[type=number],input[type=text]{width:100%;padding:6px 8px;background:var(--bg);border:1px solid var(--line);color:var(--text);border-radius:6px;margin-top:2px}
  input[readonly]{opacity:.7}
  button{cursor:pointer;border:none;border-radius:6px;padding:8px 12px;font-weight:600}
  .btn-primary{background:var(--accent);color:#0d1410}
  .btn-secondary{background:var(--line);color:var(--text);margin-left:6px}
  .btn-danger{background:var(--danger);color:#1a0d0a}
  .row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;align-items:center}
  .stat{display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed var(--line);font-size:13px}
  .stat b{color:var(--accent2)}
  .flag{background:#2a1e12;border:1px solid #4a3418;border-radius:6px;padding:6px 8px;margin-top:6px;font-size:12px;color:#f0c98a}
  .flag.ok{background:#132a17;border-color:#204a26;color:#9fe0a8}
  .hint{color:var(--muted);font-size:11px;display:block;margin-top:6px}
  .jumpCard{background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin-top:8px;font-size:12px}
  .jumpCard .top{display:flex;justify-content:space-between;font-weight:600;color:var(--accent2)}
  .jumpCard .remove{color:var(--danger);cursor:pointer;font-size:11px}
  ul#projList{list-style:none;padding:0;margin:0}
  ul#projList li{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px}
  ul#projList li span.name{cursor:pointer;color:var(--accent)}
  #pickHint{font-size:12px;color:var(--accent2);margin-top:8px;display:none}
</style>
</head>
<body>
<div id="layout">
  <div style="display:flex;flex-direction:column">
    <div id="map"></div>
    <div id="chartWrap"><canvas id="profileChart"></canvas></div>
  </div>
  <div id="panel">
    <h1>🚵 TRAILINŽINIER</h1>
    <div class="sub">Nakresli trasu na mape → analyzuj → klikni priamo do grafu profilu, kde chceš skok. Sklon dopadu sa berie z reálneho terénu na tom mieste.</div>

    <section>
      <h2>1 · Trasa</h2>
      <div class="row">
        <button class="btn-primary" id="btnDraw">Kresli trasu</button>
        <button class="btn-secondary" id="btnUndo">Vrátiť bod</button>
        <button class="btn-danger" id="btnClear">Vymazať</button>
      </div>
      <label>Šírka trailu (m)</label>
      <input type="number" id="widthM" value="1.2" step="0.1">
      <label>Cieľový max. sklon niveletu (%)</label>
      <input type="number" id="maxGrade" value="8" step="0.5">
      <label>Zdroj výškových dát</label>
      <select id="elevSource" style="width:100%;padding:6px 8px;background:var(--bg);border:1px solid var(--line);color:var(--text);border-radius:6px;margin-top:2px">
        <option value="openmeteo">Open-Meteo (globálne, ~90 m, rýchle)</option>
        <option value="dmr5">DMR 5.0 LIDAR SR (ÚGKK, ~0,15 m, len Slovensko)</option>
      </select>
      <div id="elevSourceNote" class="flag" style="display:none;margin-top:6px"></div>
      <div class="row">
        <button class="btn-primary" id="btnAnalyze">Analyzuj trasu</button>
      </div>
    </section>

    <section id="resultsSection" style="display:none">
      <h2>Terén / Hydro / Earthwork</h2>
      <div class="stat"><span>Dĺžka trasy</span><b id="rLen">–</b></div>
      <div class="stat"><span>Prevýšenie (výstup)</span><b id="rGain">–</b></div>
      <div class="stat"><span>Cut (odkopať)</span><b id="rCut">–</b></div>
      <div class="stat"><span>Fill (dosypať)</span><b id="rFill">–</b></div>
      <div id="drainFlags"></div>
    </section>

    <section id="jumpSection" style="display:none">
      <h2>2 · Skoky priamo v trati</h2>
      <div id="pickHint">📍 Klikni do grafu profilu (dole vľavo) na miesto, kde má byť odraz skoku.</div>
      <button class="btn-primary" id="btnPickJump" style="width:100%">Klikni sem, potom klikni do grafu</button>

      <div id="jumpForm" style="display:none">
        <div class="stat"><span>Pozícia na trati</span><b id="jPos">–</b></div>
        <div class="stat"><span>Terénny sklon dopadu (auto)</span><b id="jTerrainSlope">–</b></div>
        <label>Rýchlosť na odraze (km/h)</label>
        <input type="number" id="jSpeed" value="30">
        <label>Uhol odrazu (° od vodorovnej)</label>
        <input type="number" id="jAngle" value="20">
        <label><input type="checkbox" id="jManual" style="width:auto;margin-right:6px">Zadať sklon dopadu manuálne</label>
        <input type="number" id="jLandingManual" value="15" style="display:none">
        <div class="row">
          <button class="btn-primary" id="btnAddJump">Pridať skok do trate</button>
          <button class="btn-secondary" id="btnCancelJump">Zrušiť</button>
        </div>
      </div>

      <div id="jumpList"></div>
      <small class="hint">EFH (Equivalent Fall Height) = ekvivalentná výška voľného pádu zodpovedajúca dopadovej rýchlosti — štandardná IMBA/ASTM metrika závažnosti dopadu. "Pokračovanie trate" porovnáva navrhnutý sklon dopadu so skutočným terénom tesne za miestom dopadu.</small>
    </section>

    <section id="threeDSection" style="display:none">
      <h2>3 · 3D model + POV náhľad</h2>
      <div class="row">
        <button class="btn-primary" id="btn3DBuild">Vygeneruj 3D model</button>
      </div>
      <div class="row">
        <button class="btn-secondary" id="btn3DOrbit">Voľná kamera</button>
        <button class="btn-secondary" id="btn3DPov">▶ Spusti POV jazdu</button>
        <button class="btn-secondary" id="btn3DStop">Stop</button>
      </div>
      <label>Dĺžka jazdy (sekundy)</label>
      <input type="number" id="povDuration" value="20" min="3" max="120">
      <small class="hint">Voľná kamera: myšou otáčaj a skroluj (zoom). POV jazda: kamera letí trasou vo výške jazdca, skoky sú vykreslené ako reálna 3D trajektória letu.</small>
    </section>

    <section id="exportSection" style="display:none">
      <h2>4 · Export</h2>
      <div class="row">
        <button class="btn-primary" id="btnExportGpx">⬇ GPX (trasa + skoky)</button>
      </div>
      <div class="row">
        <button class="btn-primary" id="btnExportDxf">⬇ DXF (os trate + profil + skoky)</button>
      </div>
      <small class="hint">DXF obsahuje 3 vrstvy: PLAN_OS_TRATE (3D os trate v reálnych súradniciach), PROFIL_REZ (pozdĺžny rez posunutý vedľa plánu), SKOKY (body odrazu/dopadu s EFH popiskom).</small>
    </section>

    <section>
      <h2>5 · Projekty</h2>
      <label>Názov projektu</label>
      <input type="text" id="projName" placeholder="napr. Pivečko - dolná časť">
      <div class="row">
        <button class="btn-primary" id="btnSave">Uložiť</button>
      </div>
      <ul id="projList"></ul>
    </section>

    <section>
      <h2>6 · Debug: DMR5 test bodu</h2>
      <small class="hint">Otestuj priamo odpoveď z DMR5 identify endpointu pre konkrétny bod — užitočné, ak DMR5 zdroj vyššie hlási veľa fallbackov na Open-Meteo.</small>
      <label>Lat</label>
      <input type="number" id="dbgLat" step="0.000001" value="48.72">
      <label>Lon</label>
      <input type="number" id="dbgLon" step="0.000001" value="19.13">
      <div class="row">
        <button class="btn-secondary" id="btnDbgFromTrail">↙ Prvý bod trasy</button>
        <button class="btn-primary" id="btnDebugDmr5">Otestuj bod</button>
      </div>
      <pre id="dbgOutput" style="white-space:pre-wrap;word-break:break-all;font-size:11px;background:var(--bg);border:1px solid var(--line);padding:8px;border-radius:6px;margin-top:8px;max-height:320px;overflow:auto;color:var(--text)"></pre>
    </section>
  </div>
</div>

<div id="threeDWrap" style="display:none;position:fixed;inset:0;background:#0d1410;z-index:999">
  <div id="threeDContainer" style="width:100%;height:100%"></div>
  <button id="btn3DClose" style="position:absolute;top:14px;right:14px;background:#e2604f;color:#1a0d0a;border:none;border-radius:6px;padding:8px 14px;font-weight:600;cursor:pointer;z-index:1000">✕ Zavrieť 3D</button>
  <div id="povInfo" style="position:absolute;bottom:14px;left:14px;color:#eaf0ea;font-family:sans-serif;font-size:13px;background:rgba(21,29,24,.8);padding:8px 12px;border-radius:8px;z-index:1000"></div>
</div>

<script>
const map = L.map('map').setView([48.72, 19.13], 13);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '© OpenStreetMap', maxZoom: 19
}).addTo(map);

let drawing = false, points = [], markers = [], polyline = null;
let lastAnalysis = null;       // posledný výsledok /api/analyze
let jumps = [];                 // { positionM, speedKmh, angleDeg, landingDeg, manual, result }
let jumpMapMarkers = [];
let currentProjectId = null;
let pickingJumpPos = false;
let pendingPosM = null;

function redrawLine(){
  if(polyline) map.removeLayer(polyline);
  if(points.length > 1){
    polyline = L.polyline(points, {color:'#7fd858', weight:4}).addTo(map);
  }
}

map.on('click', (e) => {
  if(!drawing) return;
  const p = [e.latlng.lat, e.latlng.lng];
  points.push(p);
  const m = L.circleMarker(p, {radius:5, color:'#7fd858', fillColor:'#7fd858', fillOpacity:1}).addTo(map);
  markers.push(m);
  redrawLine();
});

document.getElementById('btnDraw').onclick = () => { drawing = !drawing; document.getElementById('btnDraw').textContent = drawing ? 'Kreslím... (klikni na koniec)' : 'Kresli trasu'; };
document.getElementById('btnUndo').onclick = () => {
  points.pop();
  const m = markers.pop();
  if(m) map.removeLayer(m);
  redrawLine();
};
document.getElementById('btnClear').onclick = () => {
  points = [];
  markers.forEach(m => map.removeLayer(m));
  markers = [];
  if(polyline) map.removeLayer(polyline);
  jumps = [];
  currentProjectId = null;
  document.getElementById('resultsSection').style.display = 'none';
  document.getElementById('jumpSection').style.display = 'none';
};

// --- Interpolácia po profile (distM -> elevM / gradePct) ---
function elevAt(distM){
  const p = lastAnalysis.profile;
  if(distM <= p[0].distM) return p[0].elevM;
  for(let i=1;i<p.length;i++){
    if(distM <= p[i].distM){
      const a = p[i-1], b = p[i];
      const f = (distM - a.distM) / (b.distM - a.distM || 1);
      return a.elevM + f * (b.elevM - a.elevM);
    }
  }
  return p[p.length-1].elevM;
}

function terrainGradeAt(distM, windowM = 15){
  const z0 = elevAt(distM);
  const z1 = elevAt(distM + windowM);
  return ((z1 - z0) / windowM) * 100; // %
}

let chart = null;

function renderChart(){
  const data = lastAnalysis;
  const terrain = data.profile.map(p => ({x:p.distM, y:p.elevM}));
  const optimized = data.profile.map(p => ({x:p.distM, y:p.optimizedElevM}));

  const datasets = [
    { label: 'Terén (DEM)', data: terrain, borderColor: '#8fa08f', pointRadius: 0, borderWidth: 2, parsing:false },
    { label: 'Navrhovaná niveleta', data: optimized, borderColor: '#7fd858', pointRadius: 0, borderWidth: 2, parsing:false }
  ];

  jumps.forEach((j, idx) => {
    datasets.push({
      label: 'Skok #' + (idx+1),
      data: j.arc,
      borderColor: '#e8c34a',
      backgroundColor: '#e8c34a',
      pointRadius: 0,
      borderWidth: 2,
      showLine: true,
      parsing:false
    });
    datasets.push({
      label: 'Dopad #' + (idx+1),
      data: [{x: j.result.landAtM, y: j.result.landElevM}],
      borderColor: '#e2604f',
      backgroundColor: '#e2604f',
      pointRadius: 5,
      showLine: false,
      parsing:false
    });
  });

  if(chart) chart.destroy();
  chart = new Chart(document.getElementById('profileChart'), {
    type: 'line',
    data: { datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      onClick: (evt, elements, c) => {
        if(!pickingJumpPos) return;
        const rect = c.canvas.getBoundingClientRect();
        const x = evt.native.clientX - rect.left;
        const xScale = c.scales.x;
        const distM = Math.round(xScale.getValueForPixel(x));
        selectJumpPosition(Math.max(0, Math.min(distM, data.totalLengthM)));
      },
      plugins:{legend:{labels:{color:'#eaf0ea', font:{size:10}}}},
      scales: {
        x: { type:'linear', title:{display:true,text:'Vzdialenosť (m)',color:'#8fa08f'}, ticks:{color:'#8fa08f', font:{size:9}} },
        y: { title:{display:true,text:'Nadm. výška (m)',color:'#8fa08f'}, ticks:{color:'#8fa08f', font:{size:9}} }
      }
    }
  });
}

document.getElementById('btnAnalyze').onclick = async () => {
  if(points.length < 2){ alert('Nakresli aspoň 2 body trasy.'); return; }
  const widthM = parseFloat(document.getElementById('widthM').value);
  const maxGradePct = parseFloat(document.getElementById('maxGrade').value);
  const elevationSource = document.getElementById('elevSource').value;
  const btn = document.getElementById('btnAnalyze');
  const origText = btn.textContent;
  btn.textContent = elevationSource === 'dmr5' ? 'Sťahujem DMR5 dáta…' : 'Analyzujem…';
  btn.disabled = true;
  let data;
  try {
    const res = await fetch('/api/analyze', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ points, widthM, maxGradePct, elevationSource })
    });
    data = await res.json();
  } finally {
    btn.textContent = origText;
    btn.disabled = false;
  }
  if(data.error){ alert(data.error); return; }
  lastAnalysis = data;
  jumps = [];

  const noteEl = document.getElementById('elevSourceNote');
  if(data.elevationSource === 'dmr5'){
    noteEl.style.display = 'block';
    noteEl.className = 'flag ' + (data.elevationFallbackCount === 0 ? 'ok' : '');
    noteEl.textContent = data.elevationFallbackCount === 0
      ? 'Všetky body načítané z DMR 5.0 LIDAR (ÚGKK SR, ~0,15 m presnosť).'
      : \`DMR 5.0: \${data.elevationFallbackCount} bod(ov) mimo pokrytia/zlyhalo, doplnené z Open-Meteo.\`;
  } else {
    noteEl.style.display = 'none';
  }

  document.getElementById('resultsSection').style.display = 'block';
  document.getElementById('jumpSection').style.display = 'block';
  document.getElementById('threeDSection').style.display = 'block';
  document.getElementById('exportSection').style.display = 'block';
  document.getElementById('rLen').textContent = data.totalLengthM + ' m';
  document.getElementById('rGain').textContent = data.elevGainM + ' m';
  document.getElementById('rCut').textContent = data.earthwork.cutVolumeM3 + ' m³';
  document.getElementById('rFill').textContent = data.earthwork.fillVolumeM3 + ' m³';

  const flagsDiv = document.getElementById('drainFlags');
  flagsDiv.innerHTML = '';
  const noteDiv = document.createElement('div');
  noteDiv.className = 'flag ' + (data.avgGradePct <= 10 ? 'ok' : '');
  noteDiv.textContent = data.sustainabilityNote;
  flagsDiv.appendChild(noteDiv);
  if(data.drainageFlags.length === 0){
    const d = document.createElement('div');
    d.className = 'flag ok';
    d.textContent = 'Žiadne kritické úseky — sklon je v rámci odporúčaní bez nutnosti dodatočnej drenáže.';
    flagsDiv.appendChild(d);
  } else {
    data.drainageFlags.forEach(f => {
      const d = document.createElement('div');
      d.className = 'flag' + (f.severity === 'severe' ? '' : '');
      d.style.borderColor = f.severity === 'severe' ? '#e2604f' : '#4a3418';
      d.textContent = f.fromM + '–' + f.toM + ' m: ' + f.reason;
      flagsDiv.appendChild(d);
    });
  }

  const halfDiv = document.createElement('div');
  halfDiv.style.marginTop = '10px';
  halfDiv.innerHTML = '<div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px">Half Rule (sklon trate vs. sklon svahu)</div>';
  flagsDiv.appendChild(halfDiv);
  if(!data.halfRuleFlags || data.halfRuleFlags.length === 0){
    const d = document.createElement('div');
    d.className = 'flag ok';
    d.textContent = 'Žiadne porušenie Half Rule zistené (alebo je trasa väčšinou po rovine/hrebeni, kde pravidlo nemá zmysel vyhodnocovať).';
    flagsDiv.appendChild(d);
  } else {
    data.halfRuleFlags.forEach(f => {
      const d = document.createElement('div');
      d.className = 'flag';
      d.style.borderColor = '#e2604f';
      d.textContent = f.fromM + '–' + f.toM + ' m: ' + f.reason;
      flagsDiv.appendChild(d);
    });
  }

  renderChart();
  renderJumpList();
  syncGlobals();
};

function syncGlobals(){
  window.lastAnalysis = lastAnalysis;
  window.jumpsData = jumps;
}

// --- Umiestňovanie skokov priamo do profilu ---
document.getElementById('btnPickJump').onclick = () => {
  pickingJumpPos = !pickingJumpPos;
  document.getElementById('pickHint').style.display = pickingJumpPos ? 'block' : 'none';
  document.getElementById('btnPickJump').textContent = pickingJumpPos ? 'Čakám na klik do grafu…' : 'Klikni sem, potom klikni do grafu';
};

function selectJumpPosition(distM){
  pendingPosM = distM;
  pickingJumpPos = false;
  document.getElementById('pickHint').style.display = 'none';
  document.getElementById('btnPickJump').textContent = 'Klikni sem, potom klikni do grafu';
  document.getElementById('jumpForm').style.display = 'block';
  document.getElementById('jPos').textContent = distM + ' m';
  const autoSlope = -terrainGradeAt(distM); // kladné číslo = klesajúci terén
  document.getElementById('jTerrainSlope').textContent = autoSlope.toFixed(1) + ' %  (' + (Math.atan(autoSlope/100)*180/Math.PI).toFixed(1) + '°)';
  document.getElementById('jLandingManual').value = Math.max(0, Math.round((Math.atan(autoSlope/100)*180/Math.PI)));
}

document.getElementById('jManual').onchange = (e) => {
  document.getElementById('jLandingManual').style.display = e.target.checked ? 'block' : 'none';
};

document.getElementById('btnCancelJump').onclick = () => {
  document.getElementById('jumpForm').style.display = 'none';
  pendingPosM = null;
};

function computeJumpPhysics(speedKmh, angleDeg, landingDeg){
  const g = 9.81;
  const v = speedKmh / 3.6;
  const angle = angleDeg * Math.PI/180;
  const beta = landingDeg * Math.PI/180;
  const vx = v * Math.cos(angle);
  const vy = v * Math.sin(angle);
  const t = (2 * (vy + vx * Math.tan(beta))) / g;
  if(t <= 0 || !isFinite(t)) return null;
  const landingDist = vx * t;
  const vyLand = vy - g * t; // záporné = smerom dole
  const landingSpeed = Math.sqrt(vx*vx + vyLand*vyLand);
  const maxHeight = (vy*vy) / (2*g);
  // EFH = kinetická energia zložky rýchlosti KOLMEJ na dopadovú plochu / (m*g), nie čistá vertikálna zložka.
  // Normála dopadovej plochy so sklonom beta: n = (sin(beta), cos(beta)).
  // Kolmá zložka v_perp = vx*sin(beta) + vyLand*cos(beta) (vyLand je záporné, takže toto je záporné = smer do plochy).
  const vPerp = Math.abs(vx * Math.sin(beta) + vyLand * Math.cos(beta));
  const EFH = (vPerp * vPerp) / (2 * g);
  return { t, vx, vy, landingDist, landingSpeed, EFH, maxHeight };
}

document.getElementById('btnAddJump').onclick = async () => {
  if(pendingPosM === null) return;
  const speedKmh = parseFloat(document.getElementById('jSpeed').value);
  const angleDeg = parseFloat(document.getElementById('jAngle').value);
  const manual = document.getElementById('jManual').checked;
  const autoSlopeDeg = Math.atan(-terrainGradeAt(pendingPosM)/100)*180/Math.PI;
  const landingDeg = manual ? parseFloat(document.getElementById('jLandingManual').value) : autoSlopeDeg;

  const phys = computeJumpPhysics(speedKmh, angleDeg, landingDeg);
  if(!phys){ alert('Neplatná kombinácia vstupov (skús nižší sklon dopadu alebo vyšší uhol odrazu).'); return; }

  const takeoffElev = elevAt(pendingPosM);
  const landAtM = pendingPosM + phys.landingDist;
  const landElevM = takeoffElev - phys.landingDist * Math.tan(landingDeg*Math.PI/180);

  // oblúk na vykreslenie
  const steps = 20;
  const arc = [];
  for(let i=0;i<=steps;i++){
    const tt = phys.t * i/steps;
    arc.push({ x: pendingPosM + phys.vx*tt, y: takeoffElev + phys.vy*tt - 0.5*9.81*tt*tt });
  }

  // pokračovanie trate po dopade - porovnaj skutočný terén tesne za dopadom s navrhnutým sklonom dopadu
  const contGrade = terrainGradeAt(landAtM, 8);
  const designedGrade = -Math.tan(landingDeg*Math.PI/180)*100;
  const contDiff = Math.abs(contGrade - designedGrade);
  const contOk = contDiff <= 5;

  const result = {
    positionM: pendingPosM,
    speedKmh, angleDeg, landingDeg, manual,
    landAtM: Math.round(landAtM*10)/10,
    landElevM: Math.round(landElevM*10)/10,
    landingDist: Math.round(phys.landingDist*10)/10,
    maxHeight: Math.round(phys.maxHeight*100)/100,
    landingSpeedKmh: Math.round(phys.landingSpeed*3.6*10)/10,
    EFH: Math.round(phys.EFH*100)/100,
    contGrade: Math.round(contGrade*10)/10,
    contOk
  };

  const jump = { positionM: pendingPosM, speedKmh, angleDeg, landingDeg, manual, arc, result };
  jumps.push(jump);
  jumps.sort((a,b) => a.positionM - b.positionM);

  if(currentProjectId){
    await fetch('/api/projects/' + currentProjectId + '/features', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ type:'jump', positionM: jump.positionM, params: {speedKmh, angleDeg, landingDeg, manual}, result })
    });
  }

  document.getElementById('jumpForm').style.display = 'none';
  pendingPosM = null;
  renderChart();
  renderJumpList();
  syncGlobals();
};

function renderJumpList(){
  const wrap = document.getElementById('jumpList');
  wrap.innerHTML = '';
  jumps.forEach((j, idx) => {
    const r = j.result;
    let rating = 'Mäkký dopad';
    if(r.EFH > 1.5) rating = 'Tvrdý dopad (nad bežné bezpečné maximum ~1,5 m) — zväčši sklon landing zóny alebo zníž rýchlosť/uhol';
    else if(r.EFH > 0.9) rating = 'Stredný dopad — v hornej časti bežného rozsahu pre flow/jump trate';

    const div = document.createElement('div');
    div.className = 'jumpCard';
    div.innerHTML = \`
      <div class="top"><span>Skok #\${idx+1} @ \${j.positionM} m</span><span class="remove" data-idx="\${idx}">odstrániť ✕</span></div>
      <div class="stat"><span>Dopad na</span><b>\${r.landAtM} m (+\${r.landingDist} m)</b></div>
      <div class="stat"><span>Max. výška letu</span><b>\${r.maxHeight} m</b></div>
      <div class="stat"><span>Rýchlosť pri dopade</span><b>\${r.landingSpeedKmh} km/h</b></div>
      <div class="stat"><span>EFH</span><b>\${r.EFH} m</b></div>
      <div class="flag \${r.EFH<=0.9?'ok':''}">\${rating}</div>
      <div class="flag \${r.contOk?'ok':''}">Pokračovanie trate za dopadom: skutočný terén \${r.contGrade}% vs. navrhnutý sklon dopadu \${(-Math.tan(j.landingDeg*Math.PI/180)*100).toFixed(1)}% — \${r.contOk ? 'sedí, plynulý prechod do ďalšieho úseku' : 'nesedí, over si landing zónu priamo v teréne pred stavbou'}</div>
    \`;
    wrap.appendChild(div);
  });
  wrap.querySelectorAll('.remove').forEach(el => {
    el.onclick = () => {
      const idx = parseInt(el.dataset.idx);
      jumps.splice(idx,1);
      renderChart();
      renderJumpList();
      syncGlobals();
    };
  });
}

async function downloadFrom(url, body, fallbackName){
  const res = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) });
  if(!res.ok){ alert('Export zlyhal.'); return; }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="(.+)"/);
  const filename = match ? match[1] : fallbackName;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

document.getElementById('btnExportGpx').onclick = () => {
  if(!lastAnalysis){ alert('Najprv analyzuj trasu.'); return; }
  const name = document.getElementById('projName').value || 'trail';
  downloadFrom('/api/export/gpx', { name, profile: lastAnalysis.profile, jumps }, 'trail.gpx');
};
document.getElementById('btnExportDxf').onclick = () => {
  if(!lastAnalysis){ alert('Najprv analyzuj trasu.'); return; }
  const name = document.getElementById('projName').value || 'trail';
  const widthM = parseFloat(document.getElementById('widthM').value);
  downloadFrom('/api/export/dxf', { name, profile: lastAnalysis.profile, jumps, widthM }, 'trail.dxf');
};

// --- Projekty ---
async function loadProjects(){
  const res = await fetch('/api/projects');
  const list = await res.json();
  const ul = document.getElementById('projList');
  ul.innerHTML = '';
  list.forEach(p => {
    const li = document.createElement('li');
    li.innerHTML = '<span class="name">' + p.name + '</span><span>' + new Date(p.updated_at).toLocaleDateString('sk-SK') + '</span>';
    li.querySelector('.name').onclick = async () => {
      const r = await fetch('/api/projects/' + p.id);
      const full = await r.json();
      points = full.points;
      currentProjectId = full.id;
      markers.forEach(m => map.removeLayer(m));
      markers = points.map(pt => L.circleMarker(pt, {radius:5, color:'#7fd858', fillColor:'#7fd858', fillOpacity:1}).addTo(map));
      redrawLine();
      if(points.length) map.setView(points[0], 15);
      document.getElementById('widthM').value = full.width_m;
      document.getElementById('maxGrade').value = full.max_grade_pct;

      document.getElementById('btnAnalyze').click();
      setTimeout(async () => {
        const fr = await fetch('/api/projects/' + p.id + '/features');
        const feats = await fr.json();
        jumps = feats.filter(f => f.type === 'jump').map(f => {
          const phys = computeJumpPhysics(f.params.speedKmh, f.params.angleDeg, f.params.landingDeg);
          const takeoffElev = elevAt(f.position_idx);
          const steps = 20; const arc = [];
          for(let i=0;i<=steps;i++){
            const tt = phys.t * i/steps;
            arc.push({ x: f.position_idx + phys.vx*tt, y: takeoffElev + phys.vy*tt - 0.5*9.81*tt*tt });
          }
          return { positionM: f.position_idx, speedKmh: f.params.speedKmh, angleDeg: f.params.angleDeg, landingDeg: f.params.landingDeg, manual: f.params.manual, arc, result: f.result };
        });
        renderChart();
        renderJumpList();
        syncGlobals();
      }, 600);
    };
    ul.appendChild(li);
  });
}
document.getElementById('btnSave').onclick = async () => {
  if(points.length < 2){ alert('Najprv nakresli trasu.'); return; }
  const name = document.getElementById('projName').value || 'Bez názvu';
  const widthM = parseFloat(document.getElementById('widthM').value);
  const maxGradePct = parseFloat(document.getElementById('maxGrade').value);
  const res = await fetch('/api/projects', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ name, points, widthM, maxGradePct })
  });
  const saved = await res.json();
  currentProjectId = saved.id;
  loadProjects();
};

// --- Debug DMR5 ---
document.getElementById('btnDbgFromTrail').onclick = () => {
  if(points.length === 0){ alert('Trasa je zatiaľ prázdna.'); return; }
  document.getElementById('dbgLat').value = points[0][0];
  document.getElementById('dbgLon').value = points[0][1];
};
document.getElementById('btnDebugDmr5').onclick = async () => {
  const lat = parseFloat(document.getElementById('dbgLat').value);
  const lon = parseFloat(document.getElementById('dbgLon').value);
  const out = document.getElementById('dbgOutput');
  out.textContent = 'Načítavam…';
  try {
    const res = await fetch('/api/debug/dmr5?lat=' + lat + '&lon=' + lon);
    const data = await res.json();
    out.textContent = JSON.stringify(data, null, 2);
  } catch(e) {
    out.textContent = 'Chyba requestu: ' + e.message;
  }
};

loadProjects();
</script>

<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let scene, camera, renderer, controls, curve, animId = null;
let povActive = false, povStart = 0, povDurationMs = 20000;

function llTo3D(profile){
  const lat0 = profile[0].lat * Math.PI/180;
  const lon0 = profile[0].lon;
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.cos(lat0);
  return profile.map(p => new THREE.Vector3(
    (p.lon - lon0) * mPerDegLon,
    p.elevM,
    -(p.lat - profile[0].lat) * mPerDegLat
  ));
}

function buildRibbon(curve, widthM, totalLen){
  const steps = Math.max(40, Math.round(totalLen / 2));
  const positions = [], uvs = [];
  const up = new THREE.Vector3(0,1,0);
  for(let i=0;i<=steps;i++){
    const u = i/steps;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u);
    let right = new THREE.Vector3().crossVectors(t, up);
    if(right.lengthSq() < 1e-6) right.set(1,0,0); else right.normalize();
    const half = widthM/2;
    const L = p.clone().addScaledVector(right, -half);
    const R = p.clone().addScaledVector(right, half);
    positions.push(L.x,L.y,L.z, R.x,R.y,R.z);
    uvs.push(0, u*totalLen/2, 1, u*totalLen/2);
  }
  const geo = new THREE.BufferGeometry();
  const idx = [];
  for(let i=0;i<steps;i++){
    const a = i*2, b = i*2+1, c = i*2+2, d = i*2+3;
    idx.push(a,b,c, b,d,c);
  }
  geo.setIndex(idx);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs,2));
  geo.computeVertexNormals();
  return geo;
}

window.build3DModel = function(){
  const data = window.lastAnalysis;
  if(!data){ alert('Najprv analyzuj trasu.'); return; }
  document.getElementById('threeDWrap').style.display = 'block';

  const container = document.getElementById('threeDContainer');
  container.innerHTML = '';
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1410);
  scene.fog = new THREE.Fog(0x0d1410, 80, 400);

  camera = new THREE.PerspectiveCamera(60, container.clientWidth/container.clientHeight, 0.1, 2000);

  renderer = new THREE.WebGLRenderer({antialias:true});
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.appendChild(renderer.domElement);

  const hemi = new THREE.HemisphereLight(0xdfffe0, 0x1a2a1a, 1.0);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(100,150,80);
  scene.add(sun);

  const points3D = llTo3D(data.profile);
  curve = new THREE.CatmullRomCurve3(points3D, false, 'catmullrom', 0.3);

  const widthM = data.earthwork.widthM || 1.2;
  const ribbonGeo = buildRibbon(curve, Math.max(widthM, 1.5), data.totalLengthM);
  const ribbonMat = new THREE.MeshStandardMaterial({ color:0xa8703c, roughness:0.9, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(ribbonGeo, ribbonMat));

  // jednoduchá zem pod trailom pre kontext
  const box = new THREE.Box3().setFromPoints(points3D);
  const size = new THREE.Vector3(); box.getSize(size);
  const center = new THREE.Vector3(); box.getCenter(center);
  const groundGeo = new THREE.PlaneGeometry(size.x + 200, size.z + 200, 1, 1);
  groundGeo.rotateX(-Math.PI/2);
  const groundMat = new THREE.MeshStandardMaterial({ color:0x1c3a20, roughness:1 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.set(center.x, box.min.y - 3, center.z);
  scene.add(ground);

  // skoky ako 3D trajektórie
  (window.jumpsData||[]).forEach(j => {
    const arcPts = j.arc.map(pt => {
      const u = Math.max(0, Math.min(1, pt.x / data.totalLengthM));
      const horiz = curve.getPointAt(u);
      return new THREE.Vector3(horiz.x, pt.y, horiz.z);
    });
    const arcCurve = new THREE.CatmullRomCurve3(arcPts);
    const tubeGeo = new THREE.TubeGeometry(arcCurve, 30, 0.08, 8, false);
    const tubeMat = new THREE.MeshStandardMaterial({ color:0xe8c34a, emissive:0x664c10 });
    scene.add(new THREE.Mesh(tubeGeo, tubeMat));
  });

  const dist = Math.max(size.x, size.z, 30);
  camera.position.set(center.x + dist*0.6, box.max.y + dist*0.4, center.z + dist*0.6);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(center);
  controls.update();

  if(animId) cancelAnimationFrame(animId);
  function animate(){
    animId = requestAnimationFrame(animate);
    if(povActive){
      const elapsed = performance.now() - povStart;
      let u = elapsed / povDurationMs;
      if(u >= 1){ u = 1; povActive = false; }
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u);
      camera.position.set(p.x, p.y + 1.3, p.z);
      const lookAtU = Math.min(1, u + 0.02);
      const look = curve.getPointAt(lookAtU);
      camera.lookAt(look.x, look.y + 1.1, look.z);
      document.getElementById('povInfo').textContent = 'POV jazda: ' + Math.round(u*data.totalLengthM) + ' / ' + data.totalLengthM + ' m';
    } else {
      controls.update();
      document.getElementById('povInfo').textContent = '';
    }
    renderer.render(scene, camera);
  }
  animate();

  window.addEventListener('resize', () => {
    if(!renderer) return;
    camera.aspect = container.clientWidth/container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  });
};

document.getElementById('btn3DBuild').onclick = () => window.build3DModel();
document.getElementById('btn3DOrbit').onclick = () => { povActive = false; };
document.getElementById('btn3DPov').onclick = () => {
  if(!curve){ alert('Najprv vygeneruj 3D model.'); return; }
  povDurationMs = (parseFloat(document.getElementById('povDuration').value) || 20) * 1000;
  povStart = performance.now();
  povActive = true;
};
document.getElementById('btn3DStop').onclick = () => { povActive = false; };
document.getElementById('btn3DClose').onclick = () => {
  povActive = false;
  document.getElementById('threeDWrap').style.display = 'none';
};
</script>
</body>
</html>`;
