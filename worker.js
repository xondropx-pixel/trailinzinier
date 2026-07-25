/**
 * TRAILINŽINIER
 * Cloudflare Worker app - "Lab2Dirt pre jedného človeka"
 *
 * Fázy:
 *  1) Terénna/hydrologická analýza trasy (sklon, drenáž, cut/fill objemy) — HOTOVO nižšie
 *  2) Fyzikálna simulácia skokov (EFH, trajektória, landing) — HOTOVO nižšie (klient-side)
 *  3) Export (GPX, PDF dokumentácia) — TODO, pripravené miesto v kóde
 *
 * D1 binding: env.DB (pozri schema.sql)
 */

import { HTML_PAGE } from "./ui.js";

const EARTH_R = 6371000; // m

function haversine(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.sqrt(h));
}

async function fetchElevationsOpenMeteo(points) {
  // Open-Meteo Elevation API (~90m rozlíšenie), max ~100 bodov na request
  const chunks = [];
  for (let i = 0; i < points.length; i += 100) chunks.push(points.slice(i, i + 100));
  const elevations = [];
  for (const chunk of chunks) {
    const lat = chunk.map((p) => p[0]).join(",");
    const lon = chunk.map((p) => p[1]).join(",");
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Open-Meteo zlyhalo: ${res.status}`);
    const data = await res.json();
    elevations.push(...data.elevation);
  }
  return elevations;
}

/**
 * DMR 5.0 (ÚGKK SR, letecké laserové skenovanie, presnosť <0,15 m) cez ArcGIS REST "identify".
 * Rovnaký zdroj (LLS_DMR5_cache), aký sa používa vo Freemap/JOSM ako tile vrstva —
 * tu sa pýtame priamo na hodnotu pixelu (výšku) v bode namiesto obrázka dlaždice.
 * Pozor: tento endpoint sa z tohto prostredia nedal naživo otestovať (mimo povolených sieťových domén
 * v tomto sandboxe) — formát vychádza zo štandardného Esri ArcGIS REST API. Over po nasadení pomocou
 * /api/debug/dmr5 a v prípade potreby uprav parametre (tolerance, mapExtent, layers) podľa reálnej
 * odpovede servera.
 */
function dmr5IdentifyUrl(lat, lon) {
  const d = 0.005; // extent okolo bodu pre identify request
  return (
    `https://zbgis.skgeodesy.sk/zbgis/rest/services/LLS_DMR5_cache/MapServer/identify` +
    `?geometry=${lon},${lat}&geometryType=esriGeometryPoint&sr=4326&layers=all&tolerance=2` +
    `&mapExtent=${lon - d},${lat - d},${lon + d},${lat + d}&imageDisplay=400,400,96` +
    `&returnGeometry=false&f=json`
  );
}

async function fetchElevationDMR5(lat, lon) {
  const url = dmr5IdentifyUrl(lat, lon);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`DMR5 identify zlyhalo: ${res.status}`);
  const data = await res.json();
  const raw = data.results && data.results[0] && data.results[0].value;
  const num = parseFloat(raw);
  if (!isFinite(num)) throw new Error("DMR5 bez platnej hodnoty pre bod");
  return num;
}

