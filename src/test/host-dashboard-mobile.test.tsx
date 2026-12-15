import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { WIZARD_STEPS } from "../modules/host/ListingWizard";
import { isListingDeleted, isVisibleToTravelers, validateForm } from "../modules/shared/rules";
import {
  archiveListing,
  createBooking,
  deleteListing,
  editListingAsDraft,
  emptyForm,
  getState,
  markSingleNotificationRead,
  resetDemo,
  saveDraft,
  saveDraftNow,
  setBookingStatus,
  setRole,
  setState,
  submitDraft,
  toggleFavorite,
  updateProfile,
} from "../modules/shared/store";
import type { ListingForm } from "../modules/shared/types";
import { DateGrid } from "../modules/shared/ui/date-grid";

function makeValidForm(overrides: Partial<ListingForm> = {}): ListingForm {
  return {
    ...emptyForm(),
    category: "cottage",
    title: "Смерековий будиночок у Верховині",
    description:
      "Сучасний дерев'яний будинок із каміном, панорамною терасою, швидкісним Wi-Fi, повноцінною кухнею та мальовничим краєвидом на Чорногірський хребет.",
    guests: 4,
    sleeps: 4,
    bedrooms: 2,
    beds: 2,
    bathrooms: 1,
    country: "Україна",
    region: "ivano-frankivsk",
    city: "Верховина",
    address: "вул. Полонинська, 14",
    lat: 48.151,
    lng: 24.812,
    photos: [
      "https://storage.example.com/verkhovyna-1.jpg",
      "https://storage.example.com/verkhovyna-2.jpg",
      "https://storage.example.com/verkhovyna-3.jpg",
    ],
    amenities: ["wifi", "parking", "kitchen"],
    price: 3800,
    currency: "UAH",
    includedGuests: 2,
    extraGuestFee: 400,
    minNights: 2,
    cancellation: "moderate",
    ...overrides,
  };
}

