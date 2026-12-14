export type Role = "traveler" | "host" | "admin";

export type CategoryId =
  | "apartment"
  | "house"
  | "cottage"
  | "guesthouse"
  | "glamping"
  | "camping"
  | "tent"
  | "motorhome"
  | "caravan"
  | "rvpark";

export type ListingStatus =
  | "demo"
  | "draft"
  | "pending"
  | "moderation"
  | "approved"
  | "published"
  | "needs_fixes"
  | "rejected"
  | "paused"
  | "blocked"
  | "archived"
  | "deleted";

export type Currency = "UAH" | "EUR" | "USD";
export type Cancellation = "flexible" | "moderate" | "strict";

export interface HistoryEntry {
  at: string;
  actor: string;
  action: string;
  note: string;
}

export interface SeasonalPrice {
  id: string;
  from: string;
  to: string;
  price: number;
  label?: string;
}

/** Fields the owner fills in the wizard. */
export interface ListingForm {
  category: CategoryId | null;
  title: string;
  description: string;
  guests: number;
  sleeps: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  features: string[];
  country: string;
  region: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  photos: string[];
  amenities: string[];
  price: number;
  currency: Currency;
  includedGuests: number;
  extraGuestFee: number;
  minNights: number;
  deposit: number;
  cancellation: Cancellation;
  checkIn: string;
  checkOut: string;
  blockedDates: string[];
  /** Optional owner-provided reasons for closed dates keyed by ISO YYYY-MM-DD. */
  blockedReasons?: Record<string, string>;
  seasonal: SeasonalPrice[];
  /** Owner-defined on-site payment methods accepted directly from guests upon check-in. */
  acceptedPaymentMethods?: DirectPaymentMethod[];
  /** Optional owner instructions for direct on-site settlement. */
  paymentInstructions?: string;
}

export interface Listing extends ListingForm {
  id: string;
  category: CategoryId;
  status: ListingStatus;
  /** Marks initial showcase/demo objects separately from real host listings. */
  isDemo?: boolean;
  /** Marks isolated TEST MODE listings visible only to admins and approved testers. */
  isTest?: boolean;
  hostId: string;
  hostUid?: string;
  pausedBy: "" | "host" | "admin";
  moderationNote: string;
  rating: number;
  reviewsCount: number;
  views: number;
  createdAt: string;
  updatedAt: string;
  history: HistoryEntry[];
  /** Optional admin-configured commission override (%) for this specific listing */
  commissionOverridePct?: number | null;
  /** Soft-delete timestamp when historical bookings/payments must be preserved. */
  deletedAt?: string;
}

export interface Draft {
  /** id of the listing being edited, or "" for a new one */
  listingId: string;
  step: number;
  agreed: boolean;
  savedAt: string;
  form: ListingForm;
}

export type UserStatus = "active" | "blocked";

export interface HostPayoutSettings {
  method: "iban" | "card";
  destination: string;
  okpo?: string;
  recipientName: string;
  payoutSchedule?: "after_checkout" | "weekly" | "manual";
  updatedAt?: string;
}

export interface User {
  id: string;
  uid?: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  /** True when user can manage host listings (owners and admins who also own properties). */
  canHost?: boolean;
  status: UserStatus;
  city: string;
  joinedAt: string;
  lastActive: string;
  about: string;
  activity: { at: string; text: string }[];
  favorites?: string[];
  legalAcceptedAt?: string;
  legalVersion?: string;
  hostTermsAcceptedAt?: string;
  hostTermsVersion?: string;
  marketingConsent?: boolean;
  marketingConsentUpdatedAt?: string;
  payoutSettings?: HostPayoutSettings;
  /** Admin-granted flag allowing this user to operate in isolated TEST MODE. */
  isTester?: boolean;
  /** Individual host commission override % (0..50, applies only to future bookings). */
  commissionOverridePct?: number | null;
  /** Admin/automatic restriction on NEW bookings due to prolonged overdue commission debt. */
  newBookingsRestricted?: boolean;
  restrictionReason?: string;
  restrictedAt?: string;
  /** Optional profile avatar URL (Supabase Storage or OAuth avatar). */
  avatarUrl?: string;
  /** Host notification preferences (UI-stored / profile-synced). */
  notificationPrefs?: {
    newBookings: boolean;
    bookingChanges: boolean;
    checkInReminders: boolean;
    messages: boolean;
  };
}

