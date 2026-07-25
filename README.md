# TRAILINŽINIER

Vlastná verzia Lab2Dirt konceptu pre lokálne traily — jeden Cloudflare Worker, žiadny build krok, deploy cez GitHub+Dashboard presne ako tvoje ostatné appky.

## Čo appka vie (Fáza 1 + 2)

**Terén / Hydro / Earthwork analýza**
- Nakreslíš trasu klikaním na mapu (Leaflet + OSM)
- Worker stiahne elevačné dáta pre každý bod (Open-Meteo Elevation API — zadarmo, bez kľúča)
- Spočíta sklon segment po segmente, navrhne optimalizovanú niveletu (vyhladenú tak, aby nikde nepresiahla zadaný max. sklon)
- Vyznačí úseky, kde súvislé klesanie nad 7 % dlhšie ako 20 m potrebuje rolling grade dip / drenážny prvok (nastaviteľné v `worker.js`, funkcia `analyzeProfile`)
- Vypočíta odhad objemu cut/fill (m³) porovnaním terénu s navrhovanou niveletou, cez zadanú šírku trailu

**Skoky priamo v trati (ako to robí Lab2Dirt)**
- Po analýze trasy klikneš rovno do grafu profilu na miesto, kde má byť odraz — appka to napojí na skutočnú polohu na trati (metrom od štartu)
- Sklon dopadovej zóny sa automaticky odčíta zo skutočného terénu v tom bode (priemerný sklon nasledujúcich ~15 m), nie je to izolovaný kalkulátor s ručným vstupom — manuálne prepísanie ostáva ako voľba (checkbox)
- Zadáš len rýchlosť na odraze a uhol odrazu → appka dopočíta trajektóriu, vykreslí ju ako oblúk priamo nad profilom trate, a označí bod dopadu
- **"Ukáže ako ďalej"**: po dopade appka porovná navrhnutý sklon dopadovej zóny so skutočným terénom tesne za miestom dopadu (ďalších ~8 m) — ak sedí, hlási plynulý prechod do ďalšieho úseku; ak nesedí, upozorní, že treba landing zónu pred stavbou overiť priamo v teréne
- Výstup na skok: dĺžka, max. výška letu, rýchlosť pri dopade, EFH (Equivalent Fall Height — štandardná IMBA/ASTM metrika tvrdosti dopadu)
- Skoky sa dajú viazať na uložený projekt (ukladajú sa do `features` tabuľky) a pri opätovnom otvorení projektu sa znova vykreslia na profile

**Projekty**
- Uloženie/načítanie trasy do D1 (názov, body, šírka, max. sklon)

**3D model + POV náhľad**
- Tlačidlo "Vygeneruj 3D model" postaví skutočný 3D model trate z analyzovaného profilu — reálne lat/lon body prevedené na lokálne metre (jednoduchá rovinná projekcia okolo prvého bodu), spojené hladkou krivkou (Catmull-Rom), z ktorej sa vygeneruje trailová "stuha" v šírke, akú si zadal
- Skoky sa vykresľujú ako skutočná 3D trajektória letu (žltá trubica) presne na mieste, kde si ich umiestnil v profile
- **Voľná kamera** — myšou otoč/priblíž, pozri si celý model zhora/zboku (three.js OrbitControls)
- **POV jazda** — kamera letí po trati vo výške jazdca (~1.3 m nad trailom), pozerá sa mierne dopredu podľa dotyčnice krivky, s nastaviteľnou dĺžkou jazdy v sekundách; skoky prelietaš presne tak, ako by si ich videl z bicykla
- Beží ako `three.js` ES modul cez `importmap` (CDN, žiadny build krok) — konzistentné s ostatnými časťami appky

Technická poznámka: horizontálne zákruty trate sú presné (vychádzajú z reálnych GPS bodov trasy), vertikálny profil vychádza z Open-Meteo dát (~90 m rozlíšenie) — pri prepojení na DMR5 (pozri nižšie) bude aj 3D model presnejší.