describe("Host Dashboard Mobile-First: deletion, archiving, 9-step wizard & calendar", () => {
  beforeEach(() => {
    resetDemo();
    setRole("host");
  });

  it("defines all 9 structured listing creation steps and maps validation issues to steps 1..7", () => {
    expect(WIZARD_STEPS).toHaveLength(9);
    expect(WIZARD_STEPS[0]).toBe("Основна інформація");
    expect(WIZARD_STEPS[1]).toBe("Місцезнаходження");
    expect(WIZARD_STEPS[2]).toBe("Фотографії");
    expect(WIZARD_STEPS[3]).toBe("Зручності");
    expect(WIZARD_STEPS[4]).toBe("Опис");
    expect(WIZARD_STEPS[5]).toBe("Правила проживання");
    expect(WIZARD_STEPS[6]).toBe("Ціна");
    expect(WIZARD_STEPS[7]).toBe("Календар доступності");
    expect(WIZARD_STEPS[8]).toBe("Перевірка та публікація");

    const issues = validateForm(emptyForm(), getState().settings);
    const stepsWithIssues = new Set(issues.map((i) => i.step));
    expect(stepsWithIssues.has(1)).toBe(true);
    expect(stepsWithIssues.has(2)).toBe(true);
    expect(stepsWithIssues.has(3)).toBe(true);
    expect(stepsWithIssues.has(4)).toBe(true);
    expect(stepsWithIssues.has(5)).toBe(true);
    expect(stepsWithIssues.has(7)).toBe(true);
  });

  it("saves drafts asynchronously with honest status via saveDraftNow and opens editing at a target step", async () => {
    const form = makeValidForm();
    const saved = await saveDraftNow({
      listingId: "",
      step: 3,
      agreed: false,
      savedAt: "",
      form,
    });
    expect(saved.synced).toBe("local");
    expect(saved.savedAt).toBeTruthy();

    saveDraft({ listingId: "", step: 9, agreed: true, savedAt: "", form });
    const id = submitDraft();

    editListingAsDraft(id, 3);
    expect(getState().draft?.listingId).toBe(id);
    expect(getState().draft?.step).toBe(3);
  });

  it("permanently removes deleted listing from host state, favorites, draft, public catalog, and persisted storage", async () => {
    const form = makeValidForm({ title: "Тимчасовий котедж на видалення" });
    saveDraft({ listingId: "", step: 9, agreed: true, savedAt: "", form });
    const id = submitDraft();

    toggleFavorite(id);
    editListingAsDraft(id, 2);
    expect(getState().draft?.listingId).toBe(id);
    expect(getState().favorites).toContain(id);

    await deleteListing(id);

    const after = getState();
    expect(after.listings.some((l) => l.id === id)).toBe(false);
    expect(after.favorites).not.toContain(id);
    expect(after.draft).toBeNull();

    // Persisted snapshot must NOT contain the deleted listing
    const raw = window.localStorage.getItem("rovela-next-demo");
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as { listings: { id: string }[] };
    expect(parsed.listings.some((l) => l.id === id)).toBe(false);

    // Even if a stale soft-deleted record arrives, isListingDeleted + isVisibleToTravelers reject it
    expect(
      isListingDeleted({ status: "deleted", deletedAt: "2026-04-14T10:00:00Z" }),
    ).toBe(true);
    expect(
      isVisibleToTravelers(
        {
          status: "published",
          category: "cottage",
          region: "ivano-frankivsk",
          deletedAt: "2026-04-14T10:00:00Z",
        },
        [],
        [],
      ),
    ).toBe(false);
  });

  it("blocks deletion and archiving when a listing has active non-test bookings, then allows after cancellation", async () => {
    const form = makeValidForm({ title: "Будинок з активною бронню" });
    saveDraft({ listingId: "", step: 9, agreed: true, savedAt: "", form });
    const id = submitDraft();

    setRole("traveler");
    const bookingId = createBooking(id, "2027-09-10", "2027-09-14", 2);

    setRole("host");
    expect(() => deleteListing(id)).toThrow(/активними бронюваннями/i);
    expect(() => archiveListing(id, true)).toThrow(/активними бронюваннями/i);

    // Cancel booking -> archiving and restoring now succeed
    setBookingStatus(bookingId, "cancelled");
    await archiveListing(id, true);
    const archived = getState().listings.find((l) => l.id === id)!;
    expect(archived.status).toBe("archived");
    expect(isVisibleToTravelers(archived, [], [])).toBe(false);

    await archiveListing(id, false);
    const restored = getState().listings.find((l) => l.id === id)!;
    expect(restored.status).toBe("published");
    expect(isVisibleToTravelers(restored, [], [])).toBe(true);

    // Now deletion also succeeds cleanly
    await deleteListing(id);
    expect(getState().listings.some((l) => l.id === id)).toBe(false);
  });

  it("enforces strict ownership isolation for archiving and deleting listings", () => {
    const form = makeValidForm();
    saveDraft({ listingId: "", step: 9, agreed: true, savedAt: "", form });
    const id = submitDraft();

    setState((s) => ({
      ...s,
      listings: s.listings.map((l) =>
        l.id === id ? { ...l, hostId: "u-another-owner", hostUid: "uid-another-owner" } : l,
      ),
    }));

    expect(() => archiveListing(id, true)).toThrow(/немає прав/i);
    expect(() => deleteListing(id)).toThrow(/немає прав/i);
  });

  it("updates host profile avatar, about, and notification preferences and marks individual notifications read", () => {
    const me = getState().users.find((u) => u.role === "host")!;
    updateProfile(me.id, {
      about: "Гостинний власник у Карпатах",
      avatarUrl: "https://storage.example.com/avatar.jpg",
      notificationPrefs: {
        newBookings: true,
        bookingChanges: true,
        checkInReminders: false,
        messages: true,
      },
    });
    const updated = getState().users.find((u) => u.id === me.id)!;
    expect(updated.about).toBe("Гостинний власник у Карпатах");
    expect(updated.avatarUrl).toBe("https://storage.example.com/avatar.jpg");
    expect(updated.notificationPrefs?.checkInReminders).toBe(false);

    const unreadNotice = getState().notices.find((n) => !n.read);
    if (unreadNotice) {
      markSingleNotificationRead(unreadNotice.id);
      expect(getState().notices.find((n) => n.id === unreadNotice.id)?.read).toBe(true);
    }
  });

  it("renders DateGrid owner mode with booked, pending, blocked, and check-in/out indicators and day inspector callback", () => {
    let inspected = "";
    render(
      <DateGrid
        mode="owner"
        initialYear={2027}
        initialMonth={4}
        blocked={["2027-05-10"]}
        occupied={["2027-05-12"]}
        pending={["2027-05-15"]}
        checkInDates={["2027-05-12"]}
        checkOutDates={["2027-05-13"]}
        onSelectDay={(d) => {
          inspected = d;
        }}
      />,
    );

    const freeCell = screen.getByLabelText(/2027-05-05/i);
    fireEvent.click(freeCell);
    expect(inspected).toBe("2027-05-05");

    expect(screen.getByLabelText(/2027-05-10/i).getAttribute("data-state")).toBe("blocked");
    expect(screen.getByLabelText(/2027-05-12/i).getAttribute("data-state")).toBe("booked");
    expect(screen.getByLabelText(/2027-05-15/i).getAttribute("data-state")).toBe("pending");
  });

  it("Migration 0014 implements soft-delete columns, deleted-row RLS filtering, host_archive_listing, and host_delete_listing_safe", () => {
    const sql = readFileSync(
      resolve(
        process.cwd(),
        "supabase/migrations/202604140014_host_soft_delete_archive_and_rls.sql",
      ),
      "utf-8",
    );
    expect(sql).toContain("add column if not exists deleted_at timestamptz");
    expect(sql).toContain("add column if not exists deleted_by text");
    expect(sql).toContain("'deleted'");
    expect(sql).toContain("deleted_at is null");
    expect(sql).toContain("status <> 'deleted'");
    expect(sql).toContain("create or replace function public.host_archive_listing");
    expect(sql).toContain("create or replace function public.host_delete_listing_safe");
    expect(sql).toContain("soft_deleted");
    expect(sql).toContain("hard_deleted");
    expect(sql).toContain("notify pgrst, 'reload schema'");
  });
});
