#!/usr/bin/env node
/**
 * Builds the compact, full-Ukraine settlements catalog (`public/data/ua-settlements.json`)
 * from official Ministry of Development KATOTTG data + OpenStreetMap centroid geometry
 * (`alexbabintsev/ua-geo` katottg.csv) enriched with GeoNames Ukraine (`UA.txt`)
 * coordinates, Russian alternate names, and population weights.
 *
 * Re-runnable anytime to refresh the dataset:
 *   node scripts/build-ua-settlements.mjs
 *
 * Uses cached files in `/tmp/katottg.csv` and `/tmp/geonames_ua/UA.txt` when present,
 * or downloads fresh copies automatically if `--download` is passed or files are absent.
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const KATOTTG_URL =
  "https://github.com/alexbabintsev/ua-geo/releases/download/v0.1.0/katottg.csv";
const GEONAMES_URL = "https://download.geonames.org/export/dump/UA.zip";
const TMP_KATOTTG = "/tmp/katottg.csv";
const TMP_GEONAMES_ZIP = "/tmp/UA.zip";
const TMP_GEONAMES_TXT = "/tmp/geonames_ua/UA.txt";
const OUT_FILE = path.resolve(process.cwd(), "public/data/ua-settlements.json");

const forceDownload = process.argv.includes("--download");

if (forceDownload || !fs.existsSync(TMP_KATOTTG)) {
  console.log("Downloading KATOTTG + OSM centroids...");
  execSync(`curl -sL "${KATOTTG_URL}" -o "${TMP_KATOTTG}"`, { stdio: "inherit" });
}
if (forceDownload || !fs.existsSync(TMP_GEONAMES_TXT)) {
  console.log("Downloading GeoNames Ukraine...");
  execSync(
    `curl -sL "${GEONAMES_URL}" -o "${TMP_GEONAMES_ZIP}" && unzip -oq "${TMP_GEONAMES_ZIP}" -d /tmp/geonames_ua`,
    { stdio: "inherit" },
  );
}

// Mapping from KATOTTG level-1 region_code -> ROVELA stable region ID (preserving existing 17 IDs + adding all 8 missing oblasts)
const REGION_CODE_MAP = {
  UA01000000000013043: { id: "cri", name: "АР Крим", nameRu: "АР Крым" },
  UA85000000000065278: { id: "cri", name: "АР Крим", nameRu: "АР Крым" },
  UA05000000000010236: { id: "vin", name: "Вінницька", nameRu: "Винницкая" },
  UA07000000000024379: { id: "vol", name: "Волинська", nameRu: "Волынская" },
  UA12000000000090473: { id: "dni", name: "Дніпропетровська", nameRu: "Днепропетровская" },
  UA14000000000091971: { id: "don", name: "Донецька", nameRu: "Донецкая" },
  UA18000000000041385: { id: "zhy", name: "Житомирська", nameRu: "Житомирская" },
  UA21000000000011690: { id: "zak", name: "Закарпатська", nameRu: "Закарпатская" },
  UA23000000000064947: { id: "zap", name: "Запорізька", nameRu: "Запорожская" },
  UA26000000000069363: { id: "if", name: "Івано-Франківська", nameRu: "Ивано-Франковская" },
  UA32000000000030281: { id: "kyiv", name: "Київська", nameRu: "Киевская" },
  UA80000000000093317: { id: "kyiv", name: "Київська", nameRu: "Киевская" },
  UA35000000000016081: { id: "kir", name: "Кіровоградська", nameRu: "Кировоградская" },
  UA44000000000018893: { id: "luh", name: "Луганська", nameRu: "Луганская" },
  UA46000000000026241: { id: "lviv", name: "Львівська", nameRu: "Львовская" },
  UA48000000000039575: { id: "myk", name: "Миколаївська", nameRu: "Николаевская" },
  UA51000000000030770: { id: "odesa", name: "Одеська", nameRu: "Одесская" },
  UA53000000000028050: { id: "pol", name: "Полтавська", nameRu: "Полтавская" },
  UA56000000000066151: { id: "riv", name: "Рівненська", nameRu: "Ровенская" },
  UA59000000000057109: { id: "sum", name: "Сумська", nameRu: "Сумская" },
  UA61000000000060328: { id: "ter", name: "Тернопільська", nameRu: "Тернопольская" },
  UA63000000000041885: { id: "kha", name: "Харківська", nameRu: "Харьковская" },
  UA65000000000030969: { id: "khe", name: "Херсонська", nameRu: "Херсонская" },
  UA68000000000099709: { id: "khm", name: "Хмельницька", nameRu: "Хмельницкая" },
  UA71000000000010357: { id: "chk", name: "Черкаська", nameRu: "Черкасская" },
  UA73000000000044923: { id: "chv", name: "Чернівецька", nameRu: "Черновицкая" },
  UA74000000000025378: { id: "chn", name: "Чернігівська", nameRu: "Черниговская" },
};

function parseCsvLine(line) {
  const cols = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === "," && !inQ) {
      cols.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols;
}

function normBasic(s) {
  return s
    .toLowerCase()
    .replace(/['ʼ’`]/g, "")
    .replace(/ё/g, "е")
    .replace(/ї/g, "і")
    .replace(/є/g, "е")
    .replace(/ґ/g, "г")
    .replace(/\s+/g, " ")
    .trim();
}

function distKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 1. Parse GeoNames Ukraine populated places (`feature_class === 'P'`)
const geoLines = fs.readFileSync(TMP_GEONAMES_TXT, "utf8").split(/\r?\n/);
const geoByName = new Map();
for (const line of geoLines) {
  if (!line) continue;
  const cols = line.split("\t");
  if (cols[6] !== "P") continue;
  const lat = Number(cols[4]);
  const lng = Number(cols[5]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
  const pop = Number(cols[14]) || 0;
  const altRaw = (cols[3] || "").split(",").map((x) => x.trim()).filter(Boolean);
  const cyrillicAlts = altRaw.filter((x) => /^[А-Яа-яЁёІіЇїЄєҐґ\s'-]{2,45}$/.test(x));
  const entry = { lat, lng, pop, name: cols[1], cyrillicAlts };
  const keys = new Set([normBasic(cols[1]), ...cyrillicAlts.map(normBasic)]);
  for (const k of keys) {
    if (!k) continue;
    let bucket = geoByName.get(k);
    if (!bucket) {
      bucket = [];
      geoByName.set(k, bucket);
    }
    bucket.push(entry);
  }
}

// 2. Parse KATOTTG CSV
const csvLines = fs.readFileSync(TMP_KATOTTG, "utf8").split(/\r?\n/).filter(Boolean);
const header = parseCsvLine(csvLines[0]);
const idx = Object.fromEntries(header.map((h, i) => [h, i]));

const rows = [];
const byCode = new Map();
for (let i = 1; i < csvLines.length; i++) {
  const c = parseCsvLine(csvLines[i]);
  const r = {
    code: c[idx.code] || "",
    name: c[idx.name] || "",
    fullName: c[idx.full_name] || "",
    level: Number(c[idx.level] || 0),
    category: c[idx.category] || "",
    categoryName: c[idx.category_name] || "",
    parentCode: c[idx.parent_code] || "",
    regionCode: c[idx.region_code] || "",
    raionCode: c[idx.raion_code] || "",
    hromadaCode: c[idx.hromada_code] || "",
    lat: c[idx.lat] ? Number(c[idx.lat]) : NaN,
    lon: c[idx.lon] ? Number(c[idx.lon]) : NaN,
  };
  rows.push(r);
  byCode.set(r.code, r);
}

// Build region dictionary
const regionById = new Map();
for (const r of rows) {
  if (r.level !== 1) continue;
  const mapped = REGION_CODE_MAP[r.code];
  if (!mapped) continue;
  if (!regionById.has(mapped.id)) {
    regionById.set(mapped.id, {
      id: mapped.id,
      code: r.code,
      name: mapped.name,
      nameRu: mapped.nameRu,
      lat: Number(r.lat.toFixed(4)),
      lng: Number(r.lon.toFixed(4)),
    });
  }
}
const regions = Array.from(regionById.values()).sort((a, b) => a.name.localeCompare(b.name, "uk"));
const regionIndexById = new Map(regions.map((r, i) => [r.id, i]));

// Compute fallback centroids for every hromada & raion from their children that have coordinates
const hromadaAcc = new Map();
const raionAcc = new Map();
for (const r of rows) {
  if (!Number.isFinite(r.lat) || !Number.isFinite(r.lon)) continue;
  if (r.hromadaCode) {
    const a = hromadaAcc.get(r.hromadaCode) || { lat: 0, lon: 0, n: 0 };
    a.lat += r.lat;
    a.lon += r.lon;
    a.n++;
    hromadaAcc.set(r.hromadaCode, a);
  }
  if (r.raionCode) {
    const a = raionAcc.get(r.raionCode) || { lat: 0, lon: 0, n: 0 };
    a.lat += r.lat;
    a.lon += r.lon;
    a.n++;
    raionAcc.set(r.raionCode, a);
  }
}

// Build compact string dictionaries for raions & hromadas
const raionList = [""]; // 0 = none (e.g. Kyiv / Sevastopol special status)
const raionIdxMap = new Map([["", 0]]);
function getRaionIdx(name) {
  const clean = (name || "").trim();
  if (!clean) return 0;
  let i = raionIdxMap.get(clean);
  if (i === undefined) {
    i = raionList.length;
    raionList.push(clean);
    raionIdxMap.set(clean, i);
  }
  return i;
}

const hromadaList = [""]; // 0 = none
const hromadaIdxMap = new Map([["", 0]]);
function getHromadaIdx(name) {
  const clean = (name || "").trim();
  if (!clean) return 0;
  let i = hromadaIdxMap.get(clean);
  if (i === undefined) {
    i = hromadaList.length;
    hromadaList.push(clean);
    hromadaIdxMap.set(clean, i);
  }
  return i;
}

// Settlement type codes: 0 = місто (K/M), 1 = селище (X/T), 2 = село (C), 3 = курорт / туристична локація (R)
function typeCode(cat) {
  if (cat === "K" || cat === "M") return 0;
  if (cat === "X" || cat === "T") return 1;
  if (cat === "C") return 2;
  return 3;
}

// Pick Russian/alternate Cyrillic name from GeoNames if it's meaningfully different from Ukrainian
function findGeoMatch(name, lat, lng, regionLat, regionLng) {
  const candidates = geoByName.get(normBasic(name));
  if (!candidates || candidates.length === 0) return null;
  let best = null;
  let bestDist = Infinity;
  const refLat = Number.isFinite(lat) ? lat : regionLat;
  const refLng = Number.isFinite(lng) ? lng : regionLng;
  const maxDist = Number.isFinite(lat) ? 15 : 160;
  for (const c of candidates) {
    const d = distKm(refLat, refLng, c.lat, c.lng);
    if (d < bestDist && d <= maxDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

function extractRuAlias(ukName, geoMatch) {
  if (!geoMatch) return "";
  const ukNorm = normBasic(ukName);
  // Prefer a Russian-looking Cyrillic variant (contains ы/э/ё/ъ or ends differently from Ukrainian)
  for (const alt of geoMatch.cyrillicAlts) {
    if (alt.toLowerCase() === ukName.toLowerCase()) continue;
    // Skip strings with Ukrainian-specific letters if they're just old spellings
    if (/[іїєґІЇЄҐ]/.test(alt)) continue;
    if (normBasic(alt) !== ukNorm || /[ыэёъЫЭЁЪ]/.test(alt)) {
      return alt;
    }
  }
  return "";
}

// Explicit high-value Russian/tourist aliases for key cities & resorts
const EXTRA_ALIASES = new Map([
  ["Київ", "Киев"],
  ["Львів", "Львов"],
  ["Одеса", "Одесса"],
  ["Харків", "Харьков"],
  ["Дніпро", "Днепр,Днепропетровск"],
  ["Запоріжжя", "Запорожье"],
  ["Миколаїв", "Николаев"],
  ["Чернівці", "Черновцы"],
  ["Рівне", "Ровно"],
  ["Івано-Франківськ", "Ивано-Франковск"],
  ["Чернігів", "Чернигов"],
  ["Вінниця", "Винница"],
  ["Тернопіль", "Тернополь"],
  ["Хмельницький", "Хмельницкий"],
  ["Кам'янець-Подільський", "Каменец-Подольский"],
  ["Кропивницький", "Кропивницкий,Кировоград"],
  ["Татарів", "Татаров"],
  ["Криворівня", "Криворивня"],
  ["Шешори", "Шешоры"],
  ["Поляниця", "Поляница"],
  ["Славське", "Славское,Славсько"],
  ["Мигове", "Мигово"],
  ["Пилипець", "Пилипец"],
  ["Ізки", "Изки"],
  ["Світязь", "Свитязь"],
  ["Шацьк", "Шацк"],
  ["Затока", "Затока"],
  ["Коблеве", "Коблево"],
  ["Яремче", "Яремча"],
  ["Трускавець", "Трускавец"],
  ["Східниця", "Сходница"],
  ["Моршин", "Моршин"],
  ["Косів", "Косов"],
  ["Вилкове", "Вилково"],
  ["Чорноморськ", "Черноморск,Ильичевск"],
]);

let fromKatottg = 0;
let fromGeonames = 0;
let fromCentroid = 0;
const settlements = [];

for (const r of rows) {
  if (!["K", "M", "X", "T", "C"].includes(r.category)) continue;
  const regMap = REGION_CODE_MAP[r.regionCode];
  if (!regMap) continue;
  const regionIdx = regionIndexById.get(regMap.id);
  const reg = regions[regionIdx];

  const raionRow = r.raionCode ? byCode.get(r.raionCode) : null;
  const hromadaRow = r.hromadaCode ? byCode.get(r.hromadaCode) : null;

  const raionIdx = getRaionIdx(raionRow ? raionRow.name : "");
  const hromadaIdx = getHromadaIdx(hromadaRow ? hromadaRow.name : "");

  let lat = r.lat;
  let lng = r.lon;
  const geoMatch = findGeoMatch(r.name, lat, lng, reg.lat, reg.lng);

  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    fromKatottg++;
  } else if (geoMatch) {
    lat = geoMatch.lat;
    lng = geoMatch.lng;
    fromGeonames++;
  } else {
    const hAcc = r.hromadaCode ? hromadaAcc.get(r.hromadaCode) : null;
    const raAcc = r.raionCode ? raionAcc.get(r.raionCode) : null;
    if (hAcc && hAcc.n > 0) {
      lat = hAcc.lat / hAcc.n;
      lng = hAcc.lon / hAcc.n;
    } else if (raAcc && raAcc.n > 0) {
      lat = raAcc.lat / raAcc.n;
      lng = raAcc.lon / raAcc.n;
    } else {
      lat = reg.lat;
      lng = reg.lng;
    }
    fromCentroid++;
  }

  const ruParts = new Set();
  const explicit = EXTRA_ALIASES.get(r.name);
  if (explicit) {
    for (const p of explicit.split(",")) ruParts.add(p.trim());
  }
  const autoRu = extractRuAlias(r.name, geoMatch);
  if (autoRu) ruParts.add(autoRu);

  const pop = geoMatch ? geoMatch.pop : 0;
  // Compact tuple: [code, name, typeIdx, regionIdx, raionIdx, hromadaIdx, lat, lng, pop?, alias?]
  const tuple = [
    r.code,
    r.name,
    typeCode(r.category),
    regionIdx,
    raionIdx,
    hromadaIdx,
    Number(lat.toFixed(4)),
    Number(lng.toFixed(4)),
  ];
  const aliasStr = Array.from(ruParts).join(",");
  if (pop > 0 || aliasStr) {
    tuple.push(pop);
    if (aliasStr) tuple.push(aliasStr);
  }
  settlements.push(tuple);
}

// Add renowned Ukrainian tourist resorts / recreational localities that are not separate KATOTTG codes
const TOURIST_RESORTS = [
  {
    code: "ROVELA-RESORT-BUKOVEL",
    name: "Буковель",
    regionId: "if",
    raion: "Надвірнянський",
    hromada: "Поляницька",
    lat: 48.3596,
    lng: 24.4139,
    pop: 15000,
    alias: "Bukovel,Поляниця Буковель",
  },
  {
    code: "ROVELA-RESORT-DRAGOBRAT",
    name: "Драгобрат",
    regionId: "zak",
    raion: "Рахівський",
    hromada: "Ясінянська",
    lat: 48.2481,
    lng: 24.2442,
    pop: 8000,
    alias: "Dragobrat,Drahobrat",
  },
  {
    code: "ROVELA-RESORT-BAKOTA",
    name: "Бакота",
    regionId: "khm",
    raion: "Кам'янець-Подільський",
    hromada: "Староушицька",
    lat: 48.5856,
    lng: 26.9986,
    pop: 7000,
    alias: "Bakota",
  },
  {
    code: "ROVELA-RESORT-SHATSKI-OZERA",
    name: "Шацькі озера",
    regionId: "vol",
    raion: "Ковельський",
    hromada: "Шацька",
    lat: 51.497,
    lng: 23.861,
    pop: 7000,
    alias: "Шацкие озера,Shatski ozera",
  },
  {
    code: "ROVELA-RESORT-PLAY",
    name: "Плай",
    regionId: "lviv",
    raion: "Стрийський",
    hromada: "Козівська",
    lat: 48.9022,
    lng: 23.2974,
    pop: 4000,
    alias: "Play,Плав'є Плай",
  },
  {
    code: "ROVELA-RESORT-KRASIYA",
    name: "Красія",
    regionId: "zak",
    raion: "Ужгородський",
    hromada: "Костринська",
    lat: 48.9381,
    lng: 22.6908,
    pop: 4000,
    alias: "Красия,Krasiya",
  },
  {
    code: "ROVELA-RESORT-ARABAT",
    name: "Арабатська Стрілка",
    regionId: "khe",
    raion: "Генічеський",
    hromada: "Генічеська",
    lat: 46.0211,
    lng: 34.8439,
    pop: 5000,
    alias: "Арабатская Стрелка,Arabat Spit",
  },
  {
    code: "ROVELA-RESORT-KINBURN",
    name: "Кінбурнська коса",
    regionId: "myk",
    raion: "Миколаївський",
    hromada: "Очаківська",
    lat: 46.5444,
    lng: 31.5297,
    pop: 3000,
    alias: "Кинбурнская коса,Kinburn",
  },
];

for (const t of TOURIST_RESORTS) {
  const regionIdx = regionIndexById.get(t.regionId);
  if (regionIdx === undefined) continue;
  settlements.push([
    t.code,
    t.name,
    3,
    regionIdx,
    getRaionIdx(t.raion),
    getHromadaIdx(t.hromada),
    t.lat,
    t.lng,
    t.pop,
    t.alias,
  ]);
}

const output = {
  version: 1,
  generatedAt: new Date().toISOString(),
  sources: [
    "КАТОТТГ (Міністерство розвитку громад, територій та інфраструктури України) + OpenStreetMap (alexbabintsev/ua-geo v0.1.0)",
    "GeoNames Ukraine (download.geonames.org/export/dump/UA.zip)",
    "ROVELA tourist localities supplement",
  ],
  stats: {
    totalSettlements: settlements.length,
    regions: regions.length,
    raions: raionList.length - 1,
    hromadas: hromadaList.length - 1,
    coordinatesFromKatottgOsm: fromKatottg,
    coordinatesFromGeonames: fromGeonames,
    coordinatesFromHromadaCentroid: fromCentroid,
    touristResortsAdded: TOURIST_RESORTS.length,
    allHaveCoordinates: settlements.every(
      (s) => Number.isFinite(s[6]) && Number.isFinite(s[7]) && s[6] > 44 && s[6] < 53 && s[7] > 22 && s[7] < 41,
    ),
  },
  types: ["місто", "селище", "село", "курорт"],
  regions,
  raions: raionList,
  hromadas: hromadaList,
  s: settlements,
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(output), "utf8");
const sizeBytes = fs.statSync(OUT_FILE).size;
console.log("Generated:", OUT_FILE);
console.log("Size:", (sizeBytes / 1024 / 1024).toFixed(2), "MB");
console.log("Stats:", JSON.stringify(output.stats, null, 2));