export type BookingStatus =
  | "awaiting_payment"
  | "pending"
  | "confirmed"
  | "checked_in"
  | "awaiting_stay_confirmation"
  | "completed"
  | "needs_review"
  | "no_show"
  | "early_checkout"
  | "rejected"
  | "cancelled";

export type DirectPaymentMethod = "cash" | "card_to_owner" | "other_agreed";

export type HostPaymentStatus =
  | "awaiting_onsite"
  | "owner_confirmed"
  | "unconfirmed"
  | "disputed";

export type HostStayConfirmation =
  | "pending"
  | "confirmed"
  | "no_show"
  | "early_checkout"
  | "issue";

export type TravelerStayConfirmation =
  | "pending"
  | "confirmed"
  | "no_show"
  | "issue";

export type BookingDisputeType =
  | "payment"
  | "stay"
  | "early_checkout"
  | "no_response"
  | "cancellation"
  | "other";

export type CommissionEntryStatus =
  | "unpaid"
  | "partial"
  | "paid"
  | "overdue"
  | "waived"
  | "cancelled"
  | "accrued"
  | "partially_paid"
  | "adjusted"
  | "disputed";
export type BookingPaymentStatus =
  | "unpaid"
  | "pending"
  | "paid"
  | "partial_refund"
  | "refunded"
  | "failed";

export interface Booking {
  id: string;
  listingId: string;
  travelerId: string;
  travelerUid?: string;
  hostId: string;
  hostUid?: string;
  from: string;
  to: string;
  guests: number;
  nights: number;
  total: number;
  commission: number;
  commissionPct?: number;
  providerFeePct?: number;
  providerFee?: number;
  netPlatformRevenue?: number;
  status: BookingStatus;
  createdAt: string;
  expiresAt?: string;
  rejectionReason?: string;
  paymentStatus?: BookingPaymentStatus;
  paymentOrderId?: string;
  paymentProvider?: string;
  paymentMode?: "test" | "live";
  currency?: Currency;
  refundAmount?: number;
  refundRef?: string;
  refundReason?: string;
  /** True for TEST MODE bookings — excluded from live finance, payouts, and live calendar locks. */
  isTest?: boolean;
  /** Direct-to-owner payment method selected/agreed for on-site settlement. */
  paymentMethod?: DirectPaymentMethod;
  /** Direct-to-owner payment tracking status (owner's mark — NOT bank proof of funds). */
  hostPaymentStatus?: HostPaymentStatus;
  hostPaymentMarkedAt?: string;
  hostPaymentConfirmedAt?: string;
  hostPaymentNote?: string;
  /** Check-in & dual-side actual stay verification tracking. */
  checkedInAt?: string;
  hostStayConfirmation?: HostStayConfirmation;
  hostStayConfirmedAt?: string;
  hostStayNote?: string;
  travelerStayConfirmation?: TravelerStayConfirmation;
  travelerStayConfirmedAt?: string;
  travelerStayNote?: string;
  stayConfirmationRequestedAt?: string;
  stayConfirmationDeadline?: string;
  stayConfirmationDeadlineAt?: string;
  stayRemindersSent?: number;
  /** Dispute & cancellation details. */
  disputeType?: BookingDisputeType;
  disputeReason?: string;
  disputeOpenedBy?: Role;
  disputeOpenedAt?: string;
  disputeResolvedBy?: string;
  disputeResolvedAt?: string;
  disputeResolution?: string;
  cancelledBy?: "traveler" | "host" | "admin";
  actualNights?: number;
  actualTotal?: number;
  actualTotalAmount?: number;
}