async function fetchElevationsDMR5(points) {
  const results = new Array(points.length).fill(null);
  const CONCURRENCY = 8;
  let idx = 0;
  async function worker() {
    while (idx < points.length) {
      const i = idx++;
      try {
        results[i] = await fetchElevationDMR5(points[i][0], points[i][1]);
      } catch (e) {
        results[i] = null; // spadne do fallbacku na Open-Meteo nižšie
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return results;
}

/**
 * Ladiaci helper — vráti SUROVÚ odpoveď z DMR5 identify requestu bez predpokladov o jej tvare,
 * aby sa dalo priamo vidieť, či `data.results[0].value` (predpoklad v fetchElevationDMR5) sedí
 * so skutočnou odpoveďou servera. Použi cez GET /api/debug/dmr5?lat=..&lon=..
 */
async function debugDMR5(lat, lon) {
  const requestUrl = dmr5IdentifyUrl(lat, lon);
  let status = null, ok = null, bodyText = "", fetchError = null;
  try {
    const res = await fetch(requestUrl);
    status = res.status;
    ok = res.ok;
    bodyText = await res.text();
  } catch (e) {
    fetchError = String(e.message || e);
  }
  let parsedJson = null;
  try {
    parsedJson = JSON.parse(bodyText);
  } catch (e) {
    // odpoveď nie je JSON — bodyText sa vráti tak, ako je, nech je vidieť čo server poslal
  }
  const guessedValue = parsedJson && parsedJson.results && parsedJson.results[0] && parsedJson.results[0].value;
  const guessedNumber = parseFloat(guessedValue);
  return {
    requestUrl,
    fetchError,
    httpStatus: status,
    httpOk: ok,
    bodyIsValidJson: !!parsedJson,
    bodyTextPreview: bodyText.slice(0, 4000),
    parsedJson,
    guessedValue: guessedValue ?? null,
    guessedNumber: isFinite(guessedNumber) ? guessedNumber : null,
    hint: parsedJson
      ? guessedValue !== undefined
        ? "Formát sedí s predpokladom vo fetchElevationDMR5() — data.results[0].value obsahuje hodnotu."
        : "Odpoveď je JSON, ale data.results[0].value neexistuje — pozri parsedJson a uprav fetchElevationDMR5() podľa skutočnej štruktúry."
      : "Odpoveď nie je platný JSON (možno HTML error stránka, presmerovanie, alebo iný formát) — pozri bodyTextPreview.",
  };
}

/**
 * source: "openmeteo" (default) alebo "dmr5".
 * Pri "dmr5" sa body mimo pokrytia / so zlyhaným požiadavkom automaticky doplnia z Open-Meteo,
 * aby analýza nikdy nespadla len kvôli výpadku jedného vládneho endpointu.
 */
async function fetchElevations(points, source = "openmeteo") {
  if (source === "dmr5") {
    const dmrResults = await fetchElevationsDMR5(points);
    const fallbackIdx = [];
    dmrResults.forEach((v, i) => { if (v === null) fallbackIdx.push(i); });
    if (fallbackIdx.length > 0) {
      const fallbackPoints = fallbackIdx.map((i) => points[i]);
      const fallbackElevs = await fetchElevationsOpenMeteo(fallbackPoints);
      fallbackIdx.forEach((i, j) => { dmrResults[i] = fallbackElevs[j]; });
    }
    return { elevations: dmrResults, source: "dmr5", fallbackCount: fallbackIdx.length };
  }
  const elevs = await fetchElevationsOpenMeteo(points);
  return { elevations: elevs, source: "openmeteo", fallbackCount: 0 };
}

// Azimut (bearing) medzi dvoma bodmi [lat,lon], v stupňoch (0 = sever)
function bearingBetween(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const phi1 = toRad(a[0]), phi2 = toRad(b[0]);
  const dLon = toRad(b[1] - a[1]);
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

// Cieľový bod vo vzdialenosti distM od [lat,lon] v smere bearingDeg (stupne)
function destinationPoint(lat, lon, bearingDeg, distM) {
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const delta = distM / EARTH_R;
  const theta = toRad(bearingDeg);
  const phi1 = toRad(lat), lambda1 = toRad(lon);
  const phi2 = Math.asin(Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta));
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
      Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2)
    );
  return [toDeg(phi2), toDeg(lambda2)];
}

// Pre každý bod trasy vráti pár bodov kolmo na smer trasy (na výpočet sideslope / Half Rule)
const SIDESLOPE_OFFSET_M = 5; // vzdialenosť vzorkovania naprieč trasou
function buildSideslopeSamplePoints(points) {
  const n = points.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    let bearing;
    if (i === 0) bearing = bearingBetween(points[0], points[1]);
    else if (i === n - 1) bearing = bearingBetween(points[n - 2], points[n - 1]);
    else bearing = bearingBetween(points[i - 1], points[i + 1]);
    const perp = (bearing + 90) % 360;
    samples.push({
      left: destinationPoint(points[i][0], points[i][1], (perp + 180) % 360, SIDESLOPE_OFFSET_M),
      right: destinationPoint(points[i][0], points[i][1], perp, SIDESLOPE_OFFSET_M),
    });
  }
  return samples;
}

