import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
  type SupabaseAuthUser,
} from "@/lib/supabase";
import { addDays, toISODate } from "./format";
import { DEFAULT_LEGAL_DOCS } from "./legal-defaults";
import { resolveListingPhotoUrl } from "./photos";
import { buildSeed } from "./seed";
import type {
  AppNotification,
  AppState,
  AuditEntry,
  Booking,
  BookingDisputeType,
  BookingLock,
  BookingStatus,
  CategoryId,
  CommissionEntry,
  CommissionEntryStatus,
  CommissionPayment,
  CommissionRateChange,
  DirectPaymentMethod,
  Draft,
  HostNotice,
  HostPaymentStatus,
  HostStayConfirmation,
  LegalConsentType,
  LegalDocSlug,
  LegalDocument,
  LegalDocumentVersion,
  Listing,
  ListingStatus,
  Payment,
  PayoutRequest,
  Region,
  Review,
  Role,
  SeasonalPrice,
  Settings,
  Thread,
  Ticket,
  TravelerStayConfirmation,
  User,
  UserLegalConsent,
} from "./types";

function nowIso(): string {
  const d = new Date();
  return `${toISODate(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:00`;
}

function getClient(): SupabaseClient {
  const client = getSupabaseBrowserClient();
  if (!client) {
    throw new Error("Supabase не налаштовано (відсутні VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY).");
  }
  return client;
}

// ---------- Row Mappers (PostgreSQL snake_case -> App camelCase) ----------

function mapProfileRow(row: Record<string, unknown>): User {
  const id = String(row["id"] ?? "");
  const authUid = typeof row["auth_user_id"] === "string" ? row["auth_user_id"] : undefined;
  const role = (row["role"] === "admin" || row["role"] === "host" ? row["role"] : "traveler") as Role;
  const canHost = Boolean(row["can_host"]) || role === "host" || role === "admin";
  return {
    id,
    ...(authUid ? { uid: authUid } : {}),
    name: String(row["full_name"] ?? ""),
    email: String(row["email"] ?? ""),
    phone: String(row["phone"] ?? ""),
    role,
    canHost,
    status: row["status"] === "blocked" ? "blocked" : "active",
    city: String(row["city"] ?? ""),
    joinedAt: String(row["joined_at"] ?? toISODate(new Date())).slice(0, 10),
    lastActive: String(row["last_active_at"] ?? nowIso()),
    about: String(row["about"] ?? ""),
    activity: Array.isArray(row["activity"])
      ? (row["activity"] as { at: string; text: string }[])
      : [],
    ...(row["payout_settings"] && typeof row["payout_settings"] === "object"
      ? { payoutSettings: row["payout_settings"] as NonNullable<User["payoutSettings"]> }
      : {}),
    ...(typeof row["legal_accepted_at"] === "string"
      ? { legalAcceptedAt: row["legal_accepted_at"] }
      : {}),
    ...(typeof row["legal_version"] === "string"
      ? { legalVersion: row["legal_version"] }
      : {}),
    ...(typeof row["host_terms_accepted_at"] === "string"
      ? { hostTermsAcceptedAt: row["host_terms_accepted_at"] }
      : {}),
    ...(typeof row["host_terms_version"] === "string"
      ? { hostTermsVersion: row["host_terms_version"] }
      : {}),
    ...(typeof row["marketing_consent"] === "boolean"
      ? { marketingConsent: row["marketing_consent"] }
      : {}),
    ...(typeof row["marketing_consent_updated_at"] === "string"
      ? { marketingConsentUpdatedAt: row["marketing_consent_updated_at"] }
      : {}),
    ...(row["is_tester"] ? { isTester: true } : {}),
    ...(row["commission_override_pct"] !== null && row["commission_override_pct"] !== undefined
      ? { commissionOverridePct: Number(row["commission_override_pct"]) }
      : {}),
    ...(row["new_bookings_restricted"] ? { newBookingsRestricted: true } : {}),
    ...(typeof row["restriction_reason"] === "string" && row["restriction_reason"]
      ? { restrictionReason: row["restriction_reason"] }
      : {}),
    ...(typeof row["restricted_at"] === "string" ? { restrictedAt: row["restricted_at"] } : {}),
    ...(typeof row["avatar_url"] === "string" && row["avatar_url"]
      ? { avatarUrl: row["avatar_url"] }
      : {}),
  };
}

function mapPublicHostRow(row: Record<string, unknown>): User {
  const id = String(row["id"] ?? "");
  return {
    id,
    name: String(row["full_name"] ?? "Власник"),
    email: "",
    phone: "",
    role: "host",
    status: "active",
    city: String(row["city"] ?? ""),
    joinedAt: String(row["joined_at"] ?? toISODate(new Date())).slice(0, 10),
    lastActive: "",
    about: "",
    activity: [],
    ...(row["new_bookings_restricted"] ? { newBookingsRestricted: true } : {}),
    ...(typeof row["avatar_url"] === "string" && row["avatar_url"]
      ? { avatarUrl: row["avatar_url"] }
      : {}),
  };
}

function mapListingRows(
  listingRows: Record<string, unknown>[],
  photoRows: Record<string, unknown>[],
  amenityRows: Record<string, unknown>[],
  seasonalRows: Record<string, unknown>[],
  availabilityRows: Record<string, unknown>[],
): Listing[] {
  const photosByListing = new Map<string, { url: string; sort: number }[]>();
  for (const p of photoRows) {
    const lid = String(p["listing_id"] ?? "");
    const list = photosByListing.get(lid) ?? [];
    list.push({ url: String(p["url"] ?? ""), sort: Number(p["sort_order"] ?? 0) });
    photosByListing.set(lid, list);
  }

  const amenitiesByListing = new Map<string, string[]>();
  for (const a of amenityRows) {
    const lid = String(a["listing_id"] ?? "");
    const list = amenitiesByListing.get(lid) ?? [];
    list.push(String(a["amenity_code"] ?? ""));
    amenitiesByListing.set(lid, list);
  }

  const seasonalByListing = new Map<string, SeasonalPrice[]>();
  for (const sp of seasonalRows) {
    const lid = String(sp["listing_id"] ?? "");
    const list = seasonalByListing.get(lid) ?? [];
    const label = typeof sp["label"] === "string" && sp["label"].trim() ? sp["label"].trim() : undefined;
    list.push({
      id: String(sp["id"] ?? ""),
      from: String(sp["start_date"] ?? "").slice(0, 10),
      to: String(sp["end_date"] ?? "").slice(0, 10),
      price: Number(sp["nightly_price"] ?? 0),
      ...(label ? { label } : {}),
    });
    seasonalByListing.set(lid, list);
  }

  const blockedByListing = new Map<string, string[]>();
  const blockedReasonsByListing = new Map<string, Record<string, string>>();
  for (const av of availabilityRows) {
    if (av["status"] !== "blocked") continue;
    const lid = String(av["listing_id"] ?? "");
    const day = String(av["day"] ?? "").slice(0, 10);
    const list = blockedByListing.get(lid) ?? [];
    if (!list.includes(day)) list.push(day);
    blockedByListing.set(lid, list);
    const reason = typeof av["reason"] === "string" ? av["reason"].trim() : "";
    if (reason) {
      const reasons = blockedReasonsByListing.get(lid) ?? {};
      reasons[day] = reason;
      blockedReasonsByListing.set(lid, reasons);
    }
  }

  return listingRows
    .filter((row) => String(row["status"] ?? "") !== "deleted" && !row["deleted_at"])
    .map((row) => {
      const id = String(row["id"] ?? "");
      const category = String(row["category"] ?? "house") as CategoryId;
      const rawPhotos = (photosByListing.get(id) ?? [])
        .sort((a, b) => a.sort - b.sort)
        .map((p) => resolveListingPhotoUrl(p.url, category));
      const hostUid = typeof row["host_auth_uid"] === "string" ? row["host_auth_uid"] : undefined;

      const blockedReasons = blockedReasonsByListing.get(id);

      return {
        id,
        category,
        status: String(row["status"] ?? "draft") as ListingStatus,
        isDemo: Boolean(row["is_demo"]),
        ...(row["is_test"] ? { isTest: true } : {}),
        hostId: String(row["host_id"] ?? ""),
        ...(hostUid ? { hostUid } : {}),
      pausedBy: (row["paused_by"] === "host" || row["paused_by"] === "admin"
        ? row["paused_by"]
        : "") as Listing["pausedBy"],
      moderationNote: String(row["moderation_note"] ?? ""),
      title: String(row["title"] ?? ""),
      description: String(row["description"] ?? ""),
      guests: Number(row["guests"] ?? 2),
      sleeps: Number(row["sleeps"] ?? 2),
      bedrooms: Number(row["bedrooms"] ?? 0),
      beds: Number(row["beds"] ?? 0),
      bathrooms: Number(row["bathrooms"] ?? 0),
      features: Array.isArray(row["features"]) ? (row["features"] as string[]) : [],
      country: String(row["country"] ?? "Україна"),
      region: String(row["region"] ?? ""),
      city: String(row["city"] ?? ""),
      address: String(row["address"] ?? ""),
      lat: Number(row["lat"] ?? 0),
      lng: Number(row["lng"] ?? 0),
      photos: rawPhotos,
      amenities: amenitiesByListing.get(id) ?? [],
      price: Number(row["price"] ?? 0),
      currency: (row["currency"] === "EUR" || row["currency"] === "USD"
        ? row["currency"]
        : "UAH") as Listing["currency"],
      includedGuests: Number(row["included_guests"] ?? 2),
      extraGuestFee: Number(row["extra_guest_fee"] ?? 0),
      minNights: Number(row["min_nights"] ?? 1),
      deposit: Number(row["deposit"] ?? 0),
      cancellation: (row["cancellation"] === "flexible" || row["cancellation"] === "strict"
        ? row["cancellation"]
        : "moderate") as Listing["cancellation"],
      checkIn: String(row["check_in_time"] ?? "15:00"),
      checkOut: String(row["check_out_time"] ?? "11:00"),
      acceptedPaymentMethods:
        Array.isArray(row["accepted_payment_methods"]) &&
        (row["accepted_payment_methods"] as unknown[]).length > 0
          ? (row["accepted_payment_methods"] as DirectPaymentMethod[])
          : ["cash", "card_to_owner"],
      ...(typeof row["payment_instructions"] === "string"
        ? { paymentInstructions: row["payment_instructions"] }
        : {}),
      blockedDates: blockedByListing.get(id) ?? [],
      ...(blockedReasons ? { blockedReasons } : {}),
      seasonal: seasonalByListing.get(id) ?? [],
      rating: Number(row["rating"] ?? 0),
      reviewsCount: Number(row["reviews_count"] ?? 0),
      views: Number(row["views"] ?? 0),
      createdAt: String(row["created_at"] ?? nowIso()),
      updatedAt: String(row["updated_at"] ?? nowIso()),
      history: Array.isArray(row["history"]) ? (row["history"] as Listing["history"]) : [],
        ...(row["commission_override_pct"] !== null && row["commission_override_pct"] !== undefined
          ? { commissionOverridePct: Number(row["commission_override_pct"]) }
          : {}),
        ...(typeof row["deleted_at"] === "string" && row["deleted_at"]
          ? { deletedAt: row["deleted_at"] }
          : {}),
      };
    });
}