export interface CommissionEntry {
  id: string;
  bookingId: string;
  listingId: string;
  hostId: string;
  hostUid?: string;
  bookingTotal: number;
  commissionPct: number;
  commissionAmount: number;
  paidAmount: number;
  currency: Currency;
  status: CommissionEntryStatus;
  accruedAt: string;
  dueAt: string;
  paidAt?: string;
  lastReminderAt?: string;
  remindersCount?: number;
  adjustmentReason?: string;
  adjustedBy?: string;
  adjustedAt?: string;
  isTest?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommissionPayment {
  id: string;
  commissionEntryId: string;
  bookingId: string;
  hostId: string;
  hostUid?: string;
  amount: number;
  currency: Currency;
  paymentDate: string;
  reference: string;
  note: string;
  confirmedBy: string;
  confirmedByUid?: string;
  recordedBy?: string;
  recordedByUid?: string;
  createdAt: string;
}

export interface CommissionRateChange {
  id: string;
  scope: "global" | "category" | "host" | "listing";
  targetId?: string;
  targetLabel: string;
  oldPct?: number | null;
  previousPct?: number | null;
  newPct: number | null;
  reason: string;
  changedBy: string;
  changedByUid?: string;
  changedAt: string;
  effectiveFrom?: string;
  createdAt?: string;
}

export type PaymentType = "payment" | "commission" | "refund" | "payout";
export type PaymentStatus = "success" | "pending" | "failed";

export interface Payment {
  id: string;
  bookingId: string;
  type: PaymentType;
  amount: number;
  status: PaymentStatus;
  at: string;
  party: string;
  travelerUid?: string;
  hostUid?: string;
  orderId?: string;
  provider?: string;
  mode?: "test" | "live";
  transferRef?: string;
  currency?: Currency;
  /** True for TEST MODE payments — excluded from live revenue & payouts. */
  isTest?: boolean;
}

export type PayoutRequestStatus = "requested" | "approved" | "processing" | "paid" | "rejected";

export interface PayoutRequest {
  id: string;
  hostId: string;
  hostUid: string;
  hostName: string;
  amount: number;
  currency: Currency;
  method: "iban" | "card";
  destination: string;
  okpo?: string;
  recipientName: string;
  status: PayoutRequestStatus;
  transferRef: string;
  note: string;
  requestedAt: string;
  processedAt: string;
  processedBy: string;
  mode: "manual_bank" | "provider_api";
}

export type NotificationEmailStatus =
  | "sent"
  | "queued_unconfigured"
  | "failed"
  | "not_applicable";

export interface AppNotification {
  id: string;
  userId: string;
  userUid: string;
  role: Role;
  event: string;
  title: string;
  body: string;
  channel: "in_app" | "email";
  emailStatus: NotificationEmailStatus;
  emailTo?: string;
  read: boolean;
  createdAt: string;
  link?: string;
  bookingId?: string;
  isTest?: boolean;
}

export type LegalDocSlug =
  | "terms"
  | "public-offer"
  | "platform-rules"
  | "privacy"
  | "personal-data"
  | "cookies"
  | "booking-rules"
  | "cancellation-rules"
  | "cancellation-refund"
  | "commission-rules"
  | "host-terms"
  | "listing-rules"
  | "community-rules"
  | "disputes"
  | "liability-rules";

export type LegalConsentType =
  | "mandatory_registration"
  | "mandatory_host"
  | "mandatory_update"
  | "optional_marketing";

export interface LegalDocument {
  id: LegalDocSlug;
  slug: LegalDocSlug;
  title: string;
  category: "general" | "privacy" | "bookings" | "finance";
  version: string;
  effectiveDate?: string;
  isMandatory?: boolean;
  audience?: "all" | "traveler" | "host";
  locale?: "uk" | "en" | "ru";
  updatedAt: string;
  updatedBy: string;
  requiresLawyerReview: boolean;
  summary: string;
  content: string;
}

export interface LegalDocumentVersion {
  id: string;
  slug: LegalDocSlug;
  title: string;
  version: string;
  effectiveDate: string;
  summary: string;
  content: string;
  isMandatory: boolean;
  requiresLawyerReview: boolean;
  audience: "all" | "traveler" | "host";
  publishedAt: string;
  publishedBy: string;
}

export interface UserLegalConsent {
  id: string;
  userId: string;
  userUid?: string;
  userEmail?: string;
  userName?: string;
  documentSlug: LegalDocSlug | "marketing";
  documentTitle: string;
  documentVersion: string;
  consentType: LegalConsentType;
  accepted: boolean;
  effectiveDate?: string;
  acceptedAt: string;
}

export type ReviewStatus = "published" | "flagged" | "hidden";

export interface Review {
  id: string;
  listingId: string;
  authorId: string;
  authorUid?: string;
  hostUid?: string;
  rating: number;
  text: string;
  at: string;
  status: ReviewStatus;
  complaint: string;
  hiddenReason: string;
  reply: string;
}

export type TicketStatus = "open" | "in_progress" | "resolved";

export interface Ticket {
  id: string;
  userId: string;
  userUid?: string;
  from: "traveler" | "host";
  subject: string;
  status: TicketStatus;
  updatedAt: string;
  messages: { from: "user" | "support"; text: string; at: string }[];
}

export interface Thread {
  id: string;
  listingId: string;
  travelerId: string;
  travelerUid?: string;
  hostId: string;
  hostUid?: string;
  unread: boolean;
  messages: { from: "guest" | "host"; text: string; at: string }[];
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  actorUid?: string;
  action: string;
  target: string;
  result: "success" | "denied";
}

export interface Region {
  id: string;
  name: string;
  enabled: boolean;
  cities: string[];
}

export interface HostNotice {
  id: string;
  hostId: string;
  hostUid?: string;
  bookingId?: string;
  text: string;
  at: string;
  read: boolean;
}

export interface Settings {
  platformName: string;
  supportEmail: string;
  defaultCurrency: Currency;
  commissionPct: number;
  providerFeePct?: number;
  categoryCommissions?: Partial<Record<CategoryId, number>>;
  premoderation: boolean;
  minPhotos: number;
  maxPhotos: number;
  minDescription: number;
  moderationSlaHours: number;
  autoFlagComplaints: boolean;
  notifyNewListing: boolean;
  notifyComplaint: boolean;
  notifyPayout: boolean;
  notifyDigest: boolean;
  /** Toggle visibility of demo/showcase listings on the catalog and map. */
  showDemoListings?: boolean;
  /** Toggle availability of isolated TEST MODE for admins & approved testers. */
  testModeEnabled?: boolean;
  /** Explicit admin switch for LIVE stay charges (enforced OFF under direct-to-owner model). */
  livePaymentsEnabled?: boolean;
  /** Days after stay completion until host must transfer ROVVELA commission (default 14). */
  commissionDueDays?: number;
  /** Days of overdue commission debt after which NEW bookings for the host may be restricted (default 14). */
  overdueRestrictionDays?: number;
  /** Days after check-out to collect dual-side stay confirmation before escalating to admin review (default 5). */
  stayConfirmationWindowDays?: number;
  /** Future optional channel for host-to-platform commission payment (kept disabled now, never simulated). */
  hostCommissionOnlinePayEnabled?: boolean;
  /** Optional legal entity requisites filled by platform administrator (never fabricated). */
  operatorLegalName?: string;
  operatorStatus?: string;
  operatorEdrpou?: string;
  operatorAddress?: string;
  operatorContactEmail?: string;
}

export interface AppState {
  version: number;
  role: Role | null;
  listings: Listing[];
  users: User[];
  bookings: Booking[];
  payments: Payment[];
  payoutRequests: PayoutRequest[];
  notifications: AppNotification[];
  legalDocs: LegalDocument[];
  legalDocVersions?: LegalDocumentVersion[];
  legalConsents?: UserLegalConsent[];
  commissionEntries?: CommissionEntry[];
  commissionPayments?: CommissionPayment[];
  commissionRateHistory?: CommissionRateChange[];
  reviews: Review[];
  tickets: Ticket[];
  threads: Thread[];
  audit: AuditEntry[];
  regions: Region[];
  disabledCategories: CategoryId[];
  notices: HostNotice[];
  favorites: string[];
  draft: Draft | null;
  settings: Settings;
}

export interface BookingLock {
  id: string;
  listingId: string;
  bookingId: string;
  date: string;
  hostUid: string;
}

export interface AuthSession {
  authReady: boolean;
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
  isAdmin: boolean;
  /** Persistent account role stored in public.profiles (never downgraded by UI workspace switching). */
  accountRole?: Role | null;
  /** True if this account can manage own host listings (host or admin with owner capability). */
  canHost?: boolean;
  isTester?: boolean;
  passwordRecovery?: boolean;
  dbSeeded: boolean | null;
  syncing: boolean;
}