**Half Rule — teraz zapojené**
- Predtým appka nevedela vyhodnotiť Half Rule (sklon trate ≤ polovica sklonu svahu, ktorý pretína) — chýbali dáta o teréne mimo osi trasy
- Riešenie bez potreby plného DMR5 rastra: appka pre každý bod trasy vypočíta smer (bearing) trate, a kolmo naň vzorkuje terén ±5 m po oboch stranách cez tú istú elevation API (Open-Meteo) — z rozdielu výšok dostane sklon svahu naprieč trasou (sideslope)
- Ak sklon trate v danom úseku presiahne polovicu sideslope, appka to označí ako porušenie Half Rule ("fall-line" správanie — voda po úseku steká namiesto cez neho, bude erodovať bez ohľadu na grade reversals)
- Pravidlo sa vyhodnocuje len tam, kde sideslope ≥5 % (na rovine/hrebeni nemá zmysel — takmer čokoľvek by "porušovalo" polovicu takmer nulového sklonu)
- Táto metóda funguje s bodovou elevation API (žiadny raster netreba), presnosť je však viazaná na rozlíšenie použitého zdroja (Open-Meteo ~90 m) — pri prepojení na DMR5 (0,15 m presnosť, pozri nižšie) bude aj sideslope výrazne presnejší, hlavne na členitejšom teréne
- Každá analýza teraz robí 3× viac elevation požiadaviek (trasa + ľavé + pravé vzorkovacie body), stále v rámci Open-Meteo batch limitu (100 bodov/request)

**DMR 5.0 LIDAR (ÚGKK SR) — teraz zapojené ako voliteľný zdroj**
- V sekcii "1 · Trasa" je nový prepínač **Zdroj výškových dát**: Open-Meteo (default, globálne, rýchle) vs. **DMR 5.0 LIDAR SR** (rovnaký zdroj ako Freemap/JOSM `LLS_DMR5_cache`, presnosť lepšia ako 0,15 m, celé Slovensko od ÚGKK SR)
- Implementované cez ArcGIS REST `identify` operáciu priamo na `LLS_DMR5_cache` MapServer — pýta sa na skutočnú hodnotu pixelu (výšku) v danom bode, nie na obrázok dlaždice
- Táto istá funkcia sa používa aj na Half Rule kolmé vzorkovanie (5 m naprieč trasou), takže pri DMR5 zdroji bude presný aj sideslope výpočet
- **Automatický fallback**: ak DMR5 pre nejaký bod zlyhá (mimo pokrytia, výpadok servera, mimo SR), appka ho doplní z Open-Meteo, aby analýza nikdy nepadla len kvôli výpadku jedného vládneho endpointu — po analýze appka ukáže koľko bodov (ak nejaké) padlo na fallback

**Debug panel pre DMR5 (sekcia 6)**
- Nové: `GET /api/debug/dmr5?lat=..&lon=..` vráti **surovú** odpoveď z DMR5 identify requestu bez predpokladov o jej tvare — presný request URL, HTTP status, celý text odpovede, a `hint` pole, ktoré ti rovno povie, či štruktúra sedí s tým, čo `fetchElevationDMR5()` očakáva (`data.results[0].value`)
- V appke je na to priamo UI panel (sekcia "6 · Debug: DMR5 test bodu") — zadáš lat/lon (alebo tlačidlom prevezmeš prvý bod aktuálnej trasy) a hneď vidíš celú odpoveď servera
- Ak `hint` povie, že štruktúra nesedí, uprav extrakciu v `fetchElevationDMR5()` vo `worker.js` (aktuálne: `data.results[0].value`) podľa toho, čo skutočne vidíš v `parsedJson`

⚠️ **Dôležité — potrebuje overenie po nasadení:** Tento konkrétny endpoint (`zbgis.skgeodesy.sk`) sa mi z tohto prostredia nedal naživo otestovať (nie je na zozname povolených sieťových domén v tomto sandboxe, a priamy fetch bol navyše blokovaný cez robots.txt). Implementácia vychádza zo štandardného, verejne zdokumentovaného Esri ArcGIS REST API formátu (rovnaký vzor identify požiadavky funguje naprieč všetkými ArcGIS Server inštanciami) a z potvrdeného faktu, že `LLS_DMR5_cache` je skutočne verejne dostupná vrstva (používa ju aj Freemap). Po nasadení over prvý DMR5 request priamo (napr. cez browser dev tools Network tab) — ak `identify` vráti iný formát odpovede ako očakávam (najčastejšie sa líši presný názov poľa s hodnotou, alebo treba iný `layers=` parameter), uprav funkciu `fetchElevationDMR5()` vo `worker.js` podľa skutočnej odpovede servera. Vďaka fallbacku appka medzitým nepadne, len potichu použije Open-Meteo všade.

**Terén / Hydro / Earthwork analýza — vylepšené podľa IMBA Trail Solutions**
- Grade reversals sa teraz vyhodnocujú **symetricky pre stúpanie aj klesanie** (voda steká po trati bez ohľadu na smer jazdy — pôvodná verzia kontrolovala len klesanie, čo bola chyba)
- Dva stupne závažnosti: **stredný** (>7 %, potrebný reversal cca každých 15 m) a **strmý** (>15 %, potrebný reversal cca každých 10 m) — rozostupy vychádzajú z IMBA odporúčania "20-50 ft" (cca 6-15 m) pre grade reversals na strmších úsekoch
- Nová metrika: **priemerný sklon celej trasy** vs. IMBA "ten percent average guideline" (dlhodobo udržateľné trate majú priemerný sklon ≤10 %)
- Poznámka k limitácii: appka nevyhodnocuje IMBA "half rule" (sklon trate ≤ polovica sklonu svahu, ktorý pretína) — na to by bol potrebný plošný DEM raster (nie len línia trasy), zatiaľ mimo rozsahu