function mapBookingRow(row: Record<string, unknown>): Booking {
  const travelerUid =
    typeof row["traveler_auth_uid"] === "string" ? row["traveler_auth_uid"] : undefined;
  const hostUid = typeof row["host_auth_uid"] === "string" ? row["host_auth_uid"] : undefined;
  return {
    id: String(row["id"] ?? ""),
    listingId: String(row["listing_id"] ?? ""),
    travelerId: String(row["traveler_id"] ?? ""),
    ...(travelerUid ? { travelerUid } : {}),
    hostId: String(row["host_id"] ?? ""),
    ...(hostUid ? { hostUid } : {}),
    from: String(row["check_in"] ?? "").slice(0, 10),
    to: String(row["check_out"] ?? "").slice(0, 10),
    guests: Number(row["guests"] ?? 1),
    nights: Number(row["nights"] ?? 1),
    total: Number(row["total_amount"] ?? 0),
    commission: Number(row["commission_amount"] ?? 0),
    ...(row["commission_pct"] != null ? { commissionPct: Number(row["commission_pct"]) } : {}),
    ...(row["provider_fee_pct"] != null ? { providerFeePct: Number(row["provider_fee_pct"]) } : {}),
    ...(row["provider_fee"] != null ? { providerFee: Number(row["provider_fee"]) } : {}),
    ...(row["net_platform_revenue"] != null
      ? { netPlatformRevenue: Number(row["net_platform_revenue"]) }
      : {}),
    status: String(row["status"] ?? "pending") as BookingStatus,
    createdAt: String(row["created_at"] ?? nowIso()),
    ...(typeof row["expires_at"] === "string" ? { expiresAt: row["expires_at"] } : {}),
    paymentStatus: String(row["payment_status"] ?? "unpaid") as NonNullable<Booking["paymentStatus"]>,
    ...(typeof row["payment_order_id"] === "string"
      ? { paymentOrderId: row["payment_order_id"] }
      : {}),
    ...(typeof row["payment_provider"] === "string"
      ? { paymentProvider: row["payment_provider"] }
      : {}),
    ...(row["payment_mode"] === "live" || row["payment_mode"] === "test"
      ? { paymentMode: row["payment_mode"] }
      : {}),
    currency: (row["currency"] === "EUR" || row["currency"] === "USD"
      ? row["currency"]
      : "UAH") as NonNullable<Booking["currency"]>,
    ...(row["refund_amount"] != null ? { refundAmount: Number(row["refund_amount"]) } : {}),
    ...(typeof row["refund_ref"] === "string" ? { refundRef: row["refund_ref"] } : {}),
    ...(typeof row["refund_reason"] === "string" ? { refundReason: row["refund_reason"] } : {}),
    ...(String(row["status"] ?? "") === "rejected" && typeof row["refund_reason"] === "string"
      ? { rejectionReason: row["refund_reason"] }
      : {}),
    ...(row["payment_method"] === "cash" ||
    row["payment_method"] === "card_to_owner" ||
    row["payment_method"] === "other_agreed"
      ? { paymentMethod: row["payment_method"] as DirectPaymentMethod }
      : { paymentMethod: "cash" as DirectPaymentMethod }),
    ...(typeof row["host_payment_status"] === "string"
      ? { hostPaymentStatus: row["host_payment_status"] as HostPaymentStatus }
      : { hostPaymentStatus: "awaiting_onsite" as HostPaymentStatus }),
    ...(typeof row["host_payment_confirmed_at"] === "string"
      ? { hostPaymentConfirmedAt: row["host_payment_confirmed_at"] }
      : {}),
    ...(typeof row["host_payment_note"] === "string" && row["host_payment_note"]
      ? { hostPaymentNote: row["host_payment_note"] }
      : {}),
    ...(typeof row["checked_in_at"] === "string" ? { checkedInAt: row["checked_in_at"] } : {}),
    ...(typeof row["host_stay_confirmation"] === "string"
      ? { hostStayConfirmation: row["host_stay_confirmation"] as HostStayConfirmation }
      : {}),
    ...(typeof row["host_stay_confirmed_at"] === "string"
      ? { hostStayConfirmedAt: row["host_stay_confirmed_at"] }
      : {}),
    ...(typeof row["host_stay_note"] === "string" && row["host_stay_note"]
      ? { hostStayNote: row["host_stay_note"] }
      : {}),
    ...(typeof row["traveler_stay_confirmation"] === "string"
      ? { travelerStayConfirmation: row["traveler_stay_confirmation"] as TravelerStayConfirmation }
      : {}),
    ...(typeof row["traveler_stay_confirmed_at"] === "string"
      ? { travelerStayConfirmedAt: row["traveler_stay_confirmed_at"] }
      : {}),
    ...(typeof row["traveler_stay_note"] === "string" && row["traveler_stay_note"]
      ? { travelerStayNote: row["traveler_stay_note"] }
      : {}),
    ...(typeof row["stay_confirmation_requested_at"] === "string"
      ? { stayConfirmationRequestedAt: row["stay_confirmation_requested_at"] }
      : {}),
    ...(typeof row["stay_confirmation_deadline"] === "string"
      ? { stayConfirmationDeadline: row["stay_confirmation_deadline"] }
      : {}),
    ...(typeof row["dispute_type"] === "string" && row["dispute_type"]
      ? { disputeType: row["dispute_type"] as BookingDisputeType }
      : {}),
    ...(typeof row["dispute_reason"] === "string" && row["dispute_reason"]
      ? { disputeReason: row["dispute_reason"] }
      : {}),
    ...(typeof row["dispute_opened_by"] === "string" && row["dispute_opened_by"]
      ? { disputeOpenedBy: row["dispute_opened_by"] as Role }
      : {}),
    ...(typeof row["dispute_opened_at"] === "string"
      ? { disputeOpenedAt: row["dispute_opened_at"] }
      : {}),
    ...(typeof row["dispute_resolution"] === "string" && row["dispute_resolution"]
      ? { disputeResolution: row["dispute_resolution"] }
      : {}),
    ...(typeof row["dispute_resolved_by"] === "string" && row["dispute_resolved_by"]
      ? { disputeResolvedBy: row["dispute_resolved_by"] }
      : {}),
    ...(typeof row["dispute_resolved_at"] === "string"
      ? { disputeResolvedAt: row["dispute_resolved_at"] }
      : {}),
    ...(row["actual_nights"] != null ? { actualNights: Number(row["actual_nights"]) } : {}),
    ...(row["actual_total"] != null ? { actualTotal: Number(row["actual_total"]) } : {}),
    ...(row["is_test"] ? { isTest: true } : {}),
  };
}

function mapPaymentRow(row: Record<string, unknown>): Payment {
  const rawStatus = String(row["status"] ?? "pending");
  const mappedStatus: Payment["status"] =
    rawStatus === "paid" || rawStatus === "success"
      ? "success"
      : rawStatus === "failed" || rawStatus === "cancelled"
        ? "failed"
        : "pending";
  return {
    id: String(row["id"] ?? ""),
    bookingId: String(row["booking_id"] ?? ""),
    type: String(row["payment_type"] ?? "payment") as Payment["type"],
    amount: Number(row["amount"] ?? 0),
    status: mappedStatus,
    at: String(row["created_at"] ?? nowIso()),
    party: String(row["party"] ?? ""),
    ...(typeof row["traveler_auth_uid"] === "string"
      ? { travelerUid: row["traveler_auth_uid"] }
      : {}),
    ...(typeof row["host_auth_uid"] === "string" ? { hostUid: row["host_auth_uid"] } : {}),
    ...(typeof row["order_id"] === "string" ? { orderId: row["order_id"] } : {}),
    ...(typeof row["provider"] === "string" ? { provider: row["provider"] } : {}),
    ...(row["mode"] === "live" || row["mode"] === "test" ? { mode: row["mode"] } : {}),
    ...(typeof row["transaction_ref"] === "string" ? { transferRef: row["transaction_ref"] } : {}),
    currency: (row["currency"] === "EUR" || row["currency"] === "USD"
      ? row["currency"]
      : "UAH") as NonNullable<Payment["currency"]>,
    ...(row["is_test"] ? { isTest: true } : {}),
  };
}

function mapPayoutRow(row: Record<string, unknown>): PayoutRequest {
  return {
    id: String(row["id"] ?? ""),
    hostId: String(row["host_id"] ?? ""),
    hostUid: String(row["host_auth_uid"] ?? row["host_id"] ?? ""),
    hostName: String(row["host_name"] ?? ""),
    amount: Number(row["amount"] ?? 0),
    currency: (row["currency"] === "EUR" || row["currency"] === "USD"
      ? row["currency"]
      : "UAH") as PayoutRequest["currency"],
    method: row["method"] === "card" ? "card" : "iban",
    destination: String(row["destination"] ?? ""),
    ...(typeof row["okpo"] === "string" ? { okpo: row["okpo"] } : {}),
    recipientName: String(row["recipient_name"] ?? ""),
    status: String(row["status"] ?? "requested") as PayoutRequest["status"],
    transferRef: String(row["transfer_ref"] ?? ""),
    note: String(row["note"] ?? ""),
    requestedAt: String(row["requested_at"] ?? nowIso()),
    processedAt: String(row["processed_at"] ?? ""),
    processedBy: String(row["processed_by"] ?? ""),
    mode: row["mode"] === "provider_api" ? "provider_api" : "manual_bank",
  };
}

