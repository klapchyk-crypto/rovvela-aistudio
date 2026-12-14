import { resolvePublicAssetUrl } from "@/lib/site-config";

export type SettlementType = "місто" | "селище" | "село" | "курорт";

export interface GeoRegion {
  id: string;
  code: string;
  name: string;
  nameRu: string;
  lat: number;
  lng: number;
}

export interface GeoSettlement {
  code: string;
  name: string;
  type: SettlementType;
  regionId: string;
  regionName: string;
  raion: string;
  hromada: string;
  lat: number;
  lng: number;
  pop: number;
  aliases: string[];
}

export interface GeoCatalogStats {
  totalSettlements: number;
  regions: number;
  raions: number;
  hromadas: number;
  coordinatesFromKatottgOsm: number;
  coordinatesFromGeonames: number;
  coordinatesFromHromadaCentroid: number;
  touristResortsAdded: number;
  allHaveCoordinates: boolean;
}

export interface GeoCatalogPayload {
  version: number;
  generatedAt: string;
  sources: string[];
  stats: GeoCatalogStats;
  types: SettlementType[];
  regions: GeoRegion[];
  raions: string[];
  hromadas: string[];
  /** Compact tuple: [code, name, typeIdx, regionIdx, raionIdx, hromadaIdx, lat, lng, pop?, alias?] */
  s: Array<[string, string, number, number, number, number, number, number, number?, string?]>;
}

export interface GeoSearchItem {
  kind: "settlement" | "region";
  code: string;
  name: string;
  subtitle: string;
  type?: SettlementType;
  regionId: string;
  regionName: string;
  raion: string;
  hromada: string;
  lat: number;
  lng: number;
  score: number;
  settlement?: GeoSettlement;
}

export interface NearbySettlement {
  settlement: GeoSettlement;
  distanceKm: number;
}

/** All 25 Ukrainian regions (stable IDs backward-compatible with existing ROVELA Supabase listings). */
export const CANONICAL_UKRAINE_REGIONS: GeoRegion[] = [
  { id: "cri", code: "UA01000000000013043", name: "АР Крим", nameRu: "АР Крым", lat: 45.2106, lng: 34.4178 },
  { id: "vin", code: "UA05000000000010236", name: "Вінницька", nameRu: "Винницкая", lat: 48.9773, lng: 28.5386 },
  { id: "vol", code: "UA07000000000024379", name: "Волинська", nameRu: "Волынская", lat: 51.1282, lng: 24.9364 },
  { id: "dni", code: "UA12000000000090473", name: "Дніпропетровська", nameRu: "Днепропетровская", lat: 48.3244, lng: 35.1656 },
  { id: "don", code: "UA14000000000091971", name: "Донецька", nameRu: "Донецкая", lat: 47.9607, lng: 37.8344 },
  { id: "zhy", code: "UA18000000000041385", name: "Житомирська", nameRu: "Житомирская", lat: 50.6323, lng: 28.3329 },
  { id: "zak", code: "UA21000000000011690", name: "Закарпатська", nameRu: "Закарпатская", lat: 48.4972, lng: 23.0351 },
  { id: "zap", code: "UA23000000000064947", name: "Запорізька", nameRu: "Запорожская", lat: 47.1457, lng: 35.7376 },
  { id: "if", code: "UA26000000000069363", name: "Івано-Франківська", nameRu: "Ивано-Франковская", lat: 48.6359, lng: 24.6904 },
  { id: "kyiv", code: "UA32000000000030281", name: "Київська", nameRu: "Киевская", lat: 50.3552, lng: 31.428 },
  { id: "kir", code: "UA35000000000016081", name: "Кіровоградська", nameRu: "Кировоградская", lat: 48.4969, lng: 31.8662 },
  { id: "luh", code: "UA44000000000018893", name: "Луганська", nameRu: "Луганская", lat: 48.9567, lng: 38.8903 },
  { id: "lviv", code: "UA46000000000026241", name: "Львівська", nameRu: "Львовская", lat: 49.6842, lng: 23.8965 },
  { id: "myk", code: "UA48000000000039575", name: "Миколаївська", nameRu: "Николаевская", lat: 47.2883, lng: 32.05 },
  { id: "odesa", code: "UA51000000000030770", name: "Одеська", nameRu: "Одесская", lat: 46.6433, lng: 30.5679 },
  { id: "pol", code: "UA53000000000028050", name: "Полтавська", nameRu: "Полтавская", lat: 49.6384, lng: 34.076 },
  { id: "riv", code: "UA56000000000066151", name: "Рівненська", nameRu: "Ровенская", lat: 50.9772, lng: 26.6489 },
  { id: "sum", code: "UA59000000000057109", name: "Сумська", nameRu: "Сумская", lat: 51.2385, lng: 33.6752 },
  { id: "ter", code: "UA61000000000060328", name: "Тернопільська", nameRu: "Тернопольская", lat: 49.3872, lng: 25.5233 },
  { id: "kha", code: "UA63000000000041885", name: "Харківська", nameRu: "Харьковская", lat: 49.4954, lng: 36.663 },
  { id: "khe", code: "UA65000000000030969", name: "Херсонська", nameRu: "Херсонская", lat: 46.6784, lng: 33.3554 },
  { id: "khm", code: "UA68000000000099709", name: "Хмельницька", nameRu: "Хмельницкая", lat: 49.5229, lng: 26.9484 },
  { id: "chk", code: "UA71000000000010357", name: "Черкаська", nameRu: "Черкасская", lat: 49.3403, lng: 31.6103 },
  { id: "chv", code: "UA73000000000044923", name: "Чернівецька", nameRu: "Черновицкая", lat: 48.2004, lng: 25.7766 },
  { id: "chn", code: "UA74000000000025378", name: "Чернігівська", nameRu: "Черниговская", lat: 51.3622, lng: 31.8362 },
];

