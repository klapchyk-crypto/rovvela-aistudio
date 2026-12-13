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
  | "archived";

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
}

export type BookingStatus =
  | "awaiting_payment"
  | "pending"
  | "confirmed"
  | "completed"
  | "rejected"
  | "cancelled";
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
  /** Explicit admin switch for LIVE payment charges (OFF by default). */
  livePaymentsEnabled?: boolean;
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