function mapReviewRow(row: Record<string, unknown>): Review {
  return {
    id: String(row["id"] ?? ""),
    listingId: String(row["listing_id"] ?? ""),
    authorId: String(row["author_id"] ?? ""),
    ...(typeof row["author_auth_uid"] === "string" ? { authorUid: row["author_auth_uid"] } : {}),
    ...(typeof row["host_auth_uid"] === "string" ? { hostUid: row["host_auth_uid"] } : {}),
    rating: Number(row["rating"] ?? 5),
    text: String(row["text"] ?? ""),
    at: String(row["created_at"] ?? nowIso()),
    status: String(row["status"] ?? "published") as Review["status"],
    complaint: String(row["complaint"] ?? ""),
    hiddenReason: String(row["hidden_reason"] ?? ""),
    reply: String(row["reply"] ?? ""),
  };
}

function mapNotificationRow(row: Record<string, unknown>): AppNotification {
  return {
    id: String(row["id"] ?? ""),
    userId: String(row["user_id"] ?? ""),
    userUid: String(row["user_auth_uid"] ?? row["user_id"] ?? ""),
    role: String(row["role"] ?? "traveler") as Role,
    event: String(row["event"] ?? "notice"),
    title: String(row["title"] ?? ""),
    body: String(row["body"] ?? ""),
    channel: row["channel"] === "email" ? "email" : "in_app",
    emailStatus: String(row["email_status"] ?? "not_applicable") as AppNotification["emailStatus"],
    ...(typeof row["email_to"] === "string" ? { emailTo: row["email_to"] } : {}),
    read: Boolean(row["is_read"]),
    createdAt: String(row["created_at"] ?? nowIso()),
    ...(typeof row["link"] === "string" ? { link: row["link"] } : {}),
    ...(row["is_test"] ? { isTest: true } : {}),
  };
}

function mapHostNoticesFromNotifications(notifs: AppNotification[]): HostNotice[] {
  return notifs
    .filter((n) => n.role === "host")
    .map((n) => ({
      id: n.id,
      hostId: n.userId,
      hostUid: n.userUid,
      text: n.body || n.title,
      at: n.createdAt,
      read: n.read,
    }));
}

function mapMessagesToThreads(rows: Record<string, unknown>[]): Thread[] {
  const map = new Map<string, Thread>();
  for (const row of rows) {
    const threadId = String(row["thread_id"] ?? "");
    if (!threadId) continue;
    const existing = map.get(threadId);
    const msg = {
      from: (row["sender_role"] === "host" ? "host" : "guest") as "guest" | "host",
      text: String(row["body"] ?? ""),
      at: String(row["created_at"] ?? nowIso()),
    };
    if (existing) {
      existing.messages.push(msg);
      if (!row["is_read"] && msg.from === "guest") {
        existing.unread = true;
      }
    } else {
      map.set(threadId, {
        id: threadId,
        listingId: String(row["listing_id"] ?? ""),
        travelerId: String(row["traveler_id"] ?? ""),
        ...(typeof row["traveler_auth_uid"] === "string"
          ? { travelerUid: row["traveler_auth_uid"] }
          : {}),
        hostId: String(row["host_id"] ?? ""),
        ...(typeof row["host_auth_uid"] === "string" ? { hostUid: row["host_auth_uid"] } : {}),
        unread: !row["is_read"] && msg.from === "guest",
        messages: [msg],
      });
    }
  }
  return Array.from(map.values());
}

function mapTicketRow(row: Record<string, unknown>): Ticket {
  return {
    id: String(row["id"] ?? ""),
    userId: String(row["user_id"] ?? ""),
    ...(typeof row["user_auth_uid"] === "string" ? { userUid: row["user_auth_uid"] } : {}),
    from: row["sender_role"] === "host" ? "host" : "traveler",
    subject: String(row["subject"] ?? ""),
    status: String(row["status"] ?? "open") as Ticket["status"],
    updatedAt: String(row["updated_at"] ?? nowIso()),
    messages: Array.isArray(row["messages"]) ? (row["messages"] as Ticket["messages"]) : [],
  };
}

function mapAuditRow(row: Record<string, unknown>): AuditEntry {
  return {
    id: String(row["id"] ?? ""),
    at: String(row["created_at"] ?? nowIso()),
    actor: String(row["actor_name"] ?? "Адміністратор"),
    ...(typeof row["actor_auth_uid"] === "string" ? { actorUid: row["actor_auth_uid"] } : {}),
    action: String(row["action"] ?? ""),
    target: String(row["target_id"] ?? ""),
    result: row["result"] === "denied" ? "denied" : "success",
  };
}

function mapSettingsRow(row: Record<string, unknown> | null): {
  settings: Settings;
  disabledCategories: CategoryId[];
  regions: Region[];
  legalDocs: LegalDocument[];
} | null {
  if (!row) return null;
  const fallback = buildSeed();
  return {
    settings: {
      platformName: String(row["platform_name"] ?? fallback.settings.platformName),
      supportEmail: String(row["support_email"] ?? fallback.settings.supportEmail),
      defaultCurrency: (row["default_currency"] === "EUR" || row["default_currency"] === "USD"
        ? row["default_currency"]
        : "UAH") as Settings["defaultCurrency"],
      commissionPct: Number(row["commission_pct"] ?? fallback.settings.commissionPct),
      providerFeePct: Number(row["provider_fee_pct"] ?? fallback.settings.providerFeePct ?? 2),
      categoryCommissions:
        row["category_commissions"] && typeof row["category_commissions"] === "object"
          ? (row["category_commissions"] as NonNullable<Settings["categoryCommissions"]>)
          : {},
      premoderation: Boolean(row["premoderation"] ?? false),
      minPhotos: Number(row["min_photos"] ?? 3),
      maxPhotos: Number(row["max_photos"] ?? 10),
      minDescription: Number(row["min_description"] ?? 60),
      moderationSlaHours: Number(row["moderation_sla_hours"] ?? 24),
      autoFlagComplaints: Boolean(row["auto_flag_complaints"] ?? true),
      notifyNewListing: Boolean(row["notify_new_listing"] ?? true),
      notifyComplaint: Boolean(row["notify_complaint"] ?? true),
      notifyPayout: Boolean(row["notify_payout"] ?? false),
      notifyDigest: Boolean(row["notify_digest"] ?? true),
      showDemoListings: row["show_demo_listings"] !== false,
      testModeEnabled: row["test_mode_enabled"] !== false,
      livePaymentsEnabled: false,
      commissionDueDays: Number(row["commission_due_days"] ?? 14),
      overdueRestrictionDays: Number(row["overdue_restriction_days"] ?? 14),
      stayConfirmationWindowDays: Number(row["stay_confirmation_window_days"] ?? 5),
      hostCommissionOnlinePayEnabled: row["host_commission_online_pay_enabled"] === true,
      ...(() => {
        const req =
          row["operator_requisites"] && typeof row["operator_requisites"] === "object"
            ? (row["operator_requisites"] as Record<string, unknown>)
            : null;
        if (!req) return {};
        return {
          ...(typeof req["operatorLegalName"] === "string"
            ? { operatorLegalName: req["operatorLegalName"] }
            : {}),
          ...(typeof req["operatorStatus"] === "string"
            ? { operatorStatus: req["operatorStatus"] }
            : {}),
          ...(typeof req["operatorEdrpou"] === "string"
            ? { operatorEdrpou: req["operatorEdrpou"] }
            : {}),
          ...(typeof req["operatorAddress"] === "string"
            ? { operatorAddress: req["operatorAddress"] }
            : {}),
          ...(typeof req["operatorContactEmail"] === "string"
            ? { operatorContactEmail: req["operatorContactEmail"] }
            : {}),
        };
      })(),
    },
    disabledCategories: Array.isArray(row["disabled_categories"])
      ? (row["disabled_categories"] as CategoryId[])
      : [],
    regions:
      Array.isArray(row["regions"]) && row["regions"].length > 0
        ? (row["regions"] as Region[])
        : fallback.regions,
    legalDocs:
      Array.isArray(row["legal_docs"]) && row["legal_docs"].length > 0
        ? (row["legal_docs"] as LegalDocument[])
        : DEFAULT_LEGAL_DOCS,
  };
}

function mapLegalVersionRow(row: Record<string, unknown>): LegalDocumentVersion {
  return {
    id: String(row["id"] ?? ""),
    slug: String(row["slug"] ?? "terms") as LegalDocSlug,
    title: String(row["title"] ?? ""),
    version: String(row["version"] ?? ""),
    effectiveDate: String(row["effective_date"] ?? "").slice(0, 10),
    summary: String(row["summary"] ?? ""),
    content: String(row["content"] ?? ""),
    isMandatory: Boolean(row["is_mandatory"]),
    requiresLawyerReview: false,
    audience:
      row["audience"] === "host" || row["audience"] === "traveler"
        ? (row["audience"] as "host" | "traveler")
        : "all",
    publishedAt: String(row["created_at"] ?? nowIso()),
    publishedBy: String(row["published_by"] ?? "Адміністратор"),
  };
}

function mapUserConsentRow(row: Record<string, unknown>): UserLegalConsent {
  const userUid = typeof row["auth_user_id"] === "string" ? row["auth_user_id"] : undefined;
  return {
    id: String(row["id"] ?? ""),
    userId: String(row["user_id"] ?? ""),
    ...(userUid ? { userUid } : {}),
    documentSlug: String(row["document_slug"] ?? "terms") as UserLegalConsent["documentSlug"],
    documentTitle: String(row["document_title"] ?? ""),
    documentVersion: String(row["document_version"] ?? ""),
    consentType: String(row["consent_type"] ?? "mandatory_registration") as LegalConsentType,
    accepted: row["accepted"] !== false,
    ...(typeof row["effective_date"] === "string"
      ? { effectiveDate: row["effective_date"].slice(0, 10) }
      : {}),
    acceptedAt: String(row["accepted_at"] ?? nowIso()),
  };
}

