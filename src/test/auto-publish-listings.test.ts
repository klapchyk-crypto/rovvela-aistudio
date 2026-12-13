import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  evaluateListingSafety,
  isVisibleToTravelers,
  statusAfterSubmit,
  validateForm,
} from "../modules/shared/rules";
import { buildSeed } from "../modules/shared/seed";
import {
  deleteListing,
  editListingAsDraft,
  emptyForm,
  getState,
  hostPause,
  moderate,
  reportListing,
  resetDemo,
  saveDraft,
  setMinNights,
  setRole,
  setSeasonal,
  setState,
  submitDraft,
  toggleBlockedDate,
} from "../modules/shared/store";
import type { ListingForm } from "../modules/shared/types";

function makeValidListingForm(overrides: Partial<ListingForm> = {}): ListingForm {
  return {
    ...emptyForm(),
    category: "cottage",
    title: "Затишний котедж біля річки Прут",
    description:
      "Дерев'яний будинок у Карпатах з панорамними вікнами, каміном, власною терасою, швидкісним Wi-Fi, мангалом та зручним заїздом у будь-яку пору року.",
    guests: 4,
    sleeps: 4,
    bedrooms: 2,
    beds: 2,
    bathrooms: 1,
    country: "Україна",
    region: "ivano-frankivsk",
    city: "Яремче",
    address: "вул. Гірська, 27Б",
    lat: 48.448,
    lng: 24.552,
    photos: [
      "https://storage.example.com/yaremche-1.jpg",
      "https://storage.example.com/yaremche-2.jpg",
      "https://storage.example.com/yaremche-3.jpg",
    ],
    amenities: ["wifi", "parking", "kitchen"],
    price: 3600,
    currency: "UAH",
    includedGuests: 2,
    extraGuestFee: 400,
    minNights: 2,
    cancellation: "moderate",
    ...overrides,
  };
}

