import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  findNearbySettlements,
  foldCyrillic,
  haversineKm,
  loadUkraineGeoCatalog,
  resolveLocationTarget,
  searchUkraineLocations,
  type UkraineGeoIndex,
} from "@/modules/shared/ukraine-geo";
import {
  emptyForm,
  getState,
  moderate,
  resetDemo,
  saveDraft,
  setRole,
  submitDraft,
} from "@/modules/shared/store";
import { handleCommercialApi } from "@/server/commercial-api";

describe("Ukraine Full Geographic Settlements Catalog & Search", () => {
  let geo: UkraineGeoIndex;

  beforeAll(async () => {
    geo = await loadUkraineGeoCatalog();
  });

  beforeEach(() => {
    resetDemo();
  });

  it("loads the complete KATOTTG + OSM + GeoNames catalog with 100% verified coordinates across all 25 Ukrainian regions", () => {
    expect(geo.stats.totalSettlements).toBeGreaterThanOrEqual(29700);
    expect(geo.regions).toHaveLength(25);
    expect(geo.stats.allHaveCoordinates).toBe(true);

    // Every single record has valid WGS84 coordinates inside Ukraine
    for (const s of geo.settlements) {
      expect(Number.isFinite(s.lat)).toBe(true);
      expect(Number.isFinite(s.lng)).toBe(true);
      expect(s.lat).toBeGreaterThan(44);
      expect(s.lat).toBeLessThan(53);
      expect(s.lng).toBeGreaterThan(22);
      expect(s.lng).toBeLessThan(41);
    }
  });

  it("finds every required control-list settlement with oblast, raion, hromada, and coordinates", () => {
    const controlList = [
      { query: "Космач", expectedName: "Космач", expectedRegion: "if", expectedHromada: "Космацька" },
      { query: "Буковель", expectedName: "Буковель", expectedRegion: "if", expectedHromada: "Поляницька" },
      { query: "Яремче", expectedName: "Яремче", expectedRegion: "if", expectedHromada: "Яремчанська" },
      { query: "Татарів", expectedName: "Татарів", expectedRegion: "if", expectedHromada: "Ворохтянська" },
      { query: "Ворохта", expectedName: "Ворохта", expectedRegion: "if", expectedHromada: "Ворохтянська" },
      { query: "Микуличин", expectedName: "Микуличин", expectedRegion: "if", expectedHromada: "Яремчанська" },
      { query: "Поляниця", expectedName: "Поляниця", expectedRegion: "if", expectedHromada: "Поляницька" },
      { query: "Верховина", expectedName: "Верховина", expectedRegion: "if", expectedHromada: "Верховинська" },
      { query: "Криворівня", expectedName: "Криворівня", expectedRegion: "if", expectedHromada: "Верховинська" },
      { query: "Шешори", expectedName: "Шешори", expectedRegion: "if", expectedHromada: "Косівська" },
    ];

    for (const item of controlList) {
      const results = searchUkraineLocations(geo, item.query, { limit: 5 });
      expect(results.length).toBeGreaterThan(0);
      const hit = results.find(
        (r) =>
          r.name === item.expectedName &&
          r.regionId === item.expectedRegion &&
          r.hromada === item.expectedHromada,
      );
      expect(hit, `Missing control settlement for query "${item.query}"`).toBeDefined();
      expect(hit!.lat).toBeGreaterThan(48);
      expect(hit!.lng).toBeGreaterThan(24);
      expect(hit!.subtitle).toContain(item.expectedHromada);
    }
  });

  it("finds small and remote villages across all parts of Ukraine, not just tourist hubs", () => {
    const smallVillages = [
      { q: "Дземброня", regionId: "if" },
      { q: "Брустури", regionId: "if" },
      { q: "Пістинь", regionId: "if" },
      { q: "Урич", regionId: "lviv" },
      { q: "Пилипець", regionId: "zak" },
      { q: "Мигія", regionId: "myk" },
      { q: "Опішня", regionId: "pol" },
      { q: "Трикрати", regionId: "myk" },
      { q: "Батурин", regionId: "chn" },
    ];

    for (const v of smallVillages) {
      const hits = searchUkraineLocations(geo, v.q, { limit: 5 });
      expect(
        hits.some((h) => h.name === v.q && h.regionId === v.regionId),
        `Expected small village ${v.q} in ${v.regionId}`,
      ).toBe(true);
    }
  });

  it("supports Ukrainian, Russian, Latin transliteration, partial prefixes, typos, and hromada/oblast search", () => {
    // Russian spellings
    expect(searchUkraineLocations(geo, "Татаров")[0]?.name).toBe("Татарів");
    expect(searchUkraineLocations(geo, "Криворивня")[0]?.name).toBe("Криворівня");
    expect(searchUkraineLocations(geo, "Шешоры")[0]?.name).toBe("Шешори");
    expect(searchUkraineLocations(geo, "Поляница").some((r) => r.name === "Поляниця")).toBe(true);
    expect(searchUkraineLocations(geo, "Киев")[0]?.name).toBe("Київ");
    expect(searchUkraineLocations(geo, "Львов")[0]?.name).toBe("Львів");
    expect(searchUkraineLocations(geo, "Одесса")[0]?.name).toBe("Одеса");

    // Latin transliteration
    expect(searchUkraineLocations(geo, "Kosmach")[0]?.name).toBe("Космач");
    expect(searchUkraineLocations(geo, "Bukovel")[0]?.name).toBe("Буковель");
    expect(searchUkraineLocations(geo, "Yaremche")[0]?.name).toBe("Яремче");
    expect(searchUkraineLocations(geo, "Tatarov")[0]?.name).toBe("Татарів");
    expect(searchUkraineLocations(geo, "Vorokhta")[0]?.name).toBe("Ворохта");
    expect(searchUkraineLocations(geo, "Sheshory")[0]?.name).toBe("Шешори");

    // Partial input & typos
    expect(searchUkraineLocations(geo, "Косм").some((r) => r.name === "Космач")).toBe(true);
    expect(searchUkraineLocations(geo, "Касмач").some((r) => r.name === "Космач")).toBe(true);
    expect(searchUkraineLocations(geo, "Ксомач").some((r) => r.name === "Космач")).toBe(true);

    // Hromada, oblast, and administrative prefix queries
    expect(searchUkraineLocations(geo, "село Космач")[0]?.name).toBe("Космач");
    const byHromada = searchUkraineLocations(geo, "Космацька громада", { limit: 10 });
    expect(byHromada.some((r) => r.name === "Космач" && r.hromada === "Космацька")).toBe(true);

    const byOblastRu = searchUkraineLocations(geo, "Ивано-Франковская", { limit: 5 });
    expect(byOblastRu.some((r) => r.kind === "region" && r.regionId === "if")).toBe(true);
  });

  it("resolves map focus coordinates and returns nearby settlements around Космач", () => {
    const kosmach = resolveLocationTarget(geo, { query: "Космач" });
    expect(kosmach).not.toBeNull();
    expect(kosmach!.name).toBe("Космач");
    expect(kosmach!.lat).toBeCloseTo(48.33, 1);
    expect(kosmach!.lng).toBeCloseTo(24.81, 1);

    const nearby = findNearbySettlements(geo, kosmach!.lat, kosmach!.lng, {
      radiusKm: 20,
      limit: 25,
      excludeCode: kosmach!.code,
    });
    expect(nearby.length).toBeGreaterThan(5);
    expect(nearby.some((n) => n.settlement.name === "Шешори")).toBe(true);
    expect(nearby.some((n) => n.settlement.name === "Прокурава" || n.settlement.name === "Брустури")).toBe(true);
    expect(nearby.every((n) => n.distanceKm > 0 && n.distanceKm <= 20)).toBe(true);
  });

  it("keeps HOST and TRAVEL 100% consistent: a HOST listing created in a small village (Космач) is found in TRAVEL territorial search", () => {
    const kosmach = searchUkraineLocations(geo, "Космач", { limit: 5 }).find(
      (r) => r.name === "Космач" && r.hromada === "Космацька",
    )!.settlement!;

    // 1. HOST creates a listing using the exact settlement selected from the full catalog
    setRole("host");
    const form = {
      ...emptyForm(),
      category: "cottage" as const,
      title: "Гуцульський котедж у Космачі",
      description:
        "Затишний дерев'яний котедж у селі Космач із краєвидом на карпатські хребти, пічкою, садом та швидким інтернетом.",
      guests: 4,
      sleeps: 4,
      bedrooms: 2,
      beds: 2,
      bathrooms: 1,
      region: kosmach.regionId,
      city: kosmach.name,
      address: "присілок Завоєли, 14",
      lat: kosmach.lat,
      lng: kosmach.lng,
      photos: [
        "https://storage.example.com/kosmach-1.jpg",
        "https://storage.example.com/kosmach-2.jpg",
        "https://storage.example.com/kosmach-3.jpg",
      ],
      amenities: ["wifi", "parking", "kitchen"],
      price: 3200,
      currency: "UAH" as const,
      includedGuests: 2,
      extraGuestFee: 300,
      minNights: 2,
      cancellation: "moderate" as const,
    };
    saveDraft({ listingId: "", form, step: 8, agreed: true, savedAt: "" });
    const listingId = submitDraft();

    // 2. CONTROL approves the listing
    setRole("admin");
    moderate(listingId, "approve", "");

    // 3. TRAVEL searches by Ukrainian, Latin, or typo and filters by the resolved territory
    const listing = getState().listings.find((l) => l.id === listingId)!;
    expect(listing.status).toBe("published");
    expect(listing.city).toBe("Космач");
    expect(listing.region).toBe("if");

    for (const travelerQuery of ["Космач", "Kosmach", "Касмач"]) {
      const target = resolveLocationTarget(geo, { query: travelerQuery });
      expect(target).not.toBeNull();
      const sameCity =
        foldCyrillic(listing.city) === foldCyrillic(target!.name) &&
        listing.region === target!.regionId;
      const distKm = haversineKm(target!.lat, target!.lng, listing.lat, listing.lng);
      expect(sameCity || distKm <= 15).toBe(true);
    }
  });

  it("exposes fast /api/geo/search, /api/geo/nearby, and /api/geo/stats HTTP endpoints", async () => {
    const start = performance.now();
    const res = await handleCommercialApi(
      new Request("http://localhost:3000/api/geo/search?q=" + encodeURIComponent("Космач")),
    );
    const elapsedMs = performance.now() - start;
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      totalCatalog: number;
      items: Array<{ name: string; hromada: string }>;
    };
    expect(body.ok).toBe(true);
    expect(body.totalCatalog).toBeGreaterThanOrEqual(29700);
    expect(body.items[0]?.name).toBe("Космач");
    expect(body.items[0]?.hromada).toBe("Космацька");
    expect(elapsedMs).toBeLessThan(200);

    const nearbyRes = await handleCommercialApi(
      new Request("http://localhost:3000/api/geo/nearby?lat=48.3307&lng=24.8144&radiusKm=20"),
    );
    expect(nearbyRes.status).toBe(200);
    const nearbyBody = (await nearbyRes.json()) as { ok: boolean; items: unknown[] };
    expect(nearbyBody.ok).toBe(true);
    expect(nearbyBody.items.length).toBeGreaterThan(0);

    const statsRes = await handleCommercialApi(new Request("http://localhost:3000/api/geo/stats"));
    expect(statsRes.status).toBe(200);
    const statsBody = (await statsRes.json()) as {
      ok: boolean;
      stats: { totalSettlements: number; allHaveCoordinates: boolean };
    };
    expect(statsBody.stats.allHaveCoordinates).toBe(true);
  });
});