function mapBookingLocks(rows: Record<string, unknown>[]): BookingLock[] {
  return rows
    .filter((r) => r["status"] === "booked")
    .map((r) => {
      const listingId = String(r["listing_id"] ?? "");
      const date = String(r["day"] ?? "").slice(0, 10);
      return {
        id: `${listingId}_${date}`,
        listingId,
        bookingId: String(r["booking_id"] ?? ""),
        date,
        hostUid: String(r["host_auth_uid"] ?? ""),
      };
    });
}

function mapCommissionEntryRow(row: Record<string, unknown>): CommissionEntry {
  return {
    id: String(row["id"] ?? ""),
    bookingId: String(row["booking_id"] ?? ""),
    listingId: String(row["listing_id"] ?? ""),
    hostId: String(row["host_id"] ?? ""),
    ...(typeof row["host_auth_uid"] === "string" ? { hostUid: row["host_auth_uid"] } : {}),
    bookingTotal: Number(row["booking_total"] ?? 0),
    commissionPct: Number(row["commission_pct"] ?? 0),
    commissionAmount: Number(row["commission_amount"] ?? 0),
    paidAmount: Number(row["paid_amount"] ?? 0),
    currency: (row["currency"] === "EUR" || row["currency"] === "USD"
      ? row["currency"]
      : "UAH") as CommissionEntry["currency"],
    status: String(row["status"] ?? "unpaid") as CommissionEntryStatus,
    accruedAt: String(row["accrued_at"] ?? nowIso()),
    dueAt: String(row["due_at"] ?? toISODate(new Date())).slice(0, 10),
    ...(typeof row["paid_at"] === "string" ? { paidAt: row["paid_at"] } : {}),
    ...(typeof row["adjustment_reason"] === "string" && row["adjustment_reason"]
      ? { adjustmentReason: row["adjustment_reason"] }
      : {}),
    ...(typeof row["adjusted_by"] === "string" && row["adjusted_by"]
      ? { adjustedBy: row["adjusted_by"] }
      : {}),
    ...(typeof row["adjusted_at"] === "string" ? { adjustedAt: row["adjusted_at"] } : {}),
    createdAt: String(row["created_at"] ?? nowIso()),
    updatedAt: String(row["updated_at"] ?? nowIso()),
  };
}

function mapCommissionPaymentRow(row: Record<string, unknown>): CommissionPayment {
  return {
    id: String(row["id"] ?? ""),
    commissionEntryId: String(row["commission_entry_id"] ?? ""),
    bookingId: String(row["booking_id"] ?? ""),
    hostId: String(row["host_id"] ?? ""),
    ...(typeof row["host_auth_uid"] === "string" ? { hostUid: row["host_auth_uid"] } : {}),
    amount: Number(row["amount"] ?? 0),
    currency: (row["currency"] === "EUR" || row["currency"] === "USD"
      ? row["currency"]
      : "UAH") as CommissionPayment["currency"],
    paymentDate: String(row["payment_date"] ?? toISODate(new Date())).slice(0, 10),
    reference: String(row["reference"] ?? ""),
    note: String(row["note"] ?? ""),
    confirmedBy: String(row["confirmed_by"] ?? "Адміністратор"),
    ...(typeof row["confirmed_by_uid"] === "string"
      ? { confirmedByUid: row["confirmed_by_uid"] }
      : {}),
    createdAt: String(row["created_at"] ?? nowIso()),
  };
}

function mapCommissionRateChangeRow(row: Record<string, unknown>): CommissionRateChange {
  return {
    id: String(row["id"] ?? ""),
    scope: String(row["scope"] ?? "global") as CommissionRateChange["scope"],
    ...(typeof row["target_id"] === "string" ? { targetId: row["target_id"] } : {}),
    targetLabel: String(row["target_label"] ?? ""),
    oldPct: row["old_pct"] != null ? Number(row["old_pct"]) : null,
    newPct: row["new_pct"] != null ? Number(row["new_pct"]) : null,
    reason: String(row["reason"] ?? ""),
    changedBy: String(row["changed_by"] ?? "Адміністратор"),
    ...(typeof row["changed_by_uid"] === "string" ? { changedByUid: row["changed_by_uid"] } : {}),
    changedAt: String(row["changed_at"] ?? nowIso()),
  };
}

// ---------- Public & Authenticated Data Loaders ----------

export interface PublicCatalogLoadResult {
  dbSeeded: boolean;
  bookingLocks: BookingLock[];
  state: Partial<AppState>;
}

export async function loadPublicCatalog(): Promise<PublicCatalogLoadResult> {
  if (!isSupabaseConfigured()) {
    return { dbSeeded: false, bookingLocks: [], state: {} };
  }
  const client = getClient();

  const [settingsRes, listingsRes, photosRes, amenitiesRes, seasonalRes, availRes, reviewsRes, hostsRes] =
    await Promise.all([
      client.from("platform_settings").select("*").eq("id", "platform").maybeSingle(),
      client.from("listings").select("*").in("status", ["published", "demo"]).neq("status", "deleted"),
      client.from("listing_photos").select("*"),
      client.from("listing_amenities").select("*"),
      client.from("seasonal_prices").select("*"),
      client.from("availability").select("*"),
      client.from("reviews").select("*").eq("status", "published").order("created_at", { ascending: false }),
      client.from("public_host_profiles").select("*"),
    ]);

  const mappedSettings = mapSettingsRow((settingsRes.data as Record<string, unknown> | null) ?? null);
  const listingRows = (listingsRes.data ?? []) as Record<string, unknown>[];
  const dbSeeded = Boolean(mappedSettings || listingRows.length > 0);
  if (!dbSeeded) {
    return { dbSeeded: false, bookingLocks: [], state: {} };
  }

  const availRows = (availRes.data ?? []) as Record<string, unknown>[];
  const listings = mapListingRows(
    listingRows,
    (photosRes.data ?? []) as Record<string, unknown>[],
    (amenitiesRes.data ?? []) as Record<string, unknown>[],
    (seasonalRes.data ?? []) as Record<string, unknown>[],
    availRows,
  );
  const reviews = ((reviewsRes.data ?? []) as Record<string, unknown>[]).map(mapReviewRow);
  const users = ((hostsRes.data ?? []) as Record<string, unknown>[]).map(mapPublicHostRow);

  return {
    dbSeeded: true,
    bookingLocks: mapBookingLocks(availRows),
    state: {
      ...(mappedSettings ?? {}),
      listings,
      reviews,
      users,
    },
  };
}

export interface AuthenticatedLoadResult {
  dbSeeded: boolean;
  isAdmin: boolean;
  currentUserRecord: User;
  favorites: string[];
  draft: Draft | null;
  bookingLocks: BookingLock[];
  state: Partial<AppState>;
}