**Fyzika skoku — opravený EFH výpočet**
- Predtým appka počítala EFH z čisto vertikálnej zložky dopadovej rýchlosti — nesprávne. Správne (podľa štandardnej definície EFH z lyžiarskeho/MTB jump engineeringu) sa počíta z rýchlosti **kolmej na dopadovú plochu** (sklonenú o uhol landing zóny), čo lepšie odráža realitu: rovnaká rýchlosť dopadu je "mäkšia" na strmšej dopadovej ploche
- Prahy hodnotenia aktualizované na reálne používané hodnoty: stredný dopad nad ~0,9 m, tvrdý/rizikový dopad nad ~1,5 m EFH (bežné bezpečné maximum v lyžiarskom priemysle je cca 1,2 m)

**Export — GPX a DXF**
- **GPX**: trať ako track (trkpt s lat/lon/ele) + waypointy pre každý skok (odraz aj dopad, s EFH v popise) — otvoríš priamo vo Freemap, Garmin, OsmAnd
- **DXF** (R12 ASCII, 3 vrstvy):
  - `PLAN_OS_TRATE` — 3D os trate v reálnych lokálnych súradniciach (x=východ, y=sever, z=nadm. výška) — pôdorysný plán
  - `PROFIL_REZ` — pozdĺžny rez (vzdialenosť × výška), posunutý vedľa plánu, aby sa nekrížili
  - `SKOKY` — body odrazu a dopadu skokov s textovým popiskom (vrátane EFH)
  - Toto je zjednodušená verzia strojových súborov, ktoré Lab2Dirt spomína (DXF/LandXML pre vytyčovanie) — obsahuje len ENTITIES sekciu bez plnej TABLES/LAYER definície, čo funguje vo väčšine CAD/GIS softvéru (AutoCAD, QCAD, QGIS), ale nie je to plnohodnotný LandXML alignment

## Nasadenie (rovnaký postup ako pri Pivečku/Zošívačke)

1. **D1 databáza**
   ```
   npx wrangler d1 create trailinzinier-db
   npx wrangler d1 execute trailinzinier-db --file=./schema.sql --remote
   ```
   Skopíruj `database_id` z výstupu do `wrangler.toml`.

2. **GitHub**
   Push celého priečinka do repa, pripoj repo v Cloudflare dashboarde (Workers & Pages → Create → Connect to Git), build command prázdny, `main = worker.js` sa nasadí priamo.

3. **D1 binding v dashboarde**
   Ak nejdeš cez `wrangler.toml` (Git deploy niekedy ignoruje binding config), priprav binding manuálne: Worker → Settings → Bindings → D1 database → `DB` → `trailinzinier-db`.

## Presnosť LIDAR dát (odporúčanie)

Open-Meteo Elevation API má cca 90 m rozlíšenie — dosť na orientačný profil, ale nie na presné cut/fill výpočty pri budovaní. Pre presnosť na úrovni Lab2Dirt (LIDAR) odporúčam prepojiť na **Freemap DMR5 tiles**, ktoré už používaš v Pivečku/KOPÁČ — stačí nahradiť funkciu `fetchElevations()` vo `worker.js` za query do DMR5 rastra namiesto Open-Meteo volania. Rozhranie (vstup `points`, výstup pole výšok v metroch) zostáva rovnaké, takže zvyšok appky sa nemusí meniť.

## Roadmap ďalších fáz (zatiaľ nezapojené)

- **Machine files export** — GPX (jednoduché), DXF/LandXML (pre strojové vytyčovanie) — pridal by som ako `/api/export/gpx` a `/api/export/dxf` endpoint
- **Permit-ready dokumentácia (PDF)** — auto-generovaný súhrn projektu (dĺžka, objemy, sklon, drenážne body) ako PDF na stiahnutie
- **Hydrologická analýza vyššej úrovne** — flow accumulation z DMR5 rastra (kade reálne steká voda naprieč trailom, nie len pozdĺž), podobne ako VÚPOP/SAŽP vrstvy, čo už používaš v Pivečku

Daj vedieť, ktorú z týchto chceš ako ďalšiu — každá je samostatný, oddelený kus práce.