/**
 * Hlavná terénna/hydro/earthwork analýza trasy.
 * points: [[lat,lon], ...] v poradí od štartu
 * widthM: šírka trailu (m), maxGradePct: cieľový max sklon pre optimalizovanú niveletu
 * sideSlopeGrades: pole sklonov naprieč trasou (%) v každom bode, z kolmého vzorkovania terénu
 */
function analyzeProfile(points, elevations, widthM, maxGradePct, sideSlopeGrades) {
  const n = points.length;
  const dist = [0];
  for (let i = 1; i < n; i++) dist.push(dist[i - 1] + haversine(points[i - 1], points[i]));

  const totalLen = dist[n - 1];

  // sklon medzi bodmi (%), a jednoduchý "aspect" nie je potrebný pri líniovej analýze
  const grades = [];
  for (let i = 1; i < n; i++) {
    const dz = elevations[i] - elevations[i - 1];
    const dl = dist[i] - dist[i - 1];
    grades.push(dl > 0 ? (dz / dl) * 100 : 0);
  }

  // Drenáž podľa IMBA smerníc (Trail Solutions / half rule / grade reversals):
  // - odporúčaný rozostup grade reversals je cca 10-15 m na strmších úsekoch (IMBA: "20-50 ft" = cca 6-15 m)
  // - platí to pre STÚPANIE aj KLESANIE rovnako (voda steká po trati bez ohľadu na smer jazdy)
  // - nad 10% priemerného sklonu na dlhšom úseku sa už trať považuje za menej udržateľnú ("ten percent average guideline")
  const DRAIN_GRADE_MODERATE = 7;  // %
  const DRAIN_GRADE_SEVERE = 15;   // %
  const RUN_MODERATE_M = 15;       // m bez prerušenia pri strednom sklone
  const RUN_SEVERE_M = 10;         // m bez prerušenia pri strmom sklone (potrebné častejšie reversals)
  const drainageFlags = [];
  let runStart = null;
  for (let i = 0; i < grades.length; i++) {
    const g = Math.abs(grades[i]);
    const severe = g > DRAIN_GRADE_SEVERE;
    const moderate = g > DRAIN_GRADE_MODERATE;
    if (moderate) {
      if (runStart === null) runStart = dist[i];
      const runLen = dist[i + 1] - runStart;
      const limit = severe ? RUN_SEVERE_M : RUN_MODERATE_M;
      if (runLen >= limit) {
        const smer = grades[i] < 0 ? "klesanie" : "stúpanie";
        drainageFlags.push({
          fromM: Math.round(runStart),
          toM: Math.round(dist[i + 1]),
          severity: severe ? "severe" : "moderate",
          reason: severe
            ? `Súvislé ${smer} >${DRAIN_GRADE_SEVERE}% na ${Math.round(runLen)} m — nutný rolling grade dip/reversal cca každých ${RUN_SEVERE_M} m (strmý úsek, riziko fall-line erózie)`
            : `Súvislé ${smer} >${DRAIN_GRADE_MODERATE}% na ${Math.round(runLen)} m — odporúčaný grade reversal cca každých ${RUN_MODERATE_M} m + 3-5% outslope`,
        });
        runStart = dist[i + 1];
      }
    } else {
      runStart = null;
    }
  }

  // Priemerný sklon celej trasy (IMBA "ten percent average guideline")
  const avgGradeAbs = grades.reduce((s, g) => s + Math.abs(g), 0) / (grades.length || 1);
  const sustainabilityNote =
    avgGradeAbs <= 10
      ? `Priemerný sklon trasy ${avgGradeAbs.toFixed(1)} % je v rámci odporúčaného 10% limitu pre dlhodobú udržateľnosť.`
      : `Priemerný sklon trasy ${avgGradeAbs.toFixed(1)} % presahuje odporúčaný 10% limit — bez častých grade reversals a spevnenia povrchu hrozí zvýšená erózia a údržba.`;

  // Half Rule (IMBA Trail Solutions): sklon trate by nemal presiahnuť polovicu sklonu svahu (sideslope),
  // ktorý trasa pretína — inak ide o "fall-line trail" a voda po ňom steká namiesto cez neho.
  // sideSlopeGrades[i] = sklon terénu naprieč trasou (%) v bode i, zo vzorkovania ±5 m kolmo na smer trasy.
  const HALF_RULE_MIN_SIDESLOPE = 5; // % — pod touto hodnotou nejde reálne o "hillside" a pravidlo nemá zmysel vyhodnocovať
  const halfRuleFlags = [];
  if (sideSlopeGrades && sideSlopeGrades.length === n) {
    for (let i = 0; i < grades.length; i++) {
      const sideslope = Math.abs((sideSlopeGrades[i] + sideSlopeGrades[i + 1]) / 2);
      const trailGrade = Math.abs(grades[i]);
      if (sideslope >= HALF_RULE_MIN_SIDESLOPE && trailGrade > sideslope / 2) {
        halfRuleFlags.push({
          fromM: Math.round(dist[i]),
          toM: Math.round(dist[i + 1]),
          trailGradePct: Math.round(trailGrade * 10) / 10,
          sideslopePct: Math.round(sideslope * 10) / 10,
          reason: `Sklon trate ${trailGrade.toFixed(1)}% presahuje polovicu sklonu svahu (${sideslope.toFixed(1)}%) — porušenie Half Rule, tento úsek sa správa ako fall-line trail a bude erodovať bez ohľadu na grade reversals`,
        });
      }
    }
  }

  // Cut/Fill: optimalizovaná niveleta = elevations vyhladené tak, aby |grade| <= maxGradePct
  // Jednoduchý greedy prístup: postupne limituj zmenu výšky podľa max sklonu
  const optimized = [elevations[0]];
  for (let i = 1; i < n; i++) {
    const dl = dist[i] - dist[i - 1];
    const maxDz = (maxGradePct / 100) * dl;
    const rawDz = elevations[i] - optimized[i - 1];
    const clamped = Math.max(-maxDz, Math.min(maxDz, rawDz));
    optimized.push(optimized[i - 1] + clamped);
  }

  // Objem cut/fill: rozdiel (optimized - terrain) integrovaný po dĺžke, x šírka trailu
  let cutVolume = 0; // terén vyšší ako trail -> treba odkopať
  let fillVolume = 0; // terén nižší ako trail -> treba dosypať
  for (let i = 1; i < n; i++) {
    const dl = dist[i] - dist[i - 1];
    const diffA = optimized[i - 1] - elevations[i - 1]; // + = fill, - = cut
    const diffB = optimized[i] - elevations[i];
    const avgDiff = (diffA + diffB) / 2;
    const area = Math.abs(avgDiff) * widthM * dl; // m3 (lichobežníkové priblíženie)
    if (avgDiff < 0) cutVolume += area;
    else fillVolume += area;
  }

  return {
    totalLengthM: Math.round(totalLen),
    elevGainM: Math.round(
      grades.reduce((s, g, i) => s + Math.max(0, (elevations[i + 1] - elevations[i]) || 0), 0)
    ),
    profile: points.map((p, i) => ({
      lat: p[0],
      lon: p[1],
      distM: Math.round(dist[i]),
      elevM: Math.round(elevations[i] * 10) / 10,
      optimizedElevM: Math.round(optimized[i] * 10) / 10,
      gradePct: i > 0 ? Math.round(grades[i - 1] * 10) / 10 : null,
    })),
    drainageFlags,
    halfRuleFlags,
    avgGradePct: Math.round(avgGradeAbs * 10) / 10,
    sustainabilityNote,
    earthwork: {
      cutVolumeM3: Math.round(cutVolume * 10) / 10,
      fillVolumeM3: Math.round(fillVolume * 10) / 10,
      widthM,
      maxGradePct,
    },
  };
}