export async function loadAuthenticatedUserData(
  authUser: SupabaseAuthUser,
): Promise<AuthenticatedLoadResult> {
  const client = getClient();

  // Look up existing profile by auth_user_id or id without .maybeSingle() (avoids PGRST116 if legacy duplicates exist)
  const pickBestRow = (rows: Record<string, unknown>[]): Record<string, unknown> | null => {
    if (!rows.length) return null;
    const sorted = [...rows].sort((a, b) => {
      const aAdmin = a["role"] === "admin" && a["status"] !== "blocked" ? 0 : 1;
      const bAdmin = b["role"] === "admin" && b["status"] !== "blocked" ? 0 : 1;
      if (aAdmin !== bAdmin) return aAdmin - bAdmin;
      const aUid = a["auth_user_id"] === authUser.uid ? 0 : 1;
      const bUid = b["auth_user_id"] === authUser.uid ? 0 : 1;
      if (aUid !== bUid) return aUid - bUid;
      const aId = a["id"] === authUser.uid ? 0 : 1;
      const bId = b["id"] === authUser.uid ? 0 : 1;
      return aId - bId;
    });
    return sorted[0] ?? null;
  };

  const existingRes = await client
    .from("profiles")
    .select("*")
    .or(`auth_user_id.eq.${authUser.uid},id.eq.${authUser.uid}`)
    .limit(5);

  let profileRow: Record<string, unknown> | null = pickBestRow(
    (existingRes.data ?? []) as Record<string, unknown>[],
  );

  if (!profileRow) {
    const initialRole: Role = authUser.requestedRole === "host" ? "host" : "traveler";
    const insertPayload: Record<string, unknown> = {
      id: authUser.uid,
      auth_user_id: authUser.uid,
      role: initialRole,
      can_host: initialRole === "host",
      status: "active",
      full_name: authUser.displayName ?? authUser.email?.split("@")[0] ?? "Користувач",
      email: authUser.email ?? "",
      avatar_url: authUser.photoURL ?? null,
      joined_at: toISODate(new Date()),
      last_active_at: new Date().toISOString(),
    };
    let insertRes = await client.from("profiles").insert(insertPayload).select("*").maybeSingle();
    if (insertRes.error && /column|schema cache/i.test(insertRes.error.message)) {
      delete insertPayload["can_host"];
      insertRes = await client.from("profiles").insert(insertPayload).select("*").maybeSingle();
    }
    if (insertRes.data) {
      profileRow = insertRes.data as Record<string, unknown>;
    } else {
      // If a concurrent signup trigger already created the row, re-read it without modifying role
      const reread = await client
        .from("profiles")
        .select("*")
        .or(`auth_user_id.eq.${authUser.uid},id.eq.${authUser.uid}`)
        .limit(5);
      profileRow = pickBestRow((reread.data ?? []) as Record<string, unknown>[]);
    }
  }

  const fallbackRole: Role = authUser.requestedRole === "host" ? "host" : "traveler";
  const currentUserRecord: User = profileRow
    ? mapProfileRow(profileRow as Record<string, unknown>)
    : {
        id: authUser.uid,
        uid: authUser.uid,
        name: authUser.displayName ?? authUser.email?.split("@")[0] ?? "Користувач",
        email: authUser.email ?? "",
        phone: "",
        role: fallbackRole,
        canHost: fallbackRole === "host",
        status: "active",
        city: "",
        joinedAt: toISODate(new Date()),
        lastActive: nowIso(),
        about: "",
        activity: [],
      };

  const isAdmin = currentUserRecord.role === "admin" && currentUserRecord.status === "active";
  const draft =
    profileRow && typeof (profileRow as Record<string, unknown>)["draft"] === "object"
      ? ((profileRow as Record<string, unknown>)["draft"] as Draft | null)
      : null;

  const [
    settingsRes,
    listingsRes,
    photosRes,
    amenitiesRes,
    seasonalRes,
    availRes,
    bookingsRes,
    paymentsRes,
    payoutsRes,
    notifsRes,
    messagesRes,
    reviewsRes,
    ticketsRes,
    favsRes,
    usersRes,
    auditRes,
    legalVersionsRes,
    legalConsentsRes,
    commissionEntriesRes,
    commissionPaymentsRes,
    commissionRateHistoryRes,
  ] = await Promise.all([
    client.from("platform_settings").select("*").eq("id", "platform").maybeSingle(),
    client.from("listings").select("*").neq("status", "deleted"),
    client.from("listing_photos").select("*"),
    client.from("listing_amenities").select("*"),
    client.from("seasonal_prices").select("*"),
    client.from("availability").select("*"),
    client.from("bookings").select("*").order("created_at", { ascending: false }),
    client.from("payments").select("*").order("created_at", { ascending: false }),
    client.from("owner_payouts").select("*").order("requested_at", { ascending: false }),
    client.from("notifications").select("*").order("created_at", { ascending: false }).limit(200),
    client.from("messages").select("*").order("created_at", { ascending: true }),
    client.from("reviews").select("*").order("created_at", { ascending: false }),
    client.from("support_requests").select("*").order("updated_at", { ascending: false }),
    client.from("favorites").select("listing_id").eq("user_id", currentUserRecord.id),
    isAdmin
      ? client.from("profiles").select("*")
      : client.from("public_host_profiles").select("*"),
    isAdmin
      ? client.from("admin_logs").select("*").order("created_at", { ascending: false }).limit(200)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    client
      .from("legal_document_versions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200)
      .then((r) => (r.error ? { data: [] as Record<string, unknown>[] } : r)),
    client
      .from("user_legal_consents")
      .select("*")
      .order("accepted_at", { ascending: false })
      .limit(300)
      .then((r) => (r.error ? { data: [] as Record<string, unknown>[] } : r)),
    client
      .from("commission_entries")
      .select("*")
      .order("accrued_at", { ascending: false })
      .limit(500)
      .then((r) => (r.error ? { data: [] as Record<string, unknown>[] } : r)),
    client
      .from("commission_payments")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500)
      .then((r) => (r.error ? { data: [] as Record<string, unknown>[] } : r)),
    isAdmin
      ? client
          .from("commission_rate_history")
          .select("*")
          .order("changed_at", { ascending: false })
          .limit(200)
          .then((r) => (r.error ? { data: [] as Record<string, unknown>[] } : r))
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);

  const mappedSettings = mapSettingsRow((settingsRes.data as Record<string, unknown> | null) ?? null);
  const listingRows = (listingsRes.data ?? []) as Record<string, unknown>[];
  const dbSeeded = Boolean(mappedSettings || listingRows.length > 0);
  const availRows = (availRes.data ?? []) as Record<string, unknown>[];

  const listings = mapListingRows(
    listingRows,
    (photosRes.data ?? []) as Record<string, unknown>[],
    (amenitiesRes.data ?? []) as Record<string, unknown>[],
    (seasonalRes.data ?? []) as Record<string, unknown>[],
    availRows,
  );
  const bookings = ((bookingsRes.data ?? []) as Record<string, unknown>[]).map(mapBookingRow);
  const payments = ((paymentsRes.data ?? []) as Record<string, unknown>[]).map(mapPaymentRow);
  const payoutRequests = ((payoutsRes.data ?? []) as Record<string, unknown>[]).map(mapPayoutRow);
  const commissionEntries = (
    (commissionEntriesRes.data ?? []) as Record<string, unknown>[]
  ).map(mapCommissionEntryRow);
  const commissionPayments = (
    (commissionPaymentsRes.data ?? []) as Record<string, unknown>[]
  ).map(mapCommissionPaymentRow);
  const commissionRateHistory = (
    (commissionRateHistoryRes.data ?? []) as Record<string, unknown>[]
  ).map(mapCommissionRateChangeRow);
  const notifications = ((notifsRes.data ?? []) as Record<string, unknown>[]).map(mapNotificationRow);
  const notices = mapHostNoticesFromNotifications(notifications);
  const threads = mapMessagesToThreads((messagesRes.data ?? []) as Record<string, unknown>[]);
  const reviews = ((reviewsRes.data ?? []) as Record<string, unknown>[]).map(mapReviewRow);
  const tickets = ((ticketsRes.data ?? []) as Record<string, unknown>[]).map(mapTicketRow);
  const favorites = ((favsRes.data ?? []) as Record<string, unknown>[]).map((r) =>
    String(r["listing_id"] ?? ""),
  );
  const audit = ((auditRes.data ?? []) as Record<string, unknown>[]).map(mapAuditRow);
  const legalDocVersions = ((legalVersionsRes.data ?? []) as Record<string, unknown>[]).map(
    mapLegalVersionRow,
  );
  const legalConsents = ((legalConsentsRes.data ?? []) as Record<string, unknown>[]).map(
    mapUserConsentRow,
  );

  const rawUsers = ((usersRes.data ?? []) as Record<string, unknown>[]).map((r) =>
    isAdmin ? mapProfileRow(r) : mapPublicHostRow(r),
  );
  const users = [
    ...rawUsers.filter((u) => u.id !== currentUserRecord.id),
    currentUserRecord,
  ];

  return {
    dbSeeded,
    isAdmin,
    currentUserRecord,
    favorites,
    draft,
    bookingLocks: mapBookingLocks(availRows),
    state: {
      role: currentUserRecord.role,
      ...(mappedSettings ?? {}),
      listings,
      bookings,
      payments,
      payoutRequests,
      commissionEntries,
      commissionPayments,
      commissionRateHistory,
      notifications,
      notices,
      threads,
      reviews,
      tickets,
      users,
      audit,
      legalDocVersions,
      legalConsents,
    },
  };
}

// ---------- Realtime Subscriptions ----------

export function subscribePublicCatalogUpdates(
  onRefresh: () => void,
): () => void {
  const client = getSupabaseBrowserClient();
  if (!client) return () => {};

  const channel: RealtimeChannel = client
    .channel("rovela-public-catalog")
    .on("postgres_changes", { event: "*", schema: "public", table: "listings" }, () => onRefresh())
    .on("postgres_changes", { event: "*", schema: "public", table: "availability" }, () => onRefresh())
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export function subscribeLiveUpdates(
  uid: string,
  _isAdmin: boolean,
  onRefresh: () => void,
): () => void {
  const client = getSupabaseBrowserClient();
  if (!client) return () => {};

  let timer: ReturnType<typeof setTimeout> | null = null;
  const debounced = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => onRefresh(), 350);
  };

  const channel: RealtimeChannel = client
    .channel(`rovela-live-${uid}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "listings" }, debounced)
    .on("postgres_changes", { event: "*", schema: "public", table: "bookings" }, debounced)
    .on("postgres_changes", { event: "*", schema: "public", table: "availability" }, debounced)
    .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, debounced)
    .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, debounced)
    .on("postgres_changes", { event: "*", schema: "public", table: "payments" }, debounced)
    .on("postgres_changes", { event: "*", schema: "public", table: "owner_payouts" }, debounced)
    .on("postgres_changes", { event: "*", schema: "public", table: "commission_entries" }, debounced)
    .on("postgres_changes", { event: "*", schema: "public", table: "commission_payments" }, debounced)
    .on("postgres_changes", { event: "*", schema: "public", table: "reviews" }, debounced)
    .on("postgres_changes", { event: "*", schema: "public", table: "support_requests" }, debounced)
    .subscribe();

  return () => {
    if (timer) clearTimeout(timer);
    void client.removeChannel(channel);
  };
}

// ---------- Persistence Writers ----------

export async function persistAuditOnly(entry: AuditEntry, actorUid?: string): Promise<void> {
  const client = getClient();
  const { error } = await client.from("admin_logs").insert({
    id: entry.id,
    actor_id: actorUid ?? entry.actorUid ?? null,
    actor_auth_uid: actorUid ?? entry.actorUid ?? null,
    actor_name: entry.actor,
    action: entry.action,
    target_type: "platform",
    target_id: entry.target,
    result: entry.result,
    created_at: entry.at,
  });
  if (error) throw new Error(error.message);
}

export async function persistUserFields(
  profileId: string,
  patch: Partial<{
    name: string;
    phone: string;
    city: string;
    about: string;
    role: Role;
    canHost: boolean;
    status: User["status"];
    activity: User["activity"];
    payoutSettings: User["payoutSettings"];
    legalAcceptedAt: string;
    legalVersion: string;
    hostTermsAcceptedAt: string;
    hostTermsVersion: string;
    marketingConsent: boolean;
    marketingConsentUpdatedAt: string;
    lastActive: string;
    isTester: boolean;
    avatarUrl: string;
  }>,
): Promise<void> {
  const client = getClient();
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload["full_name"] = patch.name;
  if (patch.phone !== undefined) payload["phone"] = patch.phone;
  if (patch.city !== undefined) payload["city"] = patch.city;
  if (patch.about !== undefined) payload["about"] = patch.about;
  if (patch.role !== undefined) payload["role"] = patch.role;
  if (patch.canHost !== undefined) payload["can_host"] = patch.canHost;
  if (patch.status !== undefined) payload["status"] = patch.status;
  if (patch.activity !== undefined) payload["activity"] = patch.activity;
  if (patch.payoutSettings !== undefined) payload["payout_settings"] = patch.payoutSettings;
  if (patch.legalAcceptedAt !== undefined) payload["legal_accepted_at"] = patch.legalAcceptedAt;
  if (patch.legalVersion !== undefined) payload["legal_version"] = patch.legalVersion;
  if (patch.hostTermsAcceptedAt !== undefined)
    payload["host_terms_accepted_at"] = patch.hostTermsAcceptedAt;
  if (patch.hostTermsVersion !== undefined) payload["host_terms_version"] = patch.hostTermsVersion;
  if (patch.marketingConsent !== undefined) payload["marketing_consent"] = patch.marketingConsent;
  if (patch.marketingConsentUpdatedAt !== undefined)
    payload["marketing_consent_updated_at"] = patch.marketingConsentUpdatedAt;
  if (patch.lastActive !== undefined) payload["last_active_at"] = patch.lastActive;
  if (patch.isTester !== undefined) payload["is_tester"] = patch.isTester;
  if (patch.avatarUrl !== undefined) payload["avatar_url"] = patch.avatarUrl || null;

  if (Object.keys(payload).length === 0) return;
  const { error } = await client.from("profiles").update(payload).eq("id", profileId);
  if (error) {
    // Graceful fallback if migration 0008 / 0010 columns aren't applied yet
    if (/column|schema cache/i.test(error.message)) {
      delete payload["can_host"];
      delete payload["host_terms_accepted_at"];
      delete payload["host_terms_version"];
      delete payload["marketing_consent"];
      delete payload["marketing_consent_updated_at"];
      if (Object.keys(payload).length === 0) return;
      const retry = await client.from("profiles").update(payload).eq("id", profileId);
      if (retry.error) throw new Error(retry.error.message);
      return;
    }
    throw new Error(error.message);
  }
}

export async function persistUserLegalConsents(consents: UserLegalConsent[]): Promise<void> {
  if (!consents.length) return;
  const client = getClient();
  const rows = consents.map((c) => ({
    id: c.id,
    user_id: c.userId,
    auth_user_id: c.userUid ?? c.userId,
    document_slug: c.documentSlug,
    document_title: c.documentTitle,
    document_version: c.documentVersion,
    consent_type: c.consentType,
    accepted: c.accepted,
    effective_date: c.effectiveDate || null,
    accepted_at: c.acceptedAt,
  }));
  const { error } = await client.from("user_legal_consents").insert(rows);
  if (error && !/does not exist|schema cache|relation/i.test(error.message)) {
    throw new Error(error.message);
  }
}

export async function persistLegalDocumentVersion(version: LegalDocumentVersion): Promise<void> {
  const client = getClient();
  const { error } = await client.from("legal_document_versions").insert({
    id: version.id,
    slug: version.slug,
    title: version.title,
    version: version.version,
    effective_date: version.effectiveDate,
    summary: version.summary,
    content: version.content,
    is_mandatory: version.isMandatory,
    requires_lawyer_review: version.requiresLawyerReview,
    audience: version.audience,
    published_by: version.publishedBy,
    created_at: version.publishedAt,
  });
  if (error && !/does not exist|schema cache|relation/i.test(error.message)) {
    throw new Error(error.message);
  }
}

export async function persistFavorites(userId: string, listingId: string, isAdded: boolean): Promise<void> {
  const client = getClient();
  if (isAdded) {
    const { error } = await client
      .from("favorites")
      .upsert({ user_id: userId, listing_id: listingId }, { onConflict: "user_id,listing_id" });
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client
      .from("favorites")
      .delete()
      .eq("user_id", userId)
      .eq("listing_id", listingId);
    if (error) throw new Error(error.message);
  }
}

export async function persistDraft(userId: string, draft: Draft | null): Promise<void> {
  const client = getClient();
  const { error } = await client
    .from("profiles")
    .update({ draft })
    .eq("id", userId);
  if (error) throw new Error(error.message);
}

export async function persistListing(
  listing: Listing,
  _isNew: boolean,
  notice?: HostNotice,
  auditEntry?: AuditEntry,
  actorUid?: string,
): Promise<void> {
  const client = getClient();
  const row = {
    id: listing.id,
    host_id: listing.hostId,
    host_auth_uid: listing.hostUid ?? null,
    category: listing.category,
    status: listing.status,
    is_demo: Boolean(listing.isDemo),
    is_test: Boolean(listing.isTest),
    title: listing.title,
    description: listing.description,
    guests: listing.guests,
    sleeps: listing.sleeps,
    bedrooms: listing.bedrooms,
    beds: listing.beds,
    bathrooms: listing.bathrooms,
    features: listing.features,
    country: listing.country,
    region: listing.region,
    city: listing.city,
    address: listing.address,
    lat: listing.lat,
    lng: listing.lng,
    price: listing.price,
    currency: listing.currency,
    included_guests: listing.includedGuests,
    extra_guest_fee: listing.extraGuestFee,
    min_nights: listing.minNights,
    deposit: listing.deposit,
    cancellation: listing.cancellation,
    check_in_time: listing.checkIn,
    check_out_time: listing.checkOut,
    accepted_payment_methods:
      listing.acceptedPaymentMethods && listing.acceptedPaymentMethods.length > 0
        ? listing.acceptedPaymentMethods
        : ["cash", "card_to_owner"],
    payment_instructions: listing.paymentInstructions ?? "",
    paused_by: listing.pausedBy,
    moderation_note: listing.moderationNote,
    commission_override_pct: listing.commissionOverridePct ?? null,
    rating: listing.rating,
    reviews_count: listing.reviewsCount,
    views: listing.views,
    history: listing.history,
  };

  let { error } = await client.from("listings").upsert(row, { onConflict: "id" });
  if (error && /accepted_payment_methods|payment_instructions|schema cache|column/i.test(error.message)) {
    const legacyRow = { ...row } as Record<string, unknown>;
    delete legacyRow["accepted_payment_methods"];
    delete legacyRow["payment_instructions"];
    const retry = await client.from("listings").upsert(legacyRow, { onConflict: "id" });
    error = retry.error;
  }
  if (error) throw new Error(error.message);

  // Sync listing_photos
  await client.from("listing_photos").delete().eq("listing_id", listing.id);
  if (listing.photos.length > 0) {
    await client.from("listing_photos").insert(
      listing.photos.map((url, idx) => ({
        listing_id: listing.id,
        storage_bucket: "listing-photos",
        url,
        sort_order: idx,
        is_cover: idx === 0,
      })),
    );
  }

  // Sync listing_amenities
  await client.from("listing_amenities").delete().eq("listing_id", listing.id);
  if (listing.amenities.length > 0) {
    await client.from("listing_amenities").insert(
      listing.amenities.map((code) => ({ listing_id: listing.id, amenity_code: code })),
    );
  }

  // Sync seasonal_prices
  await client.from("seasonal_prices").delete().eq("listing_id", listing.id);
  if (listing.seasonal.length > 0) {
    await client.from("seasonal_prices").insert(
      listing.seasonal.map((sp) => ({
        id: sp.id,
        listing_id: listing.id,
        label: sp.label?.trim() || (sp.from === sp.to ? "Ціна на дату" : "Сезонна ціна"),
        start_date: sp.from,
        end_date: sp.to,
        nightly_price: sp.price,
      })),
    );
  }

  // Sync host-blocked calendar dates in availability (never touch booked locks!)
  await client
    .from("availability")
    .delete()
    .eq("listing_id", listing.id)
    .eq("status", "blocked");
  if (listing.blockedDates.length > 0) {
    const withReasonRows = listing.blockedDates.map((day) => ({
      listing_id: listing.id,
      day,
      status: "blocked",
      host_auth_uid: listing.hostUid ?? null,
      reason: listing.blockedReasons?.[day] ?? "",
    }));
    const { error: avErr } = await client
      .from("availability")
      .upsert(withReasonRows, { onConflict: "listing_id,day", ignoreDuplicates: true });
    // Graceful fallback if migration 0011 (`availability.reason`) has not been applied yet
    if (avErr && /reason|schema cache|column/i.test(avErr.message)) {
      await client.from("availability").upsert(
        listing.blockedDates.map((day) => ({
          listing_id: listing.id,
          day,
          status: "blocked",
          host_auth_uid: listing.hostUid ?? null,
        })),
        { onConflict: "listing_id,day", ignoreDuplicates: true },
      );
    }
  }

  if (notice) {
    await persistAppNotification({
      id: notice.id,
      userId: notice.hostId,
      userUid: notice.hostUid ?? notice.hostId,
      role: "host",
      event: "listing_update",
      title: "Оновлення об'єкта",
      body: notice.text,
      channel: "in_app",
      emailStatus: "not_applicable",
      read: notice.read,
      createdAt: notice.at,
      link: "/host/listings",
    });
  }

  if (auditEntry) {
    await persistAuditOnly(auditEntry, actorUid);
  }
}

export async function persistArchiveListing(
  id: string,
  archive: boolean,
): Promise<void> {
  const client = getClient();
  const rpcRes = await client.rpc("host_archive_listing", {
    p_listing_id: id,
    p_archive: archive,
  });
  if (!rpcRes.error) return;
  const isMissingRpc =
    /host_archive_listing|PGRST202|Could not find the function/i.test(
      rpcRes.error.message,
    );
  if (!isMissingRpc) {
    throw new Error(rpcRes.error.message);
  }
  const { error } = await client
    .from("listings")
    .update({ status: archive ? "archived" : "published", paused_by: "" })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function persistDeleteListing(
  id: string,
  opts?: { asAdmin?: boolean },
): Promise<void> {
  const client = getClient();
  if (opts?.asAdmin) {
    const rpcRes = await client.rpc("admin_delete_listing_safe", {
      p_listing_id: id,
    });
    if (!rpcRes.error) return;
    const isMissingRpc =
      /admin_delete_listing_safe|PGRST202|Could not find the function/i.test(
        rpcRes.error.message,
      );
    if (!isMissingRpc) {
      throw new Error(rpcRes.error.message);
    }
  } else {
    const hostRpc = await client.rpc("host_delete_listing_safe", {
      p_listing_id: id,
    });
    if (!hostRpc.error) return;
    const isMissingHostRpc =
      /host_delete_listing_safe|PGRST202|Could not find the function/i.test(
        hostRpc.error.message,
      );
    if (!isMissingHostRpc) {
      throw new Error(hostRpc.error.message);
    }
  }
  const { error } = await client.from("listings").delete().eq("id", id);
  if (error) {
    if (error.code === "23503" || /foreign key constraint|violates foreign key/i.test(error.message)) {
      throw new Error(
        "Неможливо видалити об'єкт напряму: у базі даних є пов'язані бронювання або комісії. Застосуйте SQL-міграцію 0014 у Supabase SQL Editor та повторіть видалення.",
      );
    }
    throw new Error(error.message);
  }
}

/**
 * Atomic booking creation backed by PostgreSQL RPC `create_booking_atomic` + GIST exclusion constraint.
 */
export async function persistCreateBooking(
  booking: Booking,
  notice: HostNotice,
): Promise<void> {
  const client = getClient();
  let { error } = await client.rpc("create_booking_atomic", {
    p_booking_id: booking.id,
    p_listing_id: booking.listingId,
    p_check_in: booking.from,
    p_check_out: booking.to,
    p_guests: booking.guests,
    p_initial_status: booking.status === "pending" ? "pending" : "confirmed",
    p_is_test: Boolean(booking.isTest),
    p_payment_method: booking.paymentMethod ?? "cash",
  });
  if (error && /p_payment_method|function.*create_booking_atomic|PGRST202/i.test(error.message)) {
    const fallback = await client.rpc("create_booking_atomic", {
      p_booking_id: booking.id,
      p_listing_id: booking.listingId,
      p_check_in: booking.from,
      p_check_out: booking.to,
      p_guests: booking.guests,
      p_initial_status: booking.status === "pending" ? "pending" : "confirmed",
      p_is_test: Boolean(booking.isTest),
    });
    error = fallback.error;
  }
  if (error) {
    throw new Error(error.message);
  }

  await persistAppNotification({
    id: notice.id,
    userId: notice.hostId,
    userUid: notice.hostUid ?? notice.hostId,
    role: "host",
    event: "booking_created",
    title: booking.isTest ? `[TEST] Нове бронювання ${booking.id}` : `Нове бронювання ${booking.id}`,
    body: notice.text,
    channel: "in_app",
    emailStatus: "not_applicable",
    read: false,
    createdAt: notice.at,
    link: "/host/bookings",
    ...(booking.isTest ? { isTest: true } : {}),
  });
}

export async function persistBookingStatus(
  booking: Booking,
  status: BookingStatus,
  _travelerName: string,
  auditEntry?: AuditEntry,
  actorUid?: string,
): Promise<void> {
  const client = getClient();
  if (status === "cancelled") {
    const { error } = await client.rpc("cancel_booking_atomic", {
      p_booking_id: booking.id,
      p_refund_amount: booking.refundAmount ?? 0,
      p_refund_ref: booking.refundRef ?? null,
      p_refund_reason: booking.refundReason ?? null,
    });
    if (error) throw new Error(error.message);
  } else if (status === "rejected") {
    const reasonText = booking.rejectionReason ?? booking.refundReason ?? "Відхилено власником";
    const { error } = await client.rpc("reject_booking_atomic", {
      p_booking_id: booking.id,
      p_reason: reasonText,
    });
    if (error) {
      // Fallback if migration 0011 has not yet been applied in Supabase
      if (/Could not find the function|reject_booking_atomic|PGRST202/i.test(error.message)) {
        const fb = await client.rpc("cancel_booking_atomic", {
          p_booking_id: booking.id,
          p_refund_amount: 0,
          p_refund_ref: null,
          p_refund_reason: reasonText,
        });
        if (fb.error) throw new Error(fb.error.message);
      } else {
        throw new Error(error.message);
      }
    }
  } else if (status === "confirmed") {
    const { error: rpcError } = await client.rpc("confirm_booking_atomic", {
      p_booking_id: booking.id,
    });
    if (rpcError) {
      if (/Could not find the function|confirm_booking_atomic|PGRST202/i.test(rpcError.message)) {
        const { error } = await client
          .from("bookings")
          .update({ status: "confirmed" })
          .eq("id", booking.id);
        if (error) throw new Error(error.message);

        if (!booking.isTest) {
          const days: Record<string, unknown>[] = [];
          for (let i = 0; i < booking.nights; i += 1) {
            days.push({
              listing_id: booking.listingId,
              day: addDays(booking.from, i),
              status: "booked",
              booking_id: booking.id,
              host_auth_uid: booking.hostUid ?? null,
            });
          }
          if (days.length > 0) {
            await client.from("availability").upsert(days, { onConflict: "listing_id,day" });
          }
        }
      } else {
        throw new Error(rpcError.message);
      }
    }
  } else {
    const { error } = await client
      .from("bookings")
      .update({ status })
      .eq("id", booking.id);
    if (error) throw new Error(error.message);
  }

  if (auditEntry) {
    await persistAuditOnly(auditEntry, actorUid);
  }
}

export async function persistBookingPaymentConfirmed(
  booking: Booking,
  orderId: string,
  provider: string,
  mode: "test" | "live",
): Promise<void> {
  const client = getClient();
  const { error } = await client
    .from("bookings")
    .update({
      status: booking.status === "awaiting_payment" || booking.status === "pending"
        ? "confirmed"
        : booking.status,
      payment_status: "paid",
      payment_order_id: orderId,
      payment_provider: provider,
      payment_mode: mode,
    })
    .eq("id", booking.id);
  if (error) throw new Error(error.message);
}

export async function persistBookingPaymentFailed(
  booking: Booking,
  orderId: string,
): Promise<void> {
  const client = getClient();
  await client
    .from("bookings")
    .update({
      payment_status: "failed",
      payment_order_id: orderId,
    })
    .eq("id", booking.id);
}

export async function persistBookingRefundUpdate(params: {
  booking: Booking;
  nextBookingStatus: BookingStatus;
  nextPaymentStatus: "partial_refund" | "refunded";
  cumulativeRefunded: number;
  refundRef: string;
  refundReason: string;
  auditEntry?: AuditEntry;
  actorUid?: string;
}): Promise<void> {
  const client = getClient();
  if (params.nextBookingStatus === "cancelled") {
    const { error } = await client.rpc("cancel_booking_atomic", {
      p_booking_id: params.booking.id,
      p_refund_amount: params.cumulativeRefunded,
      p_refund_ref: params.refundRef || null,
      p_refund_reason: params.refundReason || null,
    });
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client
      .from("bookings")
      .update({
        status: params.nextBookingStatus,
        payment_status: params.nextPaymentStatus,
        refund_amount: params.cumulativeRefunded,
        refund_ref: params.refundRef || null,
        refund_reason: params.refundReason || null,
      })
      .eq("id", params.booking.id);
    if (error) throw new Error(error.message);
  }

  if (params.auditEntry) {
    await persistAuditOnly(params.auditEntry, params.actorUid);
  }
}

export async function persistPaymentStatus(
  id: string,
  status: "success" | "failed",
  auditEntry?: AuditEntry,
  actorUid?: string,
): Promise<void> {
  const client = getClient();
  const { error } = await client.from("payments").update({ status }).eq("id", id);
  if (error) throw new Error(error.message);
  if (auditEntry) await persistAuditOnly(auditEntry, actorUid);
}

export async function persistCreatePayoutRequest(req: PayoutRequest): Promise<void> {
  const client = getClient();
  const { error } = await client.from("owner_payouts").insert({
    id: req.id,
    host_id: req.hostId,
    host_auth_uid: req.hostUid || null,
    host_name: req.hostName,
    amount: req.amount,
    currency: req.currency,
    method: req.method,
    destination: req.destination,
    okpo: req.okpo ?? null,
    recipient_name: req.recipientName,
    status: req.status,
    transfer_ref: req.transferRef,
    note: req.note,
    mode: req.mode,
    requested_at: req.requestedAt,
  });
  if (error) throw new Error(error.message);
}

export async function persistPayoutRequestDecision(
  req: PayoutRequest,
  auditEntry?: AuditEntry,
  actorUid?: string,
): Promise<void> {
  const client = getClient();
  const { error } = await client
    .from("owner_payouts")
    .update({
      status: req.status,
      transfer_ref: req.transferRef,
      note: req.note,
      mode: req.mode,
      processed_at: req.processedAt || new Date().toISOString(),
      processed_by: req.processedBy,
    })
    .eq("id", req.id);
  if (error) throw new Error(error.message);
  if (auditEntry) await persistAuditOnly(auditEntry, actorUid);
}

export async function persistNewReview(review: Review, hostUid: string): Promise<void> {
  const client = getClient();
  const { error } = await client.from("reviews").insert({
    id: review.id,
    listing_id: review.listingId,
    author_id: review.authorId,
    author_auth_uid: review.authorUid ?? null,
    host_auth_uid: hostUid || null,
    rating: review.rating,
    text: review.text,
    status: review.status,
    complaint: review.complaint,
    hidden_reason: review.hiddenReason,
    reply: review.reply,
  });
  if (error) throw new Error(error.message);
}

export async function persistReviewPatch(
  id: string,
  patch: Partial<{ status: Review["status"]; complaint: string; hiddenReason: string; reply: string }>,
  auditEntry?: AuditEntry,
  actorUid?: string,
): Promise<void> {
  const client = getClient();
  const payload: Record<string, unknown> = {};
  if (patch.status !== undefined) payload["status"] = patch.status;
  if (patch.complaint !== undefined) payload["complaint"] = patch.complaint;
  if (patch.hiddenReason !== undefined) payload["hidden_reason"] = patch.hiddenReason;
  if (patch.reply !== undefined) payload["reply"] = patch.reply;
  const { error } = await client.from("reviews").update(payload).eq("id", id);
  if (error) throw new Error(error.message);
  if (auditEntry) await persistAuditOnly(auditEntry, actorUid);
}

export async function persistThreadMessage(
  thread: Thread,
  senderRole: "guest" | "host",
  body: string,
): Promise<void> {
  const client = getClient();
  const { error } = await client.from("messages").insert({
    thread_id: thread.id,
    listing_id: thread.listingId,
    traveler_id: thread.travelerId,
    traveler_auth_uid: thread.travelerUid ?? null,
    host_id: thread.hostId,
    host_auth_uid: thread.hostUid ?? null,
    sender_role: senderRole,
    body,
    is_read: senderRole === "host",
  });
  if (error) throw new Error(error.message);
}

export async function persistThreadRead(threadId: string): Promise<void> {
  const client = getClient();
  await client.from("messages").update({ is_read: true }).eq("thread_id", threadId);
}

export async function persistNewTicket(ticket: Ticket): Promise<void> {
  const client = getClient();
  const { error } = await client.from("support_requests").insert({
    id: ticket.id,
    user_id: ticket.userId,
    user_auth_uid: ticket.userUid ?? null,
    sender_role: ticket.from,
    subject: ticket.subject,
    status: ticket.status,
    messages: ticket.messages,
  });
  if (error) throw new Error(error.message);
}

export async function persistTicketPatch(
  id: string,
  patch: Partial<{ status: Ticket["status"]; messages: Ticket["messages"]; updatedAt: string }>,
  auditEntry?: AuditEntry,
  actorUid?: string,
): Promise<void> {
  const client = getClient();
  const payload: Record<string, unknown> = {};
  if (patch.status !== undefined) payload["status"] = patch.status;
  if (patch.messages !== undefined) payload["messages"] = patch.messages;
  const { error } = await client.from("support_requests").update(payload).eq("id", id);
  if (error) throw new Error(error.message);
  if (auditEntry) await persistAuditOnly(auditEntry, actorUid);
}

export async function persistAppNotification(notif: AppNotification): Promise<void> {
  const client = getClient();
  await client
    .from("notifications")
    .upsert(
      {
        id: notif.id,
        user_id: notif.userId,
        user_auth_uid: notif.userUid || null,
        role: notif.role,
        event: notif.event,
        title: notif.title,
        body: notif.body,
        channel: notif.channel,
        email_status: notif.emailStatus,
        email_to: notif.emailTo ?? null,
        link: notif.link ?? null,
        is_read: notif.read,
        is_test: Boolean(notif.isTest),
        created_at: notif.createdAt,
      },
      { onConflict: "id" },
    );
}

export async function persistNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const client = getClient();
  const { error } = await client
    .from("notifications")
    .update({ is_read: true })
    .in("id", ids);
  if (error) throw new Error(error.message);
}

export async function persistPlatformSettings(
  settings: Settings,
  disabledCategories: CategoryId[],
  regions: Region[],
  legalDocs: LegalDocument[],
  auditEntry?: AuditEntry,
  actorUid?: string,
): Promise<void> {
  const client = getClient();
  const baseRow: Record<string, unknown> = {
    id: "platform",
    platform_name: settings.platformName,
    support_email: settings.supportEmail,
    default_currency: settings.defaultCurrency,
    commission_pct: settings.commissionPct,
    provider_fee_pct: settings.providerFeePct ?? 2,
    category_commissions: settings.categoryCommissions ?? {},
    premoderation: settings.premoderation,
    min_photos: settings.minPhotos,
    max_photos: settings.maxPhotos,
    min_description: settings.minDescription,
    moderation_sla_hours: settings.moderationSlaHours,
    auto_flag_complaints: settings.autoFlagComplaints,
    notify_new_listing: settings.notifyNewListing,
    notify_complaint: settings.notifyComplaint,
    notify_payout: settings.notifyPayout,
    notify_digest: settings.notifyDigest,
    show_demo_listings: settings.showDemoListings !== false,
    test_mode_enabled: settings.testModeEnabled !== false,
    live_payments_enabled: false,
    commission_due_days: settings.commissionDueDays ?? 14,
    overdue_restriction_days: settings.overdueRestrictionDays ?? 14,
    stay_confirmation_window_days: settings.stayConfirmationWindowDays ?? 5,
    host_commission_online_pay_enabled: false,
    operator_requisites: {
      operatorLegalName: settings.operatorLegalName ?? "",
      operatorStatus: settings.operatorStatus ?? "",
      operatorEdrpou: settings.operatorEdrpou ?? "",
      operatorAddress: settings.operatorAddress ?? "",
      operatorContactEmail: settings.operatorContactEmail ?? "",
    },
    disabled_categories: disabledCategories,
    regions,
    legal_docs: legalDocs,
  };
  const { error } = await client.from("platform_settings").upsert(baseRow, { onConflict: "id" });
  if (error) {
    if (
      /operator_requisites|commission_due_days|overdue_restriction_days|stay_confirmation_window_days|host_commission_online_pay_enabled|schema cache|column/i.test(
        error.message,
      )
    ) {
      delete baseRow["operator_requisites"];
      delete baseRow["commission_due_days"];
      delete baseRow["overdue_restriction_days"];
      delete baseRow["stay_confirmation_window_days"];
      delete baseRow["host_commission_online_pay_enabled"];
      const retry = await client.from("platform_settings").upsert(baseRow, { onConflict: "id" });
      if (retry.error) throw new Error(retry.error.message);
    } else {
      throw new Error(error.message);
    }
  }
  if (auditEntry) await persistAuditOnly(auditEntry, actorUid);
}

// ---------- Direct-to-Owner Stay Verification & Commission RPC Wrappers (Migration 0012) ----------

export async function persistMarkCheckedIn(bookingId: string): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc("mark_booking_checked_in_atomic", {
    p_booking_id: bookingId,
  });
  if (error) throw new Error(error.message);
}

export async function persistUpdateHostPaymentStatus(
  bookingId: string,
  status: HostPaymentStatus,
  note = "",
): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc("update_host_payment_status_atomic", {
    p_booking_id: bookingId,
    p_status: status,
    p_note: note,
  });
  if (error) throw new Error(error.message);
}

export async function persistSubmitStayConfirmation(params: {
  bookingId: string;
  actorRole: "traveler" | "host";
  outcome: "confirmed" | "no_show" | "early_checkout" | "issue";
  note?: string;
  actualNights?: number;
}): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc("submit_stay_confirmation_atomic", {
    p_booking_id: params.bookingId,
    p_actor_role: params.actorRole,
    p_outcome: params.outcome,
    p_note: params.note ?? "",
    p_actual_nights: params.actualNights ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function persistOpenBookingDispute(
  bookingId: string,
  disputeType: BookingDisputeType,
  reason: string,
): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc("open_booking_dispute_atomic", {
    p_booking_id: bookingId,
    p_dispute_type: disputeType,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
}

export async function persistResolveBookingDispute(params: {
  bookingId: string;
  finalStatus: "completed" | "cancelled" | "no_show";
  resolution: string;
  accrueCommission: boolean;
  adjustedTotal?: number;
}): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc("resolve_booking_dispute_atomic", {
    p_booking_id: params.bookingId,
    p_final_status: params.finalStatus,
    p_resolution: params.resolution,
    p_accrue_commission: params.accrueCommission,
    p_adjusted_total: params.adjustedTotal ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function persistRecordCommissionPayment(params: {
  entryId: string;
  amount: number;
  paymentDate: string;
  reference: string;
  note?: string;
}): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc("record_commission_payment_atomic", {
    p_entry_id: params.entryId,
    p_amount: params.amount,
    p_payment_date: params.paymentDate,
    p_reference: params.reference,
    p_note: params.note ?? "",
  });
  if (error) throw new Error(error.message);
}

export async function persistAdjustCommissionEntry(
  entryId: string,
  newAmount: number,
  reason: string,
): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc("adjust_commission_entry_atomic", {
    p_entry_id: entryId,
    p_new_amount: newAmount,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
}

export async function persistSetHostCommissionOverride(
  hostId: string,
  pct: number | null,
  reason = "",
): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc("set_host_commission_override_atomic", {
    p_host_id: hostId,
    p_pct: pct,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
}

export async function persistSetHostBookingRestriction(
  hostId: string,
  restricted: boolean,
  reason = "",
): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc("set_host_booking_restriction_atomic", {
    p_host_id: hostId,
    p_restricted: restricted,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
}

export async function persistCommissionRateChange(change: CommissionRateChange): Promise<void> {
  const client = getClient();
  const { error } = await client.from("commission_rate_history").insert({
    id: change.id,
    scope: change.scope,
    target_id: change.targetId ?? null,
    target_label: change.targetLabel,
    old_pct: change.oldPct,
    new_pct: change.newPct,
    reason: change.reason,
    changed_by: change.changedBy,
    changed_by_uid: change.changedByUid ?? null,
    changed_at: change.changedAt,
  });
  if (error && !/does not exist|schema cache|relation/i.test(error.message)) {
    throw new Error(error.message);
  }
}

export async function persistRunStayAndCommissionAutomation(
  referenceDate?: string,
): Promise<Record<string, unknown> | null> {
  const client = getClient();
  const { data, error } = await client.rpc("run_stay_and_commission_automation", {
    p_reference_date: referenceDate ?? toISODate(new Date()),
  });
  if (error) {
    if (/Could not find the function|PGRST202/i.test(error.message)) return null;
    throw new Error(error.message);
  }
  return (data as Record<string, unknown> | null) ?? null;
}

/**
 * Admin-only browser seed helper (if SQL seed migration 202604120005 was not yet run).
 */
export async function seedSupabaseDemoData(): Promise<void> {
  const client = getClient();
  const demo = buildSeed();

  await persistPlatformSettings(
    { ...demo.settings, showDemoListings: true },
    demo.disabledCategories,
    demo.regions,
    demo.legalDocs,
  );

  const hosts = demo.users.filter((u) => u.role === "host");
  if (hosts.length > 0) {
    await client.from("profiles").upsert(
      hosts.map((u) => ({
        id: u.id,
        role: "host",
        status: u.status,
        full_name: u.name,
        email: u.email,
        phone: u.phone,
        city: u.city,
        about: u.about,
        joined_at: u.joinedAt,
        is_demo: true,
      })),
      { onConflict: "id", ignoreDuplicates: true },
    );
  }

  for (const l of demo.listings) {
    await persistListing(
      {
        ...l,
        isDemo: true,
        status: l.status === "published" ? "demo" : l.status,
      },
      true,
    );
  }
}