const CYR_TO_LAT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "h", ґ: "h", д: "d", е: "e", є: "e", ё: "e", э: "e",
  ж: "z", з: "z", и: "i", і: "i", ї: "i", й: "i", ы: "i", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c",
  ч: "c", ш: "s", щ: "sc", ю: "u", я: "a", ь: "", ъ: "",
};

/**
 * Strips diacritics, apostrophes, punctuation and normalizes whitespace.
 */
export function normalizeText(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['ʼ’`"«»().,/\\]+/g, " ")
    .replace(/[-–—]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Phonetic Cyrillic fold uniting Ukrainian & Russian spellings:
 *  - и/і/ї/й/ы -> і
 *  - е/є/ё/э -> е
 *  - г/ґ -> г
 *  - removes ь/ъ and collapses doubled consonants (Одесса -> одеса)
 *  - folds Russian -ов/-ев endings to -ів (Татаров -> татарів, Киев -> київ, Львов -> львів)
 *  - folds -цк/-ск to -цьк/-ськ equivalent without soft sign
 */
export function foldCyrillic(input: string): string {
  const base = normalizeText(input)
    .replace(/[ьъ]/g, "")
    .replace(/[їийы]/g, "і")
    .replace(/[єёэ]/g, "е")
    .replace(/ґ/g, "г")
    .replace(/([бвгджзклмнпрстфхцчшщ])\1+/g, "$1")
    // Normalize common Ukrainian/Russian inflection endings inside tokens
    .replace(/(^|\s)([а-яії]+)ов(?=\s|$)/g, "$1$2ів")
    .replace(/(^|\s)([а-яії]+)ев(?=\s|$)/g, "$1$2ів")
    .replace(/(^|\s)([а-яії]+)іца(?=\s|$)/g, "$1$2іця")
    .replace(/(^|\s)([а-яії]+)іца(?=\s|$)/g, "$1$2іця")
    .replace(/(^|\s)([а-яії]+)ое(?=\s|$)/g, "$1$2е")
    .replace(/(^|\s)([а-яії]+)ая(?=\s|$)/g, "$1$2а")
    .replace(/(^|\s)([а-яії]+)скій(?=\s|$)/g, "$1$2скі")
    .replace(/(^|\s)([а-яії]+)скії(?=\s|$)/g, "$1$2скі");
  return base;
}

/**
 * Canonical ASCII Latin fold so both Ukrainian/Russian Cyrillic and arbitrary Latin
 * transliterations ("Kosmach", "Tatariv", "Tatarov", "Bukovel", "Vorokhta", "Kryvorivnia")
 * map onto the same phonetic key.
 */
export function toLatinFolded(input: string): string {
  const clean = normalizeText(input);
  let out = "";
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    out += CYR_TO_LAT[ch] ?? ch;
  }
  return out
    .replace(/shch|sch|szcz/g, "sc")
    .replace(/kh|ch|zh|sh|ts|tz/g, (m) => {
      if (m === "kh") return "h";
      if (m === "ch") return "c";
      if (m === "zh") return "z";
      if (m === "sh") return "s";
      return "c";
    })
    .replace(/y([aeiuo])/g, "$1")
    .replace(/j([aeiuo])/g, "$1")
    .replace(/i([aeuo])/g, "$1")
    .replace(/y|j/g, "i")
    .replace(/w/g, "v")
    .replace(/g/g, "h")
    .replace(/q/g, "k")
    .replace(/([a-z])\1+/g, "$1")
    .replace(/(^|\s)([a-z]+)[oe]v(?=\s|$)/g, "$1$2iv")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fast bounded Damerau-Levenshtein distance (returns maxDist + 1 immediately when exceeded).
 */
export function boundedEditDistance(a: string, b: string, maxDist: number): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  if (la === 0) return lb <= maxDist ? lb : maxDist + 1;
  if (lb === 0) return la <= maxDist ? la : maxDist + 1;

  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i]![0] = i;
  for (let j = 0; j <= lb; j++) dp[0]![j] = j;

  for (let i = 1; i <= la; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost,
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, dp[i - 2]![j - 2]! + 1);
      }
      dp[i]![j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[la]![lb]!;
}

/** Exact Haversine distance between two WGS84 coordinates in kilometers. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function settlementShortType(type: SettlementType): string {
  switch (type) {
    case "місто":
      return "м.";
    case "селище":
      return "с-ще";
    case "село":
      return "с.";
    case "курорт":
      return "курорт";
  }
}

export function formatSettlementSubtitle(s: Pick<GeoSettlement, "hromada" | "raion" | "regionName">): string {
  const parts: string[] = [];
  if (s.hromada) parts.push(`${s.hromada} громада`);
  if (s.raion) parts.push(`${s.raion} р-н`);
  if (s.regionName) {
    parts.push(s.regionName.startsWith("АР") ? s.regionName : `${s.regionName} обл.`);
  }
  return parts.join(", ");
}

interface IndexedSettlement {
  s: GeoSettlement;
  nameNorm: string;
  nameFold: string;
  nameLat: string;
  aliasFolds: string[];
  aliasLats: string[];
  metaFold: string;
  metaLat: string;
  typeRank: number;
}

interface IndexedRegion {
  r: GeoRegion;
  folds: string[];
  lats: string[];
}

export interface UkraineGeoIndex {
  payload: GeoCatalogPayload;
  stats: GeoCatalogStats;
  sources: string[];
  regions: GeoRegion[];
  settlements: GeoSettlement[];
  byCode: Map<string, GeoSettlement>;
  indexed: IndexedSettlement[];
  indexedRegions: IndexedRegion[];
}

function buildIndex(payload: GeoCatalogPayload): UkraineGeoIndex {
  const settlements: GeoSettlement[] = new Array(payload.s.length);
  const indexed: IndexedSettlement[] = new Array(payload.s.length);
  const byCode = new Map<string, GeoSettlement>();

  for (let i = 0; i < payload.s.length; i++) {
    const t = payload.s[i]!;
    const reg = payload.regions[t[3]] ?? CANONICAL_UKRAINE_REGIONS[0]!;
    const raion = payload.raions[t[4]] ?? "";
    const hromada = payload.hromadas[t[5]] ?? "";
    const type = payload.types[t[2]] ?? "село";
    const pop = t[8] ?? 0;
    const aliases = t[9] ? t[9].split(",").map((x) => x.trim()).filter(Boolean) : [];

    const s: GeoSettlement = {
      code: t[0],
      name: t[1],
      type,
      regionId: reg.id,
      regionName: reg.name,
      raion,
      hromada,
      lat: t[6],
      lng: t[7],
      pop,
      aliases,
    };
    settlements[i] = s;
    byCode.set(s.code, s);

    const nameNorm = normalizeText(s.name);
    const nameFold = foldCyrillic(s.name);
    const nameLat = toLatinFolded(s.name);
    const aliasFolds = aliases.map(foldCyrillic);
    const aliasLats = aliases.map(toLatinFolded);
    const metaText = `${hromada} ${raion} ${reg.name} ${reg.nameRu}`;
    const metaFold = foldCyrillic(metaText);
    const metaLat = toLatinFolded(metaText);
    const typeRank = type === "курорт" ? 4 : type === "місто" ? 3 : type === "селище" ? 2 : 1;

    indexed[i] = {
      s,
      nameNorm,
      nameFold,
      nameLat,
      aliasFolds,
      aliasLats,
      metaFold,
      metaLat,
      typeRank,
    };
  }

  const indexedRegions: IndexedRegion[] = payload.regions.map((r) => {
    const extra: string[] = [r.name, r.nameRu, `${r.name} область`, `${r.nameRu} область`];
    if (r.id === "zak") extra.push("Закарпаття", "Закарпатье", "Transcarpathia");
    if (r.id === "if") extra.push("Прикарпаття", "Прикарпатье", "Карпати", "Карпаты");
    if (r.id === "cri") extra.push("Крим", "Крым", "Crimea");
    return {
      r,
      folds: extra.map(foldCyrillic),
      lats: extra.map(toLatinFolded),
    };
  });

  return {
    payload,
    stats: payload.stats,
    sources: payload.sources,
    regions: payload.regions,
    settlements,
    byCode,
    indexed,
    indexedRegions,
  };
}

let cachedIndex: UkraineGeoIndex | null = null;
let loadingPromise: Promise<UkraineGeoIndex> | null = null;

export function getLoadedUkraineGeo(): UkraineGeoIndex | null {
  return cachedIndex;
}

export async function loadUkraineGeoCatalog(): Promise<UkraineGeoIndex> {
  if (cachedIndex) return cachedIndex;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    let payload: GeoCatalogPayload;
    if (import.meta.env.SSR || import.meta.env.MODE === "test" || typeof window === "undefined") {
      // Server / Vitest / SSR: load directly from public/data/ua-settlements.json without HTTP
      const [{ readFile }, pathMod] = await Promise.all([
        import(/* @vite-ignore */ "node:fs/promises"),
        import(/* @vite-ignore */ "node:path"),
      ]);
      const candidates = [
        pathMod.resolve(process.cwd(), "public/data/ua-settlements.json"),
        pathMod.resolve(process.cwd(), ".output/public/data/ua-settlements.json"),
      ];
      let raw: string | null = null;
      for (const p of candidates) {
        try {
          raw = await readFile(p, "utf8");
          break;
        } catch {
          // try next path
        }
      }
      if (!raw) {
        throw new Error("Не вдалося завантажити базу населених пунктів України (ua-settlements.json)");
      }
      payload = JSON.parse(raw) as GeoCatalogPayload;
    } else {
      const res = await fetch(resolvePublicAssetUrl("data/ua-settlements.json"), {
        cache: "force-cache",
      });
      if (!res.ok) {
        throw new Error(`Помилка завантаження довідника населених пунктів (${res.status})`);
      }
      payload = (await res.json()) as GeoCatalogPayload;
    }
    cachedIndex = buildIndex(payload);
    return cachedIndex;
  })().catch((err) => {
    loadingPromise = null;
    throw err;
  });

  return loadingPromise;
}