function escapeXml(s) {
  return String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));
}

// Lineárna interpolácia poľa profilu podľa distM (profil musí byť zoradený podľa distM)
function interpAt(profile, distM, field) {
  if (distM <= profile[0].distM) return profile[0][field];
  for (let i = 1; i < profile.length; i++) {
    if (distM <= profile[i].distM) {
      const a = profile[i - 1], b = profile[i];
      const f = (distM - a.distM) / (b.distM - a.distM || 1);
      return a[field] + f * (b[field] - a[field]);
    }
  }
  return profile[profile.length - 1][field];
}

function interpLatLon(profile, distM) {
  return {
    lat: interpAt(profile, distM, "lat"),
    lon: interpAt(profile, distM, "lon"),
    elevM: interpAt(profile, distM, "elevM"),
  };
}

// Prevod lat/lon na lokálne metre (jednoduchá rovinná projekcia okolo referenčného bodu lat0/lon0)
function llToLocal(lat0, lon0, lat, lon, elevM) {
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.cos((lat0 * Math.PI) / 180);
  return { x: (lon - lon0) * mPerDegLon, y: (lat - lat0) * mPerDegLat, z: elevM };
}

function buildGPX(name, profile, jumps) {
  const trkpts = profile
    .map((p) => `<trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.elevM}</ele></trkpt>`)
    .join("\n");
  const wpts = (jumps || [])
    .map((j, i) => {
      const takeoff = interpLatLon(profile, j.positionM);
      const land = interpLatLon(profile, j.result.landAtM);
      return `<wpt lat="${takeoff.lat}" lon="${takeoff.lon}"><ele>${takeoff.elevM.toFixed(1)}</ele><name>Skok ${i + 1} - odraz</name></wpt>
<wpt lat="${land.lat}" lon="${land.lon}"><ele>${land.elevM.toFixed(1)}</ele><name>Skok ${i + 1} - dopad (EFH ${j.result.EFH} m)</name></wpt>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TRAILINZINIER" xmlns="http://www.topografix.com/GPX/1/1">
<trk><name>${escapeXml(name)}</name><trkseg>
${trkpts}
</trkseg></trk>
${wpts}
</gpx>`;
}

function dxfPolyline(layer, points3D) {
  let s = `0\nPOLYLINE\n8\n${layer}\n66\n1\n70\n8\n`;
  points3D.forEach((p) => {
    s += `0\nVERTEX\n8\n${layer}\n70\n32\n10\n${p.x.toFixed(3)}\n20\n${p.y.toFixed(3)}\n30\n${(p.z || 0).toFixed(3)}\n`;
  });
  s += `0\nSEQEND\n`;
  return s;
}

function dxfPointLabel(layer, p, label) {
  let s = `0\nPOINT\n8\n${layer}\n10\n${p.x.toFixed(3)}\n20\n${p.y.toFixed(3)}\n30\n${(p.z || 0).toFixed(3)}\n`;
  s += `0\nTEXT\n8\n${layer}\n10\n${(p.x + 0.3).toFixed(3)}\n20\n${(p.y + 0.3).toFixed(3)}\n30\n${(p.z || 0).toFixed(3)}\n40\n0.5\n1\n${label}\n`;
  return s;
}

/**
 * Vygeneruje DXF (R12 ASCII, len ENTITIES sekcia — kompatibilné s väčšinou CAD/GIS softvéru):
 *  - vrstva PLAN_OS_TRATE: 3D polyline osi trate v reálnych lokálnych súradniciach (x=východ, y=sever, z=výška)
 *  - vrstva PROFIL_REZ: 2D pozdĺžny profil (vzdialenosť/výška), posunutý vedľa plánu
 *  - vrstva SKOKY: body odrazu/dopadu skokov s popiskom
 */
function buildDXF(name, profile, jumps, widthM) {
  const lat0 = profile[0].lat, lon0 = profile[0].lon;
  const local = profile.map((p) => llToLocal(lat0, lon0, p.lat, p.lon, p.elevM));

  let entities = dxfPolyline("PLAN_OS_TRATE", local);

  const maxX = Math.max(...local.map((p) => p.x));
  const minX = Math.min(...local.map((p) => p.x));
  const offsetX = maxX - minX + 20;
  const elev0 = profile[0].elevM;
  const profilePts = profile.map((p) => ({ x: offsetX + p.distM, y: p.elevM - elev0, z: 0 }));
  entities += dxfPolyline("PROFIL_REZ", profilePts);

  (jumps || []).forEach((j, i) => {
    const takeoffLL = interpLatLon(profile, j.positionM);
    const landLL = interpLatLon(profile, j.result.landAtM);
    const takeoff3D = llToLocal(lat0, lon0, takeoffLL.lat, takeoffLL.lon, takeoffLL.elevM);
    const land3D = llToLocal(lat0, lon0, landLL.lat, landLL.lon, landLL.elevM);
    entities += dxfPointLabel("SKOKY", takeoff3D, `SKOK${i + 1}_ODRAZ`);
    entities += dxfPointLabel("SKOKY", land3D, `SKOK${i + 1}_DOPAD_EFH${j.result.EFH}`);
  });

  return `0\nSECTION\n2\nENTITIES\n${entities}0\nENDSEC\n0\nEOF\n`;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(HTML_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }

    if (url.pathname === "/api/debug/dmr5" && request.method === "GET") {
      const lat = parseFloat(url.searchParams.get("lat"));
      const lon = parseFloat(url.searchParams.get("lon"));
      if (!isFinite(lat) || !isFinite(lon)) {
        return json({ error: "Potrebné query parametre lat a lon (napr. ?lat=48.72&lon=19.13)." }, 400);
      }
      try {
        const result = await debugDMR5(lat, lon);
        return json(result);
      } catch (e) {
        return json({ error: String(e.message || e) }, 500);
      }
    }

    if (url.pathname === "/api/analyze" && request.method === "POST") {
      try {
        const body = await request.json();
        const points = body.points; // [[lat,lon],...]
        const widthM = body.widthM ?? 1.2;
        const maxGradePct = body.maxGradePct ?? 8;
        const elevationSource = body.elevationSource === "dmr5" ? "dmr5" : "openmeteo";
        if (!Array.isArray(points) || points.length < 2) {
          return json({ error: "Potrebujem aspoň 2 body trasy." }, 400);
        }

        // Kolmé vzorkovacie body pre Half Rule (sideslope) — 2 na každý bod trasy
        const sideSamples = buildSideslopeSamplePoints(points);
        const allPoints = [
          ...points,
          ...sideSamples.map((s) => s.left),
          ...sideSamples.map((s) => s.right),
        ];
        const { elevations: allElevations, source: usedSource, fallbackCount } = await fetchElevations(
          allPoints,
          elevationSource
        );
        const n = points.length;
        const elevations = allElevations.slice(0, n);
        const leftElev = allElevations.slice(n, 2 * n);
        const rightElev = allElevations.slice(2 * n, 3 * n);
        const sideSlopeGrades = leftElev.map((le, i) => ((rightElev[i] - le) / (2 * SIDESLOPE_OFFSET_M)) * 100);

        const result = analyzeProfile(points, elevations, widthM, maxGradePct, sideSlopeGrades);
        result.elevationSource = usedSource;
        result.elevationFallbackCount = fallbackCount;
        return json(result);
      } catch (e) {
        return json({ error: String(e.message || e) }, 500);
      }
    }

    if (url.pathname === "/api/export/gpx" && request.method === "POST") {
      try {
        const body = await request.json();
        const gpx = buildGPX(body.name || "trail", body.profile, body.jumps || []);
        return new Response(gpx, {
          headers: {
            "Content-Type": "application/gpx+xml; charset=utf-8",
            "Content-Disposition": `attachment; filename="${(body.name || "trail").replace(/[^a-z0-9_-]/gi, "_")}.gpx"`,
          },
        });
      } catch (e) {
        return json({ error: String(e.message || e) }, 500);
      }
    }

    if (url.pathname === "/api/export/dxf" && request.method === "POST") {
      try {
        const body = await request.json();
        const dxf = buildDXF(body.name || "trail", body.profile, body.jumps || [], body.widthM || 1.2);
        return new Response(dxf, {
          headers: {
            "Content-Type": "application/dxf; charset=utf-8",
            "Content-Disposition": `attachment; filename="${(body.name || "trail").replace(/[^a-z0-9_-]/gi, "_")}.dxf"`,
          },
        });
      } catch (e) {
        return json({ error: String(e.message || e) }, 500);
      }
    }

    if (url.pathname === "/api/projects" && request.method === "GET") {
      const { results } = await env.DB.prepare(
        "SELECT id, name, created_at, updated_at, width_m, max_grade_pct FROM projects ORDER BY updated_at DESC"
      ).all();
      return json(results);
    }

    if (url.pathname === "/api/projects" && request.method === "POST") {
      const body = await request.json();
      const id = crypto.randomUUID();
      const now = Date.now();
      await env.DB.prepare(
        `INSERT INTO projects (id, name, created_at, updated_at, points_json, width_m, max_grade_pct, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(id, body.name || "Bez názvu", now, now, JSON.stringify(body.points || []), body.widthM ?? 1.2, body.maxGradePct ?? 8, body.notes || "")
        .run();
      return json({ id });
    }

    if (url.pathname.startsWith("/api/projects/") && request.method === "GET") {
      const id = url.pathname.split("/").pop();
      const row = await env.DB.prepare("SELECT * FROM projects WHERE id = ?").bind(id).first();
      if (!row) return json({ error: "Nenájdené" }, 404);
      return json({ ...row, points: JSON.parse(row.points_json) });
    }

    if (url.pathname.startsWith("/api/projects/") && url.pathname.endsWith("/features") && request.method === "GET") {
      const projectId = url.pathname.split("/")[3];
      const { results } = await env.DB.prepare(
        "SELECT * FROM features WHERE project_id = ? ORDER BY position_idx ASC"
      ).bind(projectId).all();
      return json(results.map((r) => ({ ...r, params: JSON.parse(r.params_json), result: JSON.parse(r.result_json || "null") })));
    }

    if (url.pathname.startsWith("/api/projects/") && url.pathname.endsWith("/features") && request.method === "POST") {
      const projectId = url.pathname.split("/")[3];
      const body = await request.json();
      const id = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO features (id, project_id, type, position_idx, params_json, result_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(id, projectId, body.type || "jump", body.positionM ?? 0, JSON.stringify(body.params || {}), JSON.stringify(body.result || {}), Date.now())
        .run();
      return json({ id });
    }

    if (url.pathname.startsWith("/api/features/") && request.method === "DELETE") {
      const id = url.pathname.split("/").pop();
      await env.DB.prepare("DELETE FROM features WHERE id = ?").bind(id).run();
      return json({ ok: true });
    }

    if (url.pathname.startsWith("/api/projects/") && request.method === "DELETE") {
      const id = url.pathname.split("/").pop();
      await env.DB.prepare("DELETE FROM features WHERE project_id = ?").bind(id).run();
      await env.DB.prepare("DELETE FROM projects WHERE id = ?").bind(id).run();
      return json({ ok: true });
    }

    return new Response("Not found", { status: 404 });
  },
};