describe("Automatic listing publication, safety checks, post-moderation & ownership isolation", () => {
  beforeEach(() => {
    resetDemo();
    setRole("host");
  });

  it("Scenario 1: owner creates a valid listing -> auto-publishes immediately without admin approval", () => {
    const form = makeValidListingForm();
    const s = getState();
    expect(validateForm(form, s.settings)).toEqual([]);
    const safety = evaluateListingSafety(form, s.settings, { existingListings: s.listings });
    expect(safety.passed).toBe(true);
    expect(safety.status).toBe("published");
    expect(statusAfterSubmit(form, s.settings)).toBe("published");

    saveDraft({ listingId: "", form, step: 8, agreed: true, savedAt: "" });
    const listingId = submitDraft();
    const created = getState().listings.find((l) => l.id === listingId);
    expect(created).toBeDefined();
    expect(created?.status).toBe("published");
    expect(created?.moderationNote).toBe("");
    expect(created?.history[0]?.action).toContain("автоматично опубліковано");
    expect(getState().draft).toBeNull();
  });

  it("Scenario 2 & 3: auto-published listing immediately appears in catalog & search for travelers and guests", () => {
    const form = makeValidListingForm({
      title: "Панорамне шале Смерековий схил",
      city: "Ворохта",
      address: "вул. Лісова, 11",
    });
    saveDraft({ listingId: "", form, step: 8, agreed: true, savedAt: "" });
    const listingId = submitDraft();

    // Switch to traveler and guest (unauthenticated) perspectives
    for (const viewerRole of ["traveler", null] as const) {
      setRole(viewerRole);
      const state = getState();
      const disabledRegions = state.regions.filter((r) => !r.enabled).map((r) => r.id);
      const catalogVisible = state.listings.filter((l) =>
        isVisibleToTravelers(l, state.disabledCategories, disabledRegions, true, false),
      );
      const foundInCatalog = catalogVisible.find((l) => l.id === listingId);
      expect(foundInCatalog).toBeDefined();

      // Search by city or title finds the auto-published listing
      const query = "смерековий";
      const searchHits = catalogVisible.filter((l) =>
        `${l.title} ${l.city} ${l.address}`.toLowerCase().includes(query),
      );
      expect(searchHits.some((l) => l.id === listingId)).toBe(true);
    }
  });

  it("Scenario 4: owner can edit own published listing; valid edits stay published, host can pause & resume", () => {
    const form = makeValidListingForm();
    saveDraft({ listingId: "", form, step: 8, agreed: true, savedAt: "" });
    const listingId = submitDraft();

    editListingAsDraft(listingId);
    const draft = getState().draft;
    expect(draft?.listingId).toBe(listingId);

    saveDraft({
      ...draft!,
      agreed: true,
      step: 8,
      form: {
        ...draft!.form,
        title: "Оновлений котедж біля річки Прут",
        price: 4100,
      },
    });
    submitDraft();

    const edited = getState().listings.find((l) => l.id === listingId)!;
    expect(edited.title).toBe("Оновлений котедж біля річки Прут");
    expect(edited.price).toBe(4100);
    expect(edited.status).toBe("published");

    // Host pauses and resumes their own published listing
    hostPause(listingId, true);
    expect(getState().listings.find((l) => l.id === listingId)?.status).toBe("paused");
    expect(getState().listings.find((l) => l.id === listingId)?.pausedBy).toBe("host");

    hostPause(listingId, false);
    expect(getState().listings.find((l) => l.id === listingId)?.status).toBe("published");
  });

  it("Scenario 5: suspicious listings are automatically routed to moderation and hidden from travelers", () => {
    const suspiciousCases: { name: string; overrides: Partial<ListingForm> }[] = [
      {
        name: "external URL & off-platform payment solicitation",
        overrides: {
          title: "Супер будинок дешево у Яремче",
          description:
            "Бронюйте напряму без комісії! Передоплата на картку Приват, пишіть у Telegram: @fakehost або дивіться https://scam.example.com",
        },
      },
      {
        name: "direct phone number embedded in copy",
        overrides: {
          title: "Затишний дім у Славському",
          description:
            "Комфортний будинок біля підйомника з терасою та каміном. Для швидкого бронювання дзвоніть +380671234567 у будь-який час.",
        },
      },
      {
        name: "unrealistically low bait price",
        overrides: {
          title: "Люкс вілла біля озера",
          price: 10,
        },
      },
      {
        name: "duplicated photos attempting to bypass minPhotos",
        overrides: {
          title: "Будинок з одним фото тричі",
          photos: [
            "https://storage.example.com/same.jpg",
            "https://storage.example.com/same.jpg",
            "https://storage.example.com/same.jpg",
          ],
        },
      },
      {
        name: "coordinates outside Ukraine",
        overrides: {
          title: "Котедж з хибною геолокацією",
          lat: 12.5,
          lng: -70.2,
        },
      },
    ];

    for (const tc of suspiciousCases) {
      resetDemo();
      setRole("host");
      const form = makeValidListingForm(tc.overrides);
      saveDraft({ listingId: "", form, step: 8, agreed: true, savedAt: "" });
      const id = submitDraft();
      const created = getState().listings.find((l) => l.id === id)!;
      expect(created.status, tc.name).toBe("moderation");
      expect(created.moderationNote, tc.name).toContain("Автоматична перевірка безпеки");
      expect(isVisibleToTravelers(created, [], []), tc.name).toBe(false);
    }
  });

  it("Scenario 6: admin can view complaints, temporarily hide (pause), block, and restore published listings with history", () => {
    const form = makeValidListingForm();
    saveDraft({ listingId: "", form, step: 8, agreed: true, savedAt: "" });
    const listingId = submitDraft();
    expect(getState().listings.find((l) => l.id === listingId)?.status).toBe("published");

    // Traveler files a complaint about the published listing
    setRole("traveler");
    const complaintTicketId = reportListing(
      listingId,
      "Підозрюю невідповідність фотографій реальному житлу",
    );
    expect(
      getState().tickets.some(
        (t) => t.id === complaintTicketId && t.subject.includes(`[${listingId}]`),
      ),
    ).toBe(true);

    // Admin hides (pauses) listing -> hidden from travelers, owner cannot unilaterally unpause
    setRole("admin");
    moderate(listingId, "pause", "Перевірка за скаргою користувача");
    const paused = getState().listings.find((l) => l.id === listingId)!;
    expect(paused.status).toBe("paused");
    expect(paused.pausedBy).toBe("admin");
    expect(isVisibleToTravelers(paused, [], [])).toBe(false);

    // Host cannot resume an admin-paused listing directly
    setRole("host");
    hostPause(listingId, false);
    expect(getState().listings.find((l) => l.id === listingId)?.status).toBe("paused");

    // Admin restores listing -> visible again
    setRole("admin");
    moderate(listingId, "restore", "");
    const restored = getState().listings.find((l) => l.id === listingId)!;
    expect(restored.status).toBe("published");
    expect(isVisibleToTravelers(restored, [], [])).toBe(true);

    // Admin blocks listing -> owner cannot edit or republish it
    moderate(listingId, "block", "Підтверджено порушення правил платформи");
    expect(getState().listings.find((l) => l.id === listingId)?.status).toBe("blocked");

    setRole("host");
    expect(() => editListingAsDraft(listingId)).toThrow(/адміністратор/i);

    // Admin restores blocked listing and action history is preserved
    setRole("admin");
    moderate(listingId, "restore", "");
    const finalListing = getState().listings.find((l) => l.id === listingId)!;
    expect(finalListing.status).toBe("published");
    expect(finalListing.history.length).toBeGreaterThanOrEqual(4);
    expect(getState().audit.some((a) => a.action === "Публікацію відновлено")).toBe(true);
  });

  it("Scenario 7: another owner or traveler CANNOT edit, pause, delete, or change calendar/pricing of someone else's listing", () => {
    const form = makeValidListingForm();
    saveDraft({ listingId: "", form, step: 8, agreed: true, savedAt: "" });
    const listingId = submitDraft();

    // Assign listing to another host account to simulate a different owner
    setState((s) => ({
      ...s,
      listings: s.listings.map((l) =>
        l.id === listingId ? { ...l, hostId: "u-other-host", hostUid: "uid-other-host" } : l,
      ),
    }));

    // Current host (u-host) tries to manage u-other-host's listing -> all mutations rejected
    setRole("host");
    expect(() => editListingAsDraft(listingId)).toThrow(/немає прав/i);
    expect(() => hostPause(listingId, true)).toThrow(/немає прав/i);
    expect(() => deleteListing(listingId)).toThrow(/немає прав/i);
    expect(() => toggleBlockedDate(listingId, "2027-08-15")).toThrow(/немає прав/i);
    expect(() => setSeasonal(listingId, [])).toThrow(/немає прав/i);
    expect(() => setMinNights(listingId, 3)).toThrow(/немає прав/i);

    // Also cannot overwrite another owner's listing via forged draft.listingId
    saveDraft({ listingId, form: makeValidListingForm({ title: "Злам чужого об'єкта" }), step: 8, agreed: true, savedAt: "" });
    expect(() => submitDraft()).toThrow(/немає прав/i);

    // Traveler also cannot mutate another user's listing
    setRole("traveler");
    expect(() => editListingAsDraft(listingId)).toThrow(/немає прав/i);
    expect(() => hostPause(listingId, true)).toThrow(/немає прав/i);
    expect(() => deleteListing(listingId)).toThrow(/немає прав/i);
  });

  it("respects explicit admin premoderation setting toggle when turned on", () => {
    const seed = buildSeed();
    expect(seed.settings.premoderation).toBe(false);

    const form = makeValidListingForm();
    const withPremod = evaluateListingSafety(form, { ...seed.settings, premoderation: true });
    expect(withPremod.passed).toBe(true);
    expect(withPremod.status).toBe("moderation");
  });

  it("Migration 0009 allows owner auto-publication in RLS while blocking admin-sanction bypass", () => {
    const sqlPath = resolve(
      process.cwd(),
      "supabase/migrations/202604120009_auto_publish_listings_rls.sql",
    );
    const sql = readFileSync(sqlPath, "utf-8");
    expect(sql).toContain("listings_host_insert");
    expect(sql).toContain("listings_host_or_admin_update");
    expect(sql).toContain("'published'");
    expect(sql).toContain("prevent_host_listing_bypass");
    expect(sql).toContain("old.status = 'blocked'");
    expect(sql).toContain("old.paused_by");
    expect(sql).toContain("premoderation = false");
    expect(sql).toContain("notify pgrst, 'reload schema'");
  });
});