export interface SearchLocationsOptions {
  regionId?: string | undefined;
  limit?: number | undefined;
  includeRegions?: boolean | undefined;
  disabledRegions?: string[] | undefined;
}

const POPULAR_CODES = [
  "UA80000000000093317", // Київ
  "UA46060250010015970", // Львів
  "ROVELA-RESORT-BUKOVEL", // Буковель
  "UA26100150010017121", // Яремче
  "UA26080110010075290", // Космач (Косівський р-н)
  "UA51100270010076757", // Одеса
  "UA07060350150085686", // Світязь
  "UA26020030010070323", // Верховина
];

function stripAdminNoise(raw: string): string {
  return raw
    .replace(
      /(^|\s)(область|обл|район|р-н|громада|тг|місто|селище|село|смт|с-ще|курорт|м|с)(?=\s|$)/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Searches all ~29,711 settlements + 25 regions of Ukraine with support for:
 *  - Ukrainian, Russian, Latin transliteration
 *  - Partial prefixes & substrings
 *  - Typo tolerance (Damerau-Levenshtein) & diacritic-free input
 *  - Multi-word queries combining settlement + hromada / raion / oblast
 */
export function searchUkraineLocations(
  index: UkraineGeoIndex,
  rawQuery: string,
  options: SearchLocationsOptions = {},
): GeoSearchItem[] {
  const limit = Math.max(1, Math.min(50, options.limit ?? 10));
  const disabledSet = new Set(options.disabledRegions ?? []);
  const regionFilter = options.regionId?.trim() || "";
  const includeRegions = options.includeRegions ?? !regionFilter;

  const trimmed = rawQuery.trim();
  if (!trimmed) {
    // Return popular default settlements when query is empty
    const defaults: GeoSearchItem[] = [];
    if (regionFilter) {
      for (const item of index.indexed) {
        if (item.s.regionId !== regionFilter) continue;
        defaults.push({
          kind: "settlement",
          code: item.s.code,
          name: item.s.name,
          subtitle: formatSettlementSubtitle(item.s),
          type: item.s.type,
          regionId: item.s.regionId,
          regionName: item.s.regionName,
          raion: item.s.raion,
          hromada: item.s.hromada,
          lat: item.s.lat,
          lng: item.s.lng,
          score: item.typeRank * 10000 + Math.min(item.s.pop, 100000),
          settlement: item.s,
        });
      }
      return defaults.sort((a, b) => b.score - a.score).slice(0, limit);
    }

    for (const code of POPULAR_CODES) {
      const s = index.byCode.get(code);
      if (s && !disabledSet.has(s.regionId)) {
        defaults.push({
          kind: "settlement",
          code: s.code,
          name: s.name,
          subtitle: formatSettlementSubtitle(s),
          type: s.type,
          regionId: s.regionId,
          regionName: s.regionName,
          raion: s.raion,
          hromada: s.hromada,
          lat: s.lat,
          lng: s.lng,
          score: 1000,
          settlement: s,
        });
      }
    }
    return defaults.slice(0, limit);
  }

  const qNorm = normalizeText(trimmed);
  const qFold = foldCyrillic(trimmed);
  const qLat = toLatinFolded(trimmed);
  const qClean = stripAdminNoise(qNorm);
  const qCleanFold = foldCyrillic(qClean || qNorm);
  const qCleanLat = toLatinFolded(qClean || qNorm);
  const isLatinQuery = /^[a-z0-9\s'-]+$/i.test(qNorm);

  const tokensFold = qCleanFold.split(" ").filter((t) => t.length >= 2);
  const tokensLat = qCleanLat.split(" ").filter((t) => t.length >= 2);
  const firstFold = tokensFold[0] ?? qCleanFold;
  const firstLat = tokensLat[0] ?? qCleanLat;

  const candidates: GeoSearchItem[] = [];

  // 1. Match regions (oblasts)
  if (includeRegions) {
    for (const ir of index.indexedRegions) {
      if (disabledSet.has(ir.r.id)) continue;
      let score = 0;
      if (!isLatinQuery) {
        if (ir.folds.some((f) => f === qFold || f === qCleanFold)) score = 920;
        else if (ir.folds.some((f) => f.startsWith(qCleanFold))) score = 740;
        else if (qCleanFold.length >= 3 && ir.folds.some((f) => f.includes(qCleanFold))) score = 520;
      }
      if (score === 0) {
        if (ir.lats.some((f) => f === qLat || f === qCleanLat)) score = 900;
        else if (ir.lats.some((f) => f.startsWith(qCleanLat))) score = 710;
        else if (qCleanLat.length >= 3 && ir.lats.some((f) => f.includes(qCleanLat))) score = 490;
      }
      if (score > 0) {
        const label = ir.r.name.startsWith("АР") ? ir.r.name : `${ir.r.name} область`;
        candidates.push({
          kind: "region",
          code: ir.r.code,
          name: label,
          subtitle: "Область · Україна",
          regionId: ir.r.id,
          regionName: ir.r.name,
          raion: "",
          hromada: "",
          lat: ir.r.lat,
          lng: ir.r.lng,
          score,
        });
      }
    }
  }

  // 2. Fast primary scan across all 29,711 settlements
  for (let i = 0; i < index.indexed.length; i++) {
    const item = index.indexed[i]!;
    if (regionFilter && item.s.regionId !== regionFilter) continue;
    if (disabledSet.has(item.s.regionId)) continue;

    let baseScore = 0;

    if (!isLatinQuery) {
      if (item.nameNorm === qNorm || item.nameNorm === qClean) {
        baseScore = 1000;
      } else if (
        item.nameFold === qCleanFold ||
        item.aliasFolds.some((a) => a === qCleanFold)
      ) {
        baseScore = 960;
      } else if (
        item.nameFold.startsWith(qCleanFold) ||
        item.aliasFolds.some((a) => a.startsWith(qCleanFold))
      ) {
        baseScore = 820;
      } else if (
        qCleanFold.length >= 2 &&
        (item.nameFold.includes(qCleanFold) || item.aliasFolds.some((a) => a.includes(qCleanFold)))
      ) {
        baseScore = 640;
      }
    }

    // Latin transliteration / cross-script fallback
    if (baseScore === 0 && qCleanLat.length >= 2) {
      if (item.nameLat === qCleanLat || item.aliasLats.some((a) => a === qCleanLat)) {
        baseScore = 940;
      } else if (
        item.nameLat.startsWith(qCleanLat) ||
        item.aliasLats.some((a) => a.startsWith(qCleanLat))
      ) {
        baseScore = 790;
      } else if (
        qCleanLat.length >= 3 &&
        (item.nameLat.includes(qCleanLat) || item.aliasLats.some((a) => a.includes(qCleanLat)))
      ) {
        baseScore = 600;
      }
    }

    // Multi-token match (e.g. "Космач Косівський" or "Поляниця Івано-Франківська")
    if (baseScore === 0 && tokensFold.length >= 2) {
      const combinedFold = `${item.nameFold} ${item.aliasFolds.join(" ")} ${item.metaFold}`;
      const combinedLat = `${item.nameLat} ${item.aliasLats.join(" ")} ${item.metaLat}`;
      const allFoldMatch = !isLatinQuery && tokensFold.every((tok) => combinedFold.includes(tok));
      const allLatMatch = tokensLat.every((tok) => combinedLat.includes(tok));
      if (allFoldMatch || allLatMatch) {
        const nameHit =
          (!isLatinQuery && item.nameFold.startsWith(firstFold)) || item.nameLat.startsWith(firstLat);
        baseScore = nameHit ? 880 : 560;
      }
    }

    // Hromada / Raion / Oblast match (e.g. "Космацька громада" or "Надвірнянський")
    if (baseScore === 0 && qCleanFold.length >= 3) {
      if (!isLatinQuery && item.metaFold.includes(qCleanFold)) {
        baseScore = 360;
      } else if (qCleanLat.length >= 3 && item.metaLat.includes(qCleanLat)) {
        baseScore = 340;
      }
    }

    if (baseScore > 0) {
      // Bonus for city/resort/town + population + hromada administrative center (name starts like hromada!)
      const isHromadaCenter =
        item.s.hromada.length > 0 &&
        item.nameFold.length >= 4 &&
        foldCyrillic(item.s.hromada).startsWith(item.nameFold.slice(0, Math.min(5, item.nameFold.length)));
      const popBonus = Math.min(80, Math.log10(item.s.pop + 1) * 16);
      const rankScore =
        baseScore + item.typeRank * 18 + (isHromadaCenter ? 32 : 0) + popBonus;

      candidates.push({
        kind: "settlement",
        code: item.s.code,
        name: item.s.name,
        subtitle: formatSettlementSubtitle(item.s),
        type: item.s.type,
        regionId: item.s.regionId,
        regionName: item.s.regionName,
        raion: item.s.raion,
        hromada: item.s.hromada,
        lat: item.s.lat,
        lng: item.s.lng,
        score: rankScore,
        settlement: item.s,
      });
    }
  }

  // 3. Fuzzy typo-tolerant pass (Damerau-Levenshtein) if direct matches are scarce
  const queryKey = isLatinQuery ? firstLat : firstFold;
  if (candidates.filter((c) => c.score >= 600).length < 4 && queryKey.length >= 4) {
    const maxDist = queryKey.length >= 7 ? 2 : 1;
    const seen = new Set(candidates.map((c) => c.code));

    for (let i = 0; i < index.indexed.length; i++) {
      const item = index.indexed[i]!;
      if (seen.has(item.s.code)) continue;
      if (regionFilter && item.s.regionId !== regionFilter) continue;
      if (disabledSet.has(item.s.regionId)) continue;

      const target = isLatinQuery ? item.nameLat : item.nameFold;
      if (Math.abs(target.length - queryKey.length) > maxDist) continue;
      // Fast first-two-character heuristic: allow first char mismatch only if second matches
      if (target[0] !== queryKey[0] && target[1] !== queryKey[1] && target[0] !== queryKey[1]) {
        continue;
      }

      const d = boundedEditDistance(queryKey, target, maxDist);
      if (d <= maxDist) {
        const isHromadaCenter =
          item.s.hromada.length > 0 &&
          item.nameFold.length >= 4 &&
          foldCyrillic(item.s.hromada).startsWith(item.nameFold.slice(0, Math.min(5, item.nameFold.length)));
        const popBonus = Math.min(60, Math.log10(item.s.pop + 1) * 12);
        const fuzzyScore =
          (d === 1 ? 520 : 410) + item.typeRank * 15 + (isHromadaCenter ? 25 : 0) + popBonus;

        candidates.push({
          kind: "settlement",
          code: item.s.code,
          name: item.s.name,
          subtitle: formatSettlementSubtitle(item.s),
          type: item.s.type,
          regionId: item.s.regionId,
          regionName: item.s.regionName,
          raion: item.s.raion,
          hromada: item.s.hromada,
          lat: item.s.lat,
          lng: item.s.lng,
          score: fuzzyScore,
          settlement: item.s,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "uk"));
  return candidates.slice(0, limit);
}

/**
 * Finds nearest settlements to given coordinates within `radiusKm` using a fast bounding-box pre-filter.
 */
export function findNearbySettlements(
  index: UkraineGeoIndex,
  lat: number,
  lng: number,
  options: {
    radiusKm?: number | undefined;
    limit?: number | undefined;
    excludeCode?: string | undefined;
    disabledRegions?: string[] | undefined;
  } = {},
): NearbySettlement[] {
  const radiusKm = Math.max(1, Math.min(150, options.radiusKm ?? 25));
  const limit = Math.max(1, Math.min(30, options.limit ?? 8));
  const disabledSet = new Set(options.disabledRegions ?? []);

  // Fast degree bounding box pre-filter (~111 km per degree of latitude)
  const latDelta = radiusKm / 110.5;
  const lngDelta = radiusKm / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));

  const hits: NearbySettlement[] = [];
  for (let i = 0; i < index.settlements.length; i++) {
    const s = index.settlements[i]!;
    if (s.code === options.excludeCode) continue;
    if (disabledSet.has(s.regionId)) continue;
    if (Math.abs(s.lat - lat) > latDelta || Math.abs(s.lng - lng) > lngDelta) continue;

    const d = haversineKm(lat, lng, s.lat, s.lng);
    if (d <= radiusKm) {
      hits.push({ settlement: s, distanceKm: Number(d.toFixed(1)) });
    }
  }

  hits.sort((a, b) => a.distanceKm - b.distanceKm || b.settlement.pop - a.settlement.pop);
  return hits.slice(0, limit);
}

/**
 * Resolves a KATOTTG code or free-text query into a focused geographic target for the TRAVEL map & filter.
 */
export function resolveLocationTarget(
  index: UkraineGeoIndex,
  params: {
    geoCode?: string | undefined;
    query?: string | undefined;
    disabledRegions?: string[] | undefined;
  },
): GeoSearchItem | null {
  const code = params.geoCode?.trim();
  if (code) {
    const s = index.byCode.get(code);
    if (s) {
      return {
        kind: "settlement",
        code: s.code,
        name: s.name,
        subtitle: formatSettlementSubtitle(s),
        type: s.type,
        regionId: s.regionId,
        regionName: s.regionName,
        raion: s.raion,
        hromada: s.hromada,
        lat: s.lat,
        lng: s.lng,
        score: 1000,
        settlement: s,
      };
    }
    const r = index.regions.find((x) => x.code === code || x.id === code);
    if (r) {
      return {
        kind: "region",
        code: r.code,
        name: r.name.startsWith("АР") ? r.name : `${r.name} область`,
        subtitle: "Область · Україна",
        regionId: r.id,
        regionName: r.name,
        raion: "",
        hromada: "",
        lat: r.lat,
        lng: r.lng,
        score: 950,
      };
    }
  }

  const q = params.query?.trim();
  if (!q) return null;
  const top = searchUkraineLocations(index, q, {
    limit: 1,
    includeRegions: true,
    disabledRegions: params.disabledRegions,
  })[0];
  return top && top.score >= 410 ? top : null;
}

/** Recommended default search radius in km for a given settlement type. */
export function defaultRadiusForSettlement(type?: SettlementType): number {
  if (type === "місто") return 25;
  if (type === "курорт") return 15;
  if (type === "селище") return 18;
  return 15;
}

/** Recommended Leaflet zoom level for a selected location target. */
export function defaultZoomForTarget(target: Pick<GeoSearchItem, "kind" | "type">): number {
  if (target.kind === "region") return 8.25;
  if (target.type === "місто") return 11;
  if (target.type === "курорт") return 12.25;
  return 12;
}
