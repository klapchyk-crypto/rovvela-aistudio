import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import {
  isSupabaseConfigured,
  logOut,
  registerWithEmail,
  reloadCurrentUser,
  resendVerificationEmail,
  sanitizeRegistrableRole,
  sendPasswordReset,
  signInWithApple,
  signInWithEmail,
  signInWithFacebook,
  signInWithGoogle,
  subscribeAuthState,
  updateUserPassword,
  type SelfRegistrableRole,
  type SupabaseAuthUser,
} from "@/lib/supabase";
import {
  dispatchEmailNotification,
  requestServerRefund,
} from "@/lib/commercial-client";
import { DEMO_ACCOUNT } from "./catalog";
import { addDays, toISODate } from "./format";
import {
  CURRENT_HOST_LEGAL_VERSION,
  CURRENT_LEGAL_VERSION,
  DEFAULT_LEGAL_DOCS,
  getLegalDocList,
  MANDATORY_HOST_SLUGS,
  MANDATORY_REGISTRATION_SLUGS,
} from "./legal-defaults";
import {
  calcFinancialBreakdown,
  calcHostBalances,
  calcPrice,
  calcRefundQuote,
  resolveEffectiveCommissionPct,
  resolveProviderFeePct,
  validatePayoutRequisites,
} from "./pricing";
import {
  DECISIONS,
  evaluateListingSafety,
  isVisibleToTravelers,
  validateForm,
  type Decision,
} from "./rules";
import {
  bookingIssue,
  findBookedConflictsInDates,
  isValidISODate,
} from "./booking-rules";
import { buildSeed, STATE_VERSION } from "./seed";
import { CANONICAL_UKRAINE_REGIONS } from "./ukraine-geo";
import {
  loadAuthenticatedUserData,
  loadPublicCatalog,
  persistAppNotification,
  persistAuditOnly,
  persistBookingPaymentConfirmed,
  persistBookingPaymentFailed,
  persistBookingRefundUpdate,
  persistBookingStatus,
  persistCreateBooking,
  persistCreatePayoutRequest,
  persistDeleteListing,
  persistDraft,
  persistFavorites,
  persistLegalDocumentVersion,
  persistListing,
  persistNewReview,
  persistNewTicket,
  persistNotificationsRead,
  persistPaymentStatus,
  persistPayoutRequestDecision,
  persistPlatformSettings,
  persistReviewPatch,
  persistThreadMessage,
  persistThreadRead,
  persistTicketPatch,
  persistUserFields,
  persistUserLegalConsents,
  seedSupabaseDemoData,
  subscribeLiveUpdates,
  subscribePublicCatalogUpdates,
} from "./supabase-service";
import type {
  AppNotification,
  AppState,
  AuditEntry,
  AuthSession,
  Booking,
  BookingLock,
  BookingStatus,
  CategoryId,
  Draft,
  HostNotice,
  HostPayoutSettings,
  LegalDocSlug,
  LegalDocument,
  LegalDocumentVersion,
  Listing,
  ListingForm,
  ListingStatus,
  Payment,
  PayoutRequest,
  PayoutRequestStatus,
  Review,
  Role,
  SeasonalPrice,
  Settings,
  Thread,
  Ticket,
  TicketStatus,
  User,
  UserLegalConsent,
} from "./types";

function mergeCanonicalRegions(existing: AppState["regions"]): AppState["regions"] {
  const byId = new Map(existing.map((r) => [r.id, r]));
  const merged = [...existing];
  for (const reg of CANONICAL_UKRAINE_REGIONS) {
    if (!byId.has(reg.id)) {
      merged.push({ id: reg.id, name: reg.name, enabled: true, cities: [] });
    }
  }
  return merged;
}

const KEY = "rovela-next-demo";
const UI_PREFS_KEY = "rovela-ui-prefs";
let seed: AppState | null = null;
let state: AppState | null = null;
let loaded = false;
let liveUnsub: (() => void) | null = null;
let syncInitialized = false;
let activeAuthUser: SupabaseAuthUser | null = null;
let refreshSeq = 0;

const listeners = new Set<() => void>();
const authListeners = new Set<() => void>();
const lockListeners = new Set<() => void>();
let saveError: (() => void) | null = null;

function isTestEnvironment(): boolean {
  return import.meta.env.MODE === "test";
}

export function canPersistCommercialToLocalStorage(): boolean {
  return isTestEnvironment();
}

const INITIAL_AUTH: AuthSession = {
  authReady: false,
  uid: null,
  email: null,
  emailVerified: false,
  displayName: null,
  photoURL: null,
  isAdmin: false,
  accountRole: null,
  canHost: false,
  isTester: false,
  passwordRecovery: false,
  dbSeeded: null,
  syncing: false,
};

let authSession: AuthSession = INITIAL_AUTH;
let bookingLocks: BookingLock[] = [];

function emitAuth() {
  authListeners.forEach((l) => l());
}

function emitLocks() {
  lockListeners.forEach((l) => l());
}

function emitState() {
  listeners.forEach((l) => l());
}

function getSeed(): AppState {
  if (!seed) seed = buildSeed();
  return seed;
}

function getInitialAuth(): AuthSession {
  return INITIAL_AUTH;
}

const EMPTY_LOCKS: BookingLock[] = [];

function getEmptyLocks(): BookingLock[] {
  return EMPTY_LOCKS;
}

function loadGuestFavorites(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { favorites?: unknown };
    return Array.isArray(parsed.favorites)
      ? parsed.favorites.filter((x): x is string => typeof x === "string").slice(0, 100)
      : [];
  } catch {
    return [];
  }
}

function saveGuestFavorites(favorites: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      UI_PREFS_KEY,
      JSON.stringify({ favorites: favorites.slice(0, 100) }),
    );
  } catch {
    saveError?.();
  }
}

function load(): AppState {
  if (isTestEnvironment()) {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AppState;
        if (parsed.version === STATE_VERSION) return parsed;
      }
    } catch {
      /* corrupted or unavailable storage: fall back to seed */
    }
    return getSeed();
  }

  // Commercial Stage 2.1: never restore commercial records from localStorage in live browser mode.
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore storage cleanup errors */
  }
  const base = getSeed();
  const guestFavorites = loadGuestFavorites();
  return guestFavorites.length ? { ...base, favorites: guestFavorites } : base;
}

export function getState(): AppState {
  if (typeof window === "undefined") return getSeed();
  if (!loaded) {
    state = load();
    loaded = true;
  }
  return state ?? getSeed();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function subscribeAuth(cb: () => void) {
  authListeners.add(cb);
  return () => authListeners.delete(cb);
}

function subscribeLocks(cb: () => void) {
  lockListeners.add(cb);
  return () => lockListeners.delete(cb);
}

export function onSaveError(cb: () => void) {
  saveError = cb;
}

export function setState(fn: (s: AppState) => AppState) {
  state = fn(getState());
  if (typeof window !== "undefined" && isTestEnvironment()) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      saveError?.();
    }
  }
  emitState();
}

/** Whole app state. Server and first client render use deterministic initial seed data. */
export function useApp(): AppState {
  return useSyncExternalStore(subscribe, getState, getSeed);
}

export function useAuthSession(): AuthSession {
  return useSyncExternalStore(subscribeAuth, () => authSession, getInitialAuth);
}

export function getAuthSession(): AuthSession {
  return authSession;
}

export function setAuthSessionForTests(patch: Partial<AuthSession>): void {
  if (!isTestEnvironment()) return;
  authSession = { ...authSession, ...patch };
  emitAuth();
}

export function useBookingLocks(): BookingLock[] {
  return useSyncExternalStore(subscribeLocks, () => bookingLocks, getEmptyLocks);
}

export function getLockedBookingsForAvailability(
  listingId: string,
  bookings: Booking[],
  excludeBookingId?: string,
): Pick<Booking, "listingId" | "status" | "from" | "to">[] {
  const fromLocks = bookingLocks
    .filter((lk) => lk.listingId === listingId && (!excludeBookingId || lk.bookingId !== excludeBookingId))
    .map((lk) => ({
      listingId: lk.listingId,
      status: "confirmed" as const,
      from: lk.date,
      to: addDays(lk.date, 1),
    }));
  return [...bookings, ...fromLocks];
}

export function resetDemo() {
  seed = buildSeed();
  setState(() => ({ ...getSeed(), role: getState().role }));
}

// ---------- Supabase Auth & PostgreSQL Lifecycle ----------
function canWriteSupabase(requireSeeded = true): boolean {
  if (typeof window === "undefined") return false;
  if (!isSupabaseConfigured()) return false;
  if (!activeAuthUser || !activeAuthUser.emailVerified) return false;
  if (requireSeeded && authSession.dbSeeded !== true) return false;
  return true;
}

export function isVerifiedCommercialReady(session: AuthSession = authSession): boolean {
  return Boolean(session.uid && session.emailVerified && session.dbSeeded === true);
}

export function assertVerifiedSession(opts?: { adminOnly?: boolean }): void {
  if (isTestEnvironment()) return;
  if (!authSession.uid || !activeAuthUser) {
    throw new Error("Увійдіть у свій обліковий запис для виконання цієї дії.");
  }
  if (!activeAuthUser.emailVerified) {
    throw new Error(
      "Підтвердьте електронну пошту, щоб виконувати комерційні дії та керувати об'єктами.",
    );
  }
  if (opts?.adminOnly && !authSession.isAdmin) {
    throw new Error("Ця дія доступна лише адміністратору ROVVELA CONTROL.");
  }
}

export function assertCommercialWriteAllowed(opts?: { adminOnly?: boolean }): void {
  if (isTestEnvironment()) return;
  assertVerifiedSession(opts);
  if (authSession.dbSeeded !== true) {
    throw new Error(
      "База даних Supabase ще не ініціалізована. Підключіть Supabase та застосуйте SQL-міграції.",
    );
  }
}

function reportAsyncError(err: unknown, fallbackMessage: string) {
  console.error(err);
  const raw = err instanceof Error ? err.message : fallbackMessage;
  let friendly = fallbackMessage;
  if (raw.includes("забронювали") || raw.includes("заброньовано") || raw.includes("недоступний") || raw.includes("зайняті")) {
    friendly = raw;
  } else if (raw.includes("permission") || raw.includes("row-level security")) {
    friendly = "Недостатньо прав у Supabase (RLS) для виконання цієї дії";
  }
  toast.error(friendly);
}

export async function refreshFromSupabase() {
  if (typeof window === "undefined") return;
  if (!isSupabaseConfigured()) {
    const guestFavs = loadGuestFavorites();
    setState((prev) => ({ ...prev, role: null, favorites: guestFavs }));
    authSession = {
      ...INITIAL_AUTH,
      authReady: true,
      dbSeeded: false,
      syncing: false,
    };
    emitAuth();
    return;
  }

  const seq = ++refreshSeq;
  const userSnapshot = activeAuthUser;
  authSession = { ...authSession, syncing: true };
  emitAuth();
  try {
    if (userSnapshot) {
      const loadedData = await loadAuthenticatedUserData(userSnapshot);
      if (seq !== refreshSeq) return;
      bookingLocks = loadedData.bookingLocks;
      emitLocks();

      const fallback = getSeed();
      const prevUid = authSession.uid;
      const isSameSession = Boolean(prevUid && prevUid === userSnapshot.uid);
      const accountRole: Role = loadedData.isAdmin
        ? "admin"
        : loadedData.currentUserRecord.role === "host"
          ? "host"
          : "traveler";
      const canHost = Boolean(
        loadedData.isAdmin ||
          loadedData.currentUserRecord.canHost ||
          accountRole === "host",
      );

      setState((prev) => {
        const preservedWorkspace =
          isSameSession &&
          prev.role &&
          (prev.role !== "admin" || loadedData.isAdmin)
            ? prev.role
            : accountRole;

        return {
          ...prev,
          version: STATE_VERSION,
          role: preservedWorkspace,
          settings: loadedData.dbSeeded
            ? (loadedData.state.settings ?? fallback.settings)
            : fallback.settings,
          disabledCategories: loadedData.dbSeeded
            ? (loadedData.state.disabledCategories ?? [])
            : fallback.disabledCategories,
          regions: mergeCanonicalRegions(
            loadedData.dbSeeded
              ? (loadedData.state.regions ?? fallback.regions)
              : fallback.regions,
          ),
          users: loadedData.dbSeeded
            ? (loadedData.state.users ?? [loadedData.currentUserRecord])
            : [
                ...fallback.users.filter((u) => u.id !== loadedData.currentUserRecord.id),
                loadedData.currentUserRecord,
              ],
          listings: loadedData.dbSeeded ? (loadedData.state.listings ?? []) : fallback.listings,
          bookings: loadedData.dbSeeded ? (loadedData.state.bookings ?? []) : fallback.bookings,
          payments: loadedData.dbSeeded ? (loadedData.state.payments ?? []) : fallback.payments,
          payoutRequests: loadedData.dbSeeded
            ? (loadedData.state.payoutRequests ?? [])
            : fallback.payoutRequests,
          notifications: loadedData.dbSeeded
            ? (loadedData.state.notifications ?? [])
            : fallback.notifications,
          legalDocs: loadedData.dbSeeded
            ? (loadedData.state.legalDocs ?? DEFAULT_LEGAL_DOCS)
            : DEFAULT_LEGAL_DOCS,
          legalDocVersions: loadedData.state.legalDocVersions ?? prev.legalDocVersions ?? [],
          legalConsents: loadedData.state.legalConsents ?? prev.legalConsents ?? [],
          reviews: loadedData.dbSeeded ? (loadedData.state.reviews ?? []) : fallback.reviews,
          tickets: loadedData.dbSeeded ? (loadedData.state.tickets ?? []) : fallback.tickets,
          threads: loadedData.dbSeeded ? (loadedData.state.threads ?? []) : fallback.threads,
          notices: loadedData.dbSeeded ? (loadedData.state.notices ?? []) : fallback.notices,
          audit: loadedData.dbSeeded ? (loadedData.state.audit ?? []) : fallback.audit,
          favorites: loadedData.favorites,
          draft: loadedData.draft ?? prev.draft,
        };
      });

      authSession = {
        authReady: true,
        uid: userSnapshot.uid,
        email: userSnapshot.email,
        emailVerified: userSnapshot.emailVerified,
        displayName: userSnapshot.displayName,
        photoURL: userSnapshot.photoURL,
        isAdmin: loadedData.isAdmin,
        accountRole,
        canHost,
        isTester: Boolean(loadedData.isAdmin || loadedData.currentUserRecord.isTester),
        passwordRecovery: Boolean(authSession.passwordRecovery),
        dbSeeded: loadedData.dbSeeded,
        syncing: false,
      };
      emitAuth();

      liveUnsub?.();
      liveUnsub = null;
      if (loadedData.dbSeeded && userSnapshot.emailVerified) {
        liveUnsub = subscribeLiveUpdates(userSnapshot.uid, loadedData.isAdmin, () => {
          void refreshFromSupabase();
        });
      } else if (loadedData.dbSeeded) {
        liveUnsub = subscribePublicCatalogUpdates(() => {
          void refreshFromSupabase();
        });
      }
    } else {
      const pub = await loadPublicCatalog();
      if (seq !== refreshSeq) return;
      bookingLocks = pub.bookingLocks;
      emitLocks();

      const fallback = getSeed();
      const guestFavs = loadGuestFavorites();
      if (pub.dbSeeded) {
        setState((prev) => ({
          ...prev,
          version: STATE_VERSION,
          role: null,
          settings: pub.state.settings ?? fallback.settings,
          disabledCategories: pub.state.disabledCategories ?? [],
          regions: mergeCanonicalRegions(pub.state.regions ?? []),
          users: pub.state.users ?? [],
          listings: pub.state.listings ?? [],
          reviews: pub.state.reviews ?? [],
          legalDocs: pub.state.legalDocs ?? DEFAULT_LEGAL_DOCS,
          legalDocVersions: [],
          legalConsents: [],
          bookings: [],
          payments: [],
          payoutRequests: [],
          notifications: [],
          tickets: [],
          threads: [],
          audit: [],
          notices: [],
          favorites: guestFavs,
          draft: null,
        }));
        liveUnsub?.();
        liveUnsub = subscribePublicCatalogUpdates(() => {
          void refreshFromSupabase();
        });
      } else {
        setState((prev) => ({ ...prev, role: null, favorites: guestFavs }));
      }
      authSession = {
        ...INITIAL_AUTH,
        authReady: true,
        dbSeeded: pub.dbSeeded,
        syncing: false,
      };
      emitAuth();
    }
  } catch (err) {
    if (seq !== refreshSeq) return;
    console.error("Failed to sync Supabase:", err);
    authSession = { ...authSession, authReady: true, syncing: false };
    emitAuth();
  }
}

export function initSupabaseSync(): () => void {
  if (typeof window === "undefined") return () => {};
  if (syncInitialized) return () => {};
  syncInitialized = true;

  const unsubAuth = subscribeAuthState((user, _session, event) => {
    activeAuthUser = user;
    if (event === "PASSWORD_RECOVERY") {
      authSession = { ...authSession, passwordRecovery: true };
      emitAuth();
    }
    if (!user) {
      liveUnsub?.();
      liveUnsub = null;
      if (authSession.passwordRecovery) {
        authSession = { ...authSession, passwordRecovery: false };
        emitAuth();
      }
    }
    void refreshFromSupabase();
  });

  return () => {
    unsubAuth();
    liveUnsub?.();
    liveUnsub = null;
    syncInitialized = false;
  };
}

export async function syncAuthCallbackSession(
  user: SupabaseAuthUser | null,
): Promise<AuthSession> {
  if (user) {
    activeAuthUser = user;
  } else {
    const refreshed = await reloadCurrentUser();
    activeAuthUser = refreshed;
  }
  await refreshFromSupabase();
  return authSession;
}

export async function loginWithGoogle(options?: {
  requestedRole?: SelfRegistrableRole;
}): Promise<void> {
  await signInWithGoogle(options);
}

export async function loginWithApple(options?: {
  requestedRole?: SelfRegistrableRole;
}): Promise<void> {
  await signInWithApple(options);
}

export async function loginWithFacebook(options?: {
  requestedRole?: SelfRegistrableRole;
}): Promise<void> {
  await signInWithFacebook(options);
}

export function setPasswordRecoveryMode(active: boolean): void {
  authSession = { ...authSession, passwordRecovery: active };
  emitAuth();
}

export async function completePasswordReset(newPassword: string): Promise<void> {
  await updateUserPassword(newPassword);
  authSession = { ...authSession, passwordRecovery: false };
  emitAuth();
}

export async function registerWithEmailAccount(
  name: string,
  email: string,
  password: string,
  options?: { marketingConsent?: boolean; requestedRole?: SelfRegistrableRole },
): Promise<{ verificationSent: boolean }> {
  const safeRole = sanitizeRegistrableRole(options?.requestedRole);
  const result = await registerWithEmail(name, email, password, safeRole);
  activeAuthUser = result.user;
  await refreshFromSupabase();
  const marketingConsent = Boolean(options?.marketingConsent);
  if (result.user?.uid) {
    const ts = now();
    const docs = getLegalDocList(getState().legalDocs);
    const createdConsents: UserLegalConsent[] = MANDATORY_REGISTRATION_SLUGS.map((slug) => {
      const doc = docs.find((d) => d.slug === slug);
      return {
        id: uid("cns"),
        userId: result.user!.uid,
        userUid: result.user!.uid,
        userEmail: result.user!.email ?? email.trim().toLowerCase(),
        userName: name.trim() || result.user!.displayName || email.trim(),
        documentSlug: slug,
        documentTitle: doc?.title ?? slug,
        documentVersion: doc?.version ?? CURRENT_LEGAL_VERSION,
        consentType: "mandatory_registration",
        accepted: true,
        ...(doc?.effectiveDate ? { effectiveDate: doc.effectiveDate } : {}),
        acceptedAt: ts,
      };
    });
    if (safeRole === "host") {
      for (const slug of MANDATORY_HOST_SLUGS) {
        const doc = docs.find((d) => d.slug === slug);
        createdConsents.push({
          id: uid("cns"),
          userId: result.user.uid,
          userUid: result.user.uid,
          userEmail: result.user.email ?? email.trim().toLowerCase(),
          userName: name.trim() || result.user.displayName || email.trim(),
          documentSlug: slug,
          documentTitle: doc?.title ?? slug,
          documentVersion: doc?.version ?? CURRENT_HOST_LEGAL_VERSION,
          consentType: "mandatory_host",
          accepted: true,
          ...(doc?.effectiveDate ? { effectiveDate: doc.effectiveDate } : {}),
          acceptedAt: ts,
        });
      }
    }
    createdConsents.push({
      id: uid("cns"),
      userId: result.user.uid,
      userUid: result.user.uid,
      userEmail: result.user.email ?? email.trim().toLowerCase(),
      userName: name.trim() || result.user.displayName || email.trim(),
      documentSlug: "marketing",
      documentTitle: "Опціональна згода на маркетингові та сервісні новини",
      documentVersion: CURRENT_LEGAL_VERSION,
      consentType: "optional_marketing",
      accepted: marketingConsent,
      acceptedAt: ts,
    });
    setState((s) => ({
      ...s,
      role: safeRole,
      users: s.users.map((u) =>
        u.id === result.user!.uid || u.uid === result.user!.uid
          ? {
              ...u,
              role: u.role === "admin" ? "admin" : safeRole,
              canHost: u.role === "admin" || safeRole === "host" || Boolean(u.canHost),
              legalAcceptedAt: ts,
              legalVersion: CURRENT_LEGAL_VERSION,
              ...(safeRole === "host"
                ? { hostTermsAcceptedAt: ts, hostTermsVersion: CURRENT_HOST_LEGAL_VERSION }
                : {}),
              marketingConsent,
              marketingConsentUpdatedAt: ts,
            }
          : u,
      ),
      legalConsents: [...createdConsents, ...(s.legalConsents ?? [])],
    }));
    if (canWriteSupabase(false)) {
      void persistUserFields(result.user.uid, {
        ...(safeRole === "host" && !authSession.isAdmin
          ? {
              role: "host",
              canHost: true,
              hostTermsAcceptedAt: ts,
              hostTermsVersion: CURRENT_HOST_LEGAL_VERSION,
            }
          : {}),
        legalAcceptedAt: ts,
        legalVersion: CURRENT_LEGAL_VERSION,
        marketingConsent,
        marketingConsentUpdatedAt: ts,
      }).catch(() => {});
      void persistUserLegalConsents(createdConsents).catch(() => {});
    }
    void emitCommercialNotification({
      userId: result.user.uid,
      userUid: result.user.uid,
      role: safeRole,
      event: "account_registered",
      title: "Вітаємо у ROVVELA",
      body: result.verificationSent
        ? "Акаунт створено. Підтвердіть електронну пошту за посиланням із листа, щоб активувати бронювання та кабінет."
        : safeRole === "host"
          ? "Акаунт власника створено та активовано. Ви можете додати свій перший об'єкт у кабінеті ROVVELA HOST."
          : "Акаунт створено та активовано. Ви можете бронювати житло або за бажанням стати власником об'єкта.",
      link: safeRole === "host" ? "/host" : "/profile",
    }).catch(() => {});
  }
  return { verificationSent: result.verificationSent };
}

export async function loginWithEmailAccount(email: string, password: string): Promise<void> {
  const user = await signInWithEmail(email, password);
  activeAuthUser = user;
  await refreshFromSupabase();
}

export async function sendResetPasswordEmail(email: string): Promise<void> {
  await sendPasswordReset(email);
}

export async function resendEmailVerification(): Promise<boolean> {
  return resendVerificationEmail(activeAuthUser?.email ?? undefined);
}

export async function checkEmailVerification(): Promise<boolean> {
  const updated = await reloadCurrentUser();
  activeAuthUser = updated;
  await refreshFromSupabase();
  return Boolean(updated?.emailVerified);
}

export async function logoutAccount(): Promise<void> {
  liveUnsub?.();
  liveUnsub = null;
  await logOut();
  activeAuthUser = null;
  setState((s) => ({ ...s, role: null, draft: null }));
  await refreshFromSupabase();
}

export async function seedDatabase(): Promise<void> {
  if (!activeAuthUser) throw new Error("Спочатку увійдіть у систему");
  if (!authSession.isAdmin || !activeAuthUser.emailVerified) {
    throw new Error("Імпорт демо-даних доступний лише підтвердженому адміністратору");
  }
  authSession = { ...authSession, syncing: true };
  emitAuth();
  try {
    await seedSupabaseDemoData();
    await refreshFromSupabase();
  } finally {
    authSession = { ...authSession, syncing: false };
    emitAuth();
  }
}

// ---------- helpers ----------
export const now = () => {
  const d = new Date();
  return `${toISODate(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:00`;
};
const uid = (p: string) =>
  `${p}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

export function currentUser(s: AppState): User | null {
  if (authSession.uid) {
    return s.users.find((u) => u.id === authSession.uid || u.uid === authSession.uid) ?? null;
  }
  if (!s.role) return null;
  return s.users.find((u) => u.id === DEMO_ACCOUNT[s.role as Role]) ?? null;
}

export function isDemoListingRecord(l: Pick<Listing, "isDemo" | "status">): boolean {
  return Boolean(l.isDemo || l.status === "demo");
}

export function canUseTestMode(
  s: Pick<AppState, "settings">,
  session: AuthSession = authSession,
): boolean {
  if (s.settings.testModeEnabled === false) return false;
  return Boolean(session.isAdmin || session.isTester);
}

export function isOwnerOfListing(
  l: Pick<Listing, "hostId" | "hostUid">,
  user: User | null,
): boolean {
  if (!user) return false;
  return (
    Boolean(user.uid && l.hostUid && l.hostUid === user.uid) ||
    Boolean(l.hostUid && l.hostUid === user.id) ||
    l.hostId === user.id
  );
}

function isAdminActor(s: AppState): boolean {
  if (isTestEnvironment()) {
    return s.role === "admin" || authSession.isAdmin;
  }
  return Boolean(authSession.isAdmin);
}

function assertCanManageListing(s: AppState, listing: Listing): void {
  if (isAdminActor(s)) return;
  const me = currentUser(s);
  if (!me || !isOwnerOfListing(listing, me)) {
    throw new Error("У вас немає прав для керування чужим оголошенням");
  }
}

export function isHostOfRecord(
  rec: { hostId: string; hostUid?: string },
  user: User | null,
): boolean {
  if (!user) return false;
  return (
    Boolean(user.uid && rec.hostUid && rec.hostUid === user.uid) ||
    Boolean(rec.hostUid && rec.hostUid === user.id) ||
    rec.hostId === user.id
  );
}

export function isTravelerOfRecord(
  rec: { travelerId: string; travelerUid?: string },
  user: User | null,
): boolean {
  if (!user) return false;
  return (
    Boolean(user.uid && rec.travelerUid && rec.travelerUid === user.uid) ||
    Boolean(rec.travelerUid && rec.travelerUid === user.id) ||
    rec.travelerId === user.id
  );
}

function makeAuditEntry(
  s: AppState,
  action: string,
  target: string,
  result: "success" | "denied" = "success",
): AuditEntry {
  const actor = currentUser(s)?.name ?? "Система";
  return {
    id: uid("au"),
    at: now(),
    actor,
    ...(authSession.uid ? { actorUid: authSession.uid } : {}),
    action,
    target,
    result,
  };
}

function audit(
  s: AppState,
  action: string,
  target: string,
  result: "success" | "denied" = "success",
  entry?: AuditEntry,
): AppState {
  const rec = entry ?? makeAuditEntry(s, action, target, result);
  return { ...s, audit: [rec, ...s.audit] };
}

const patchListing = (s: AppState, id: string, fn: (l: Listing) => Listing): AppState => ({
  ...s,
  listings: s.listings.map((l) => (l.id === id ? fn(l) : l)),
});

function createNoticeRecord(
  hostId: string,
  hostUid: string,
  text: string,
  bookingId = "",
): HostNotice {
  return { id: uid("n"), hostId, hostUid, bookingId, text, at: now(), read: false };
}

const notify = (s: AppState, hostId: string, text: string, noticeRec?: HostNotice): AppState => ({
  ...s,
  notices: [noticeRec ?? { id: uid("n"), hostId, text, at: now(), read: false }, ...s.notices],
});

// ---------- session ----------
/**
 * Switches the active UI workspace (TRAVEL / HOST / CONTROL).
 * CRITICAL: Never overwrites or downgrades the persistent account role in Supabase
 * (especially admin accounts managing their own listings in /host, or hosts browsing /).
 */
export const setRole = (role: Role | null) => {
  if (!isTestEnvironment() && role === "admin" && !authSession.isAdmin) {
    toast.error("Панель ROVVELA CONTROL доступна лише адміністраторам");
    return;
  }
  setState((s) => ({ ...s, role }));
  if (canWriteSupabase(false) && authSession.uid && role) {
    const activeUid = authSession.uid;
    void persistUserFields(activeUid, { lastActive: now() }).catch(() => {});
  }
};

/**
 * Enables host capability on the currently signed-in account without creating a duplicate profile.
 * - For a traveler: upgrades persistent profile role to 'host' and sets canHost = true.
 * - For an admin: preserves role = 'admin' untouched and sets canHost = true.
 */
export function activateHostCapability(): void {
  assertVerifiedSession();
  const ts = now();
  let targetProfileId = "";
  let shouldUpgradeRoleToHost = false;

  setState((s) => {
    const me = currentUser(s);
    if (!me) return s;
    targetProfileId = me.id;
    const isAdminAccount = authSession.isAdmin || me.role === "admin";
    shouldUpgradeRoleToHost = !isAdminAccount && me.role === "traveler";
    return {
      ...s,
      users: s.users.map((u) =>
        u.id === me.id
          ? {
              ...u,
              role: isAdminAccount ? "admin" : "host",
              canHost: true,
              lastActive: ts,
            }
          : u,
      ),
    };
  });

  authSession = {
    ...authSession,
    canHost: true,
    accountRole: authSession.isAdmin ? "admin" : "host",
  };
  emitAuth();

  if (targetProfileId && canWriteSupabase(false)) {
    void persistUserFields(targetProfileId, {
      ...(shouldUpgradeRoleToHost ? { role: "host" } : {}),
      canHost: true,
      lastActive: ts,
    }).catch((err) => reportAsyncError(err, "Не вдалося активувати кабінет власника"));
  }
}

// ---------- traveler ----------
export const toggleFavorite = (id: string) => {
  let nextFavs: string[] = [];
  let added = false;
  setState((s) => {
    const exists = s.favorites.includes(id);
    added = !exists;
    nextFavs = exists ? s.favorites.filter((f) => f !== id) : [...s.favorites, id];
    return { ...s, favorites: nextFavs };
  });
  if (canWriteSupabase(false) && authSession.uid) {
    void persistFavorites(authSession.uid, id, added).catch((err) => {
      reportAsyncError(err, "Не вдалося оновити обране");
      void refreshFromSupabase();
    });
  } else if (!authSession.uid && !isTestEnvironment()) {
    saveGuestFavorites(nextFavs);
  }
};

export function createBooking(
  listingId: string,
  from: string,
  to: string,
  guests: number,
  opts?: { initialStatus?: "awaiting_payment" | "pending"; isTest?: boolean },
): string {
  assertCommercialWriteAllowed();
  let createdBooking: Booking | null = null;
  let createdNotice: HostNotice | null = null;
  const initialStatus: BookingStatus = opts?.initialStatus ?? "pending";
  let id = `RV-${Math.floor(2000 + Math.random() * 7000)}`;

  setState((s) => {
    const l = s.listings.find((x) => x.id === listingId);
    const me = currentUser(s);
    if (!l || !me || s.role !== "traveler" || me.status === "blocked") {
      throw new Error("Бронювання недоступне");
    }
    const isDemo = isDemoListingRecord(l);
    const allowTest = isTestEnvironment() ? Boolean(opts?.isTest || authSession.isAdmin || authSession.isTester) : canUseTestMode(s, authSession);
    const shouldBeTest = Boolean(opts?.isTest || l.isTest || (isDemo && !isTestEnvironment()));

    if (!isTestEnvironment() && isDemo && !allowTest) {
      throw new Error(
        "Демонстраційні оголошення доступні лише для перегляду. Бронювання та оплата вимкнені.",
      );
    }
    if (!isTestEnvironment() && shouldBeTest && !allowTest) {
      throw new Error(
        "Тестовий режим (TEST MODE) доступний лише адміністратору та дозволеним тестувальникам.",
      );
    }

    if (
      !isVisibleToTravelers(
        l,
        s.disabledCategories,
        s.regions.filter((r) => !r.enabled).map((r) => r.id),
        s.settings.showDemoListings !== false,
        allowTest,
      )
    ) {
      throw new Error("Об'єкт недоступний для бронювання");
    }

    const relevantBookings = shouldBeTest
      ? s.bookings.filter((b) => Boolean(b.isTest))
      : getLockedBookingsForAvailability(
          listingId,
          s.bookings.filter((b) => !b.isTest),
        );
    const issue = bookingIssue(l, relevantBookings, from, to, guests);
    if (issue) throw new Error(issue);

    if (shouldBeTest) {
      id = `TB-${Math.floor(2000 + Math.random() * 7000)}`;
    }

    const effectiveCommissionPct = resolveEffectiveCommissionPct(s.settings, l);
    const providerFeePct = resolveProviderFeePct(s.settings);
    const p = calcPrice(l, from, to, guests, effectiveCommissionPct, providerFeePct);

    const hostUid = l.hostUid ?? l.hostId;
    const travelerUid = me.uid ?? me.id;
    createdBooking = {
      id,
      listingId,
      travelerId: me.id,
      travelerUid,
      hostId: l.hostId,
      hostUid,
      from,
      to,
      guests,
      nights: p.nights,
      total: p.total,
      commission: p.commission,
      commissionPct: p.commissionPct,
      providerFeePct: p.providerFeePct,
      providerFee: p.providerFee,
      netPlatformRevenue: p.netPlatformRevenue,
      status: initialStatus,
      paymentStatus: "unpaid",
      currency: l.currency ?? s.settings.defaultCurrency,
      createdAt: now(),
      ...(shouldBeTest ? { isTest: true } : {}),
    };
    createdNotice = createNoticeRecord(
      l.hostId,
      hostUid,
      shouldBeTest
        ? `[TEST] Тестове бронювання ${id} на «${l.title}» (без реальних списань)`
        : initialStatus === "awaiting_payment"
          ? `Нове бронювання ${id} на «${l.title}» очікує онлайн-оплату`
          : `Нове бронювання ${id} на «${l.title}» очікує підтвердження`,
      id,
    );

    const next: AppState = {
      ...s,
      bookings: [createdBooking, ...s.bookings],
    };
    return notify(next, l.hostId, createdNotice.text, createdNotice);
  });

  if (canWriteSupabase() && createdBooking && createdNotice) {
    const bookingSnapshot = createdBooking;
    const noticeSnapshot = createdNotice;
    void persistCreateBooking(bookingSnapshot, noticeSnapshot).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти бронювання в базі даних");
      void refreshFromSupabase();
    });
  }

  if (createdBooking) {
    const bSnap = createdBooking as Booking;
    const sNow = getState();
    const hostUser = sNow.users.find((u) => u.id === bSnap.hostId || u.uid === bSnap.hostUid);
    const travelerUser = sNow.users.find(
      (u) => u.id === bSnap.travelerId || u.uid === bSnap.travelerUid,
    );
    const listing = sNow.listings.find((l) => l.id === bSnap.listingId);
    const listingTitle = listing?.title ?? "Об'єкт";
    void emitCommercialNotification({
      userId: bSnap.hostId,
      userUid: bSnap.hostUid ?? bSnap.hostId,
      role: "host",
      event: "booking_created",
      title: `Нова заявка на бронювання ${bSnap.id}`,
      body: `${travelerUser?.name ?? "Мандрівник"} надіслав заявку на «${listingTitle}» (${bSnap.from} — ${bSnap.to}, гостей: ${bSnap.guests}, сума: ${bSnap.total} ${bSnap.currency ?? "UAH"}).`,
      emailTo: hostUser?.email,
      link: "/host/bookings",
      bookingId: bSnap.id,
    });
    void emitCommercialNotification({
      userId: bSnap.travelerId,
      userUid: bSnap.travelerUid ?? bSnap.travelerId,
      role: "traveler",
      event: "booking_created",
      title: `Заявку ${bSnap.id} надіслано`,
      body:
        bSnap.status === "awaiting_payment"
          ? `Бронювання «${listingTitle}» (${bSnap.from} — ${bSnap.to}) створено та очікує оплату.`
          : `Заявку на «${listingTitle}» (${bSnap.from} — ${bSnap.to}, ${bSnap.total} ${bSnap.currency ?? "UAH"}) надіслано власнику. Статус: очікує підтвердження.`,
      emailTo: travelerUser?.email,
      link: "/trips",
      bookingId: bSnap.id,
    });
  }

  return id;
}

export const setBookingStatus = (
  id: string,
  status: BookingStatus,
  opts?: { reason?: string },
) => {
  assertCommercialWriteAllowed();
  let targetBooking: Booking | undefined;
  let updatedBooking: Booking | undefined;
  let travelerName = "";
  let listingTitle = "Об'єкт";
  let auditEntry: AuditEntry | undefined;
  const cleanReason = (opts?.reason ?? "").trim();

  setState((s) => {
    const b = s.bookings.find((x) => x.id === id);
    if (!b) return s;
    if (
      (b.status === "completed" || b.status === "cancelled" || b.status === "rejected") &&
      s.role !== "admin"
    ) {
      throw new Error("Завершене, відхилене або скасоване бронювання неможливо змінити");
    }
    targetBooking = b;
    travelerName =
      s.users.find((u) => u.id === b.travelerId || (b.travelerUid && u.uid === b.travelerUid))
        ?.name ?? "Гість";
    const listing = s.listings.find((l) => l.id === b.listingId);
    listingTitle = listing?.title ?? "Об'єкт";

    if (status === "confirmed") {
      if (!listing) throw new Error("Об'єкт не знайдено");
      const merged = getLockedBookingsForAvailability(
        b.listingId,
        s.bookings.filter((x) => x.id !== id),
        id,
      );
      const issue = bookingIssue(listing, merged, b.from, b.to, b.guests);
      if (issue) throw new Error(issue);
    }

    let payments = s.payments;
    if (status === "confirmed") {
      const hasPay = payments.some((p) => p.bookingId === id && p.type === "payment");
      if (!hasPay) {
        const payTime = now();
        payments = [
          {
            id: `P-${id}`,
            bookingId: id,
            type: "payment",
            amount: b.total,
            status: "success",
            at: payTime,
            party: travelerName,
          },
          {
            id: `C-${id}`,
            bookingId: id,
            type: "commission",
            amount: b.commission,
            status: "success",
            at: payTime,
            party: "ROVVELA",
          },
          {
            id: `O-${id}`,
            bookingId: id,
            type: "payout",
            amount: Math.max(0, b.total - b.commission),
            status: "pending",
            at: payTime,
            party: b.hostId,
          },
          ...payments,
        ];
      }
    } else if (status === "completed") {
      payments = payments.map((p) =>
        p.bookingId === id && p.type === "payout" ? { ...p, status: "success" as const } : p,
      );
    } else if (status === "cancelled" || status === "rejected") {
      const wasPaid = payments.some((p) => p.bookingId === id && p.type === "payment");
      const hasRefund = payments.some((p) => p.bookingId === id && p.type === "refund");
      if (wasPaid && !hasRefund) {
        payments = [
          {
            id: `R-${id}`,
            bookingId: id,
            type: "refund" as const,
            amount: b.total,
            status: "pending" as const,
            at: now(),
            party: travelerName,
          },
          ...payments.filter(
            (p) => !(p.bookingId === id && (p.type === "payout" || p.type === "commission")),
          ),
        ];
      }
    }

    updatedBooking = {
      ...b,
      status,
      ...(status === "rejected"
        ? {
            rejectionReason: cleanReason || "Відхилено власником",
            refundReason: cleanReason || "Відхилено власником",
          }
        : {}),
      ...(status === "cancelled" && cleanReason ? { refundReason: cleanReason } : {}),
    };

    let next: AppState = {
      ...s,
      bookings: s.bookings.map((x) => (x.id === id ? updatedBooking! : x)),
      payments,
    };
    if (s.role === "admin") {
      auditEntry = makeAuditEntry(s, `Змінено статус бронювання: ${status}`, id);
      next = audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
    }
    return next;
  });

  if ((status === "cancelled" || status === "rejected") && targetBooking) {
    const freedId = targetBooking.id;
    bookingLocks = bookingLocks.filter((lk) => lk.bookingId !== freedId);
    emitLocks();
  } else if (status === "confirmed" && targetBooking) {
    const bSnap = targetBooking;
    const existingKeys = new Set(bookingLocks.map((lk) => lk.id));
    const added: BookingLock[] = [];
    for (let i = 0; i < bSnap.nights; i += 1) {
      const date = addDays(bSnap.from, i);
      const lockId = `${bSnap.listingId}_${date}`;
      if (!existingKeys.has(lockId)) {
        added.push({
          id: lockId,
          listingId: bSnap.listingId,
          bookingId: bSnap.id,
          date,
          hostUid: bSnap.hostUid ?? bSnap.hostId,
        });
      }
    }
    if (added.length) {
      bookingLocks = [...bookingLocks, ...added];
      emitLocks();
    }
  }

  if (canWriteSupabase() && (updatedBooking || targetBooking)) {
    void persistBookingStatus(
      updatedBooking ?? targetBooking!,
      status,
      travelerName,
      auditEntry,
      authSession.uid ?? undefined,
    ).catch((err) => {
      reportAsyncError(err, "Не вдалося оновити статус бронювання");
      void refreshFromSupabase();
    });
  }

  if (updatedBooking) {
    const bSnap = updatedBooking;
    const sNow = getState();
    const traveler = sNow.users.find(
      (u) => u.id === bSnap.travelerId || u.uid === bSnap.travelerUid,
    );
    const host = sNow.users.find((u) => u.id === bSnap.hostId || u.uid === bSnap.hostUid);
    if (status === "confirmed") {
      void emitCommercialNotification({
        userId: bSnap.travelerId,
        userUid: bSnap.travelerUid ?? bSnap.travelerId,
        role: "traveler",
        event: "booking_confirmed",
        title: `Бронювання ${bSnap.id} підтверджено`,
        body: `Власник підтвердив ваше бронювання «${listingTitle}» на ${bSnap.from} — ${bSnap.to}. Дати закріплено за вами.`,
        emailTo: traveler?.email,
        link: "/trips",
        bookingId: bSnap.id,
      });
      void emitCommercialNotification({
        userId: bSnap.hostId,
        userUid: bSnap.hostUid ?? bSnap.hostId,
        role: "host",
        event: "booking_confirmed",
        title: `Підтверджено бронювання ${bSnap.id}`,
        body: `Ви підтвердили бронювання гостя ${travelerName} на «${listingTitle}» (${bSnap.from} — ${bSnap.to}). Дати заблоковано в календарі.`,
        emailTo: host?.email,
        link: "/host/bookings",
        bookingId: bSnap.id,
      });
    } else if (status === "rejected") {
      const reasonSuffix = bSnap.rejectionReason ? ` Причина: ${bSnap.rejectionReason}.` : "";
      void emitCommercialNotification({
        userId: bSnap.travelerId,
        userUid: bSnap.travelerUid ?? bSnap.travelerId,
        role: "traveler",
        event: "booking_rejected",
        title: `Бронювання ${bSnap.id} відхилено`,
        body: `Власник відхилив заявку на «${listingTitle}» (${bSnap.from} — ${bSnap.to}).${reasonSuffix}`,
        emailTo: traveler?.email,
        link: "/trips",
        bookingId: bSnap.id,
      });
      void emitCommercialNotification({
        userId: bSnap.hostId,
        userUid: bSnap.hostUid ?? bSnap.hostId,
        role: "host",
        event: "booking_rejected",
        title: `Заявку ${bSnap.id} відхилено`,
        body: `Заявку від ${travelerName} на «${listingTitle}» (${bSnap.from} — ${bSnap.to}) відхилено. Дати залишилися вільними.`,
        emailTo: host?.email,
        link: "/host/bookings",
        bookingId: bSnap.id,
      });
    } else if (status === "cancelled") {
      void emitCommercialNotification({
        userId: bSnap.travelerId,
        userUid: bSnap.travelerUid ?? bSnap.travelerId,
        role: "traveler",
        event: "booking_cancelled",
        title: `Бронювання ${bSnap.id} скасовано`,
        body: `Бронювання «${listingTitle}» (${bSnap.from} — ${bSnap.to}) скасовано.${cleanReason ? ` Причина: ${cleanReason}.` : ""}`,
        emailTo: traveler?.email,
        link: "/trips",
        bookingId: bSnap.id,
      });
      void emitCommercialNotification({
        userId: bSnap.hostId,
        userUid: bSnap.hostUid ?? bSnap.hostId,
        role: "host",
        event: "booking_cancelled",
        title: `Бронювання ${bSnap.id} скасовано`,
        body: `Бронювання гостя ${travelerName} на «${listingTitle}» (${bSnap.from} — ${bSnap.to}) скасовано. Дати знову вільні.`,
        emailTo: host?.email,
        link: "/host/bookings",
        bookingId: bSnap.id,
      });
    } else if (status === "completed") {
      void emitCommercialNotification({
        userId: bSnap.travelerId,
        userUid: bSnap.travelerUid ?? bSnap.travelerId,
        role: "traveler",
        event: "booking_completed",
        title: `Поїздку ${bSnap.id} завершено`,
        body: `Ваше проживання у «${listingTitle}» (${bSnap.from} — ${bSnap.to}) завершено. Ви можете залишити відгук про об'єкт.`,
        emailTo: traveler?.email,
        link: "/trips",
        bookingId: bSnap.id,
      });
    }
  }
};

export const rejectBooking = (id: string, reason?: string) => {
  setBookingStatus(id, "rejected", reason !== undefined ? { reason } : undefined);
};

export const updateProfile = (
  id: string,
  patch: Partial<Pick<User, "name" | "email" | "phone" | "city" | "about">>,
) => {
  assertVerifiedSession();
  setState((s) => ({ ...s, users: s.users.map((u) => (u.id === id ? { ...u, ...patch } : u)) }));
  if (canWriteSupabase(false) && authSession.uid) {
    const targetId = id === authSession.uid || authSession.isAdmin ? id : authSession.uid;
    const { email: _email, ...safePatch } = patch;
    void persistUserFields(targetId, { ...safePatch, lastActive: now() }).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти профіль у Supabase");
      void refreshFromSupabase();
    });
  }
};

export function addReview(listingId: string, rating: number, text: string): string {
  assertCommercialWriteAllowed();
  const cleanText = text.trim();
  if (cleanText.length < 3) throw new Error("Напишіть щонайменше кілька слів у відгуку");
  const safeRating = Math.min(5, Math.max(1, Math.round(rating)));
  let reviewId = "";
  let createdReview: Review | null = null;
  let listingHostUid = "";

  setState((s) => {
    const me = currentUser(s);
    const l = s.listings.find((x) => x.id === listingId);
    if (!me || !l) throw new Error("Неможливо залишити відгук");
    const hasCompletedTrip = s.bookings.some(
      (b) => b.listingId === listingId && b.status === "completed" && isTravelerOfRecord(b, me),
    );
    if (!hasCompletedTrip) {
      throw new Error("Відгук можна залишити лише після завершеної поїздки");
    }
    const alreadyReviewed = s.reviews.some(
      (r) =>
        r.listingId === listingId && (r.authorId === me.id || (me.uid && r.authorUid === me.uid)),
    );
    if (alreadyReviewed) {
      throw new Error("Ви вже залишили відгук на цей об'єкт");
    }

    reviewId = uid("rev");
    listingHostUid = l.hostUid ?? l.hostId;
    createdReview = {
      id: reviewId,
      listingId,
      authorId: me.id,
      authorUid: me.uid ?? me.id,
      hostUid: listingHostUid,
      rating: safeRating,
      text: cleanText,
      at: now(),
      status: "published",
      complaint: "",
      hiddenReason: "",
      reply: "",
    };

    const nextReviews = [createdReview, ...s.reviews];
    const visibleForListing = nextReviews.filter(
      (r) => r.listingId === listingId && r.status !== "hidden",
    );
    const totalCount = Math.max(l.reviewsCount + 1, visibleForListing.length);
    const avg =
      l.reviewsCount > 0
        ? Math.round(((l.rating * l.reviewsCount + safeRating) / (l.reviewsCount + 1)) * 10) / 10
        : safeRating;

    return {
      ...s,
      reviews: nextReviews,
      listings: s.listings.map((x) =>
        x.id === listingId ? { ...x, rating: avg, reviewsCount: totalCount } : x,
      ),
    };
  });

  if (canWriteSupabase() && createdReview && listingHostUid) {
    void persistNewReview(createdReview, listingHostUid).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти відгук");
      void refreshFromSupabase();
    });
  }
  return reviewId;
}

export function sendTravelerMessage(listingId: string, text: string): string {
  assertCommercialWriteAllowed();
  const clean = text.trim();
  if (!clean) throw new Error("Введіть повідомлення");
  let threadId = "";
  let activeThread: Thread | null = null;

  setState((s) => {
    const me = currentUser(s);
    const l = s.listings.find((x) => x.id === listingId);
    if (!me || !l) throw new Error("Неможливо надіслати повідомлення");

    const existing = s.threads.find((t) => t.listingId === listingId && isTravelerOfRecord(t, me));
    const msg = { from: "guest" as const, text: clean, at: now() };

    if (existing) {
      threadId = existing.id;
      const nextMessages = [...existing.messages, msg];
      activeThread = { ...existing, unread: true, messages: nextMessages };
      return {
        ...s,
        threads: s.threads.map((t) => (t.id === existing.id ? activeThread! : t)),
      };
    }

    threadId = uid("th");
    activeThread = {
      id: threadId,
      listingId,
      travelerId: me.id,
      travelerUid: me.uid ?? me.id,
      hostId: l.hostId,
      hostUid: l.hostUid ?? l.hostId,
      unread: true,
      messages: [msg],
    };
    return { ...s, threads: [activeThread, ...s.threads] };
  });

  if (canWriteSupabase() && activeThread) {
    void persistThreadMessage(activeThread, "guest", clean).catch((err) =>
      reportAsyncError(err, "Не вдалося надіслати повідомлення"),
    );
  }
  return threadId;
}

export function createTicket(from: "traveler" | "host", subject: string, text: string): string {
  assertCommercialWriteAllowed();
  const cleanSubject = subject.trim();
  const cleanText = text.trim();
  if (cleanSubject.length < 3 || cleanText.length < 5) {
    throw new Error("Вкажіть тему та опис звернення");
  }
  let created: Ticket | null = null;

  setState((s) => {
    const me = currentUser(s);
    if (!me) throw new Error("Увійдіть у профіль для створення звернення");
    const ts = now();
    created = {
      id: `SUP-${Math.floor(400 + Math.random() * 599)}`,
      userId: me.id,
      userUid: me.uid ?? me.id,
      from,
      subject: cleanSubject,
      status: "open",
      updatedAt: ts,
      messages: [{ from: "user", text: cleanText, at: ts }],
    };
    return { ...s, tickets: [created, ...s.tickets] };
  });

  if (canWriteSupabase() && created) {
    void persistNewTicket(created).catch((err) => {
      reportAsyncError(err, "Не вдалося створити звернення");
      void refreshFromSupabase();
    });
  }
  return (created as Ticket | null)?.id ?? "";
}

export function replyUserTicket(id: string, text: string) {
  assertCommercialWriteAllowed();
  const clean = text.trim();
  if (!clean) return;
  let nextPatch: Partial<{ status: Ticket["status"]; messages: Ticket["messages"]; updatedAt: string }> | undefined;

  setState((s) => ({
    ...s,
    tickets: s.tickets.map((t) => {
      if (t.id !== id || t.status === "resolved") return t;
      const updatedAt = now();
      const messages = [...t.messages, { from: "user" as const, text: clean, at: updatedAt }];
      nextPatch = { updatedAt, messages };
      return { ...t, updatedAt, messages };
    }),
  }));

  if (canWriteSupabase() && nextPatch) {
    void persistTicketPatch(id, nextPatch).catch((err) =>
      reportAsyncError(err, "Не вдалося надіслати повідомлення в підтримку"),
    );
  }
}

// ---------- host: wizard ----------
export function emptyForm(): ListingForm {
  return {
    category: null,
    title: "",
    description: "",
    guests: 2,
    sleeps: 2,
    bedrooms: 1,
    beds: 1,
    bathrooms: 1,
    features: [],
    country: "Україна",
    region: "",
    city: "",
    address: "",
    lat: 0,
    lng: 0,
    photos: [],
    amenities: [],
    price: 0,
    currency: "UAH",
    includedGuests: 2,
    extraGuestFee: 0,
    minNights: 1,
    deposit: 0,
    cancellation: "moderate",
    checkIn: "15:00",
    checkOut: "11:00",
    blockedDates: [],
    seasonal: [],
  };
}

let draftSaveTimer: ReturnType<typeof setTimeout> | null = null;

export const saveDraft = (draft: Draft) => {
  const stamped = { ...draft, savedAt: now() };
  setState((s) => ({ ...s, draft: stamped }));
  if (canWriteSupabase(false) && authSession.uid) {
    const uidToSave = authSession.uid;
    if (draftSaveTimer) clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(() => {
      void persistDraft(uidToSave, stamped).catch((err) =>
        reportAsyncError(err, "Не вдалося зберегти чернетку у хмарі"),
      );
    }, 800);
  }
};

export const clearDraft = () => {
  if (draftSaveTimer) {
    clearTimeout(draftSaveTimer);
    draftSaveTimer = null;
  }
  setState((s) => ({ ...s, draft: null }));
  if (canWriteSupabase(false) && authSession.uid) {
    void persistDraft(authSession.uid, null).catch(() => {});
  }
};

export function startNewDraft() {
  saveDraft({ listingId: "", step: 1, agreed: false, savedAt: now(), form: emptyForm() });
}

export function editListingAsDraft(id: string) {
  let nextDraft: Draft | null = null;
  setState((s) => {
    const l = s.listings.find((x) => x.id === id);
    if (!l) return s;
    assertCanManageListing(s, l);
    if (l.status === "blocked" && !isAdminActor(s)) {
      throw new Error("Заблоковане оголошення може змінити або відновити лише адміністратор");
    }
    const {
      id: _i,
      status: _s,
      isDemo: _d,
      hostId: _h,
      hostUid: _hu,
      pausedBy: _p,
      moderationNote: _m,
      rating: _r,
      reviewsCount: _c,
      views: _v,
      createdAt: _ca,
      updatedAt: _u,
      history: _hi,
      ...form
    } = l;
    nextDraft = { listingId: id, step: 1, agreed: false, savedAt: now(), form };
    return { ...s, draft: nextDraft };
  });
  if (nextDraft && canWriteSupabase(false) && authSession.uid) {
    void persistDraft(authSession.uid, nextDraft).catch(() => {});
  }
}

/**
 * Validates and submits the draft.
 * Valid listings without safety flags auto-publish immediately ("published").
 * Suspicious listings (or listings under admin hold / strict pre-moderation)
 * are automatically routed to manual review ("moderation") with clear reasons.
 */
export function submitDraft(): string {
  assertCommercialWriteAllowed();
  let listingId = "";
  let savedListing: Listing | null = null;
  let isNew = false;
  let createdNotice: HostNotice | null = null;

  setState((s) => {
    const d = s.draft;
    if (!d || !d.form.category || !d.agreed || validateForm(d.form, s.settings).length) {
      throw new Error("Заповніть обов’язкові поля та погодьтеся з правилами");
    }
    const me = currentUser(s);
    const adminActor = isAdminActor(s);
    const hostId = me?.id ?? DEMO_ACCOUNT.host;
    const hostUid = me?.uid ?? authSession.uid ?? hostId;

    const existing = d.listingId ? s.listings.find((x) => x.id === d.listingId) : undefined;
    if (d.listingId) {
      if (!existing) throw new Error("Об'єкт не знайдено");
      assertCanManageListing(s, existing);
      if (existing.status === "blocked" && !adminActor) {
        throw new Error("Заблоковане оголошення може відновити лише адміністратор");
      }
    }

    const safety = evaluateListingSafety(d.form, s.settings, {
      existingListings: s.listings,
      ...(d.listingId ? { editingListingId: d.listingId } : {}),
    });

    const requiresAdminRecheck =
      Boolean(existing) &&
      !adminActor &&
      (existing!.status === "rejected" ||
        existing!.status === "needs_fixes" ||
        (existing!.status === "paused" && existing!.pausedBy === "admin"));

    const status: ListingStatus = requiresAdminRecheck ? "moderation" : safety.status;
    const noteParts: string[] = [];
    if (!safety.passed && safety.reasons.length > 0) {
      noteParts.push(`Автоматична перевірка безпеки: ${safety.reasons.join("; ")}`);
    }
    if (requiresAdminRecheck) {
      noteParts.push("Повторна перевірка після рішення адміністратора");
    }
    if (status === "moderation" && noteParts.length === 0 && s.settings.premoderation) {
      noteParts.push("Увімкнено обов’язкову ручну премодерацію платформи");
    }
    const moderationNote = status === "moderation" ? noteParts.join(". ") : "";

    const entry = {
      at: now(),
      actor: me?.name ?? "Власник",
      action:
        status === "published"
          ? d.listingId
            ? "Оновлено та автоматично опубліковано"
            : "Об'єкт створено та автоматично опубліковано"
          : d.listingId
            ? "Оновлено та направлено на перевірку безпеки"
            : "Об'єкт створено та направлено на перевірку безпеки",
      note: moderationNote,
    };

    let listings: Listing[];
    if (d.listingId && existing) {
      listingId = d.listingId;
      isNew = false;
      listings = s.listings.map((l) => {
        if (l.id !== d.listingId) return l;
        savedListing = {
          ...l,
          ...d.form,
          category: d.form.category as CategoryId,
          status,
          pausedBy: "",
          moderationNote,
          updatedAt: now(),
          history: [...l.history, entry],
        };
        return savedListing;
      });
    } else {
      listingId = uid("l");
      isNew = true;
      savedListing = {
        ...d.form,
        category: d.form.category,
        id: listingId,
        status,
        hostId,
        hostUid,
        pausedBy: "",
        moderationNote,
        rating: 0,
        reviewsCount: 0,
        views: 0,
        createdAt: now(),
        updatedAt: now(),
        history: [entry],
      };
      listings = [savedListing, ...s.listings];
    }

    const noticeText =
      status === "published"
        ? `«${d.form.title}» автоматично опубліковано та доступне в каталозі`
        : `«${d.form.title}» направлено на перевірку безпеки${safety.reasons[0] ? `: ${safety.reasons[0]}` : ""}`;
    createdNotice = createNoticeRecord(hostId, hostUid, noticeText);
    return notify({ ...s, listings, draft: null }, hostId, createdNotice.text, createdNotice);
  });

  if (canWriteSupabase() && savedListing && createdNotice) {
    void persistListing(savedListing, isNew, createdNotice).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти об'єкт у Supabase");
      void refreshFromSupabase();
    });
    if (authSession.uid) {
      void persistDraft(authSession.uid, null).catch(() => {});
    }
  }
  return listingId;
}

export function reportListing(listingId: string, reason: string): string {
  assertCommercialWriteAllowed();
  const cleanReason = reason.trim();
  if (cleanReason.length < 5) {
    throw new Error("Опишіть причину скарги (щонайменше 5 символів)");
  }
  const s = getState();
  const listing = s.listings.find((l) => l.id === listingId);
  if (!listing) throw new Error("Об'єкт не знайдено");
  const fromRole = s.role === "host" ? "host" : "traveler";
  return createTicket(fromRole, `Скарга на оголошення [${listing.id}]: ${listing.title}`, cleanReason);
}

// ---------- host: listings ----------
export const hostPause = (id: string, pause: boolean) => {
  assertCommercialWriteAllowed();
  let updated: Listing | undefined;
  setState((s) => {
    const target = s.listings.find((x) => x.id === id);
    if (!target) return s;
    assertCanManageListing(s, target);
    return patchListing(s, id, (l) => {
      if (pause && l.status !== "published") return l;
      if (!pause && !(l.status === "paused" && l.pausedBy === "host")) return l;
      updated = {
        ...l,
        status: pause ? "paused" : "published",
        pausedBy: pause ? "host" : "",
        updatedAt: now(),
        history: [
          ...l.history,
          {
            at: now(),
            actor: "Власник",
            action: pause ? "Власник призупинив публікацію" : "Власник відновив публікацію",
            note: "",
          },
        ],
      };
      return updated;
    });
  });
  if (canWriteSupabase() && updated) {
    void persistListing(updated, false).catch((err) =>
      reportAsyncError(err, "Не вдалося оновити статус об'єкта"),
    );
  }
};

export const deleteListing = (id: string) => {
  assertCommercialWriteAllowed();
  setState((s) => {
    const target = s.listings.find((x) => x.id === id);
    if (!target) return s;
    assertCanManageListing(s, target);
    return { ...s, listings: s.listings.filter((l) => l.id !== id) };
  });
  if (canWriteSupabase()) {
    void persistDeleteListing(id).catch((err) => {
      reportAsyncError(err, "Не вдалося видалити об'єкт");
      void refreshFromSupabase();
    });
  }
};

export const toggleBlockedDate = (id: string, date: string, reason?: string) => {
  assertCommercialWriteAllowed();
  if (!isValidISODate(date)) {
    throw new Error("Некоректний формат дати");
  }
  let updated: Listing | undefined;
  setState((s) => {
    const target = s.listings.find((x) => x.id === id);
    if (!target) return s;
    assertCanManageListing(s, target);
    const bookedConflicts = findBookedConflictsInDates(id, s.bookings, [date], {
      includeTest: Boolean(target.isTest),
    });
    if (bookedConflicts.length > 0) {
      throw new Error(
        "Цю дату вже зайнято підтвердженим бронюванням — її не можна відкрити або перекрити вручну.",
      );
    }
    const cleanReason = (reason ?? "").trim();
    return patchListing(s, id, (l) => {
      const isCurrentlyBlocked = l.blockedDates.includes(date);
      const nextReasons: Record<string, string> = { ...(l.blockedReasons ?? {}) };
      if (isCurrentlyBlocked) {
        delete nextReasons[date];
      } else if (cleanReason) {
        nextReasons[date] = cleanReason;
      }
      updated = {
        ...l,
        updatedAt: now(),
        blockedDates: isCurrentlyBlocked
          ? l.blockedDates.filter((d) => d !== date)
          : [...l.blockedDates, date].sort(),
        blockedReasons: nextReasons,
      };
      return updated;
    });
  });
  if (canWriteSupabase() && updated) {
    void persistListing(updated, false).catch((err) => {
      reportAsyncError(err, "Не вдалося оновити календар");
      void refreshFromSupabase();
    });
  }
};

/**
 * Bulk-blocks or bulk-unblocks an arbitrary set of dates (period, full month, multiple months,
 * or partial reopening inside a closed month).
 * Confirmed bookings are ALWAYS preserved and returned in `skippedBooked` so the owner sees a clear warning.
 */
export function setBlockedDatesBatch(
  id: string,
  dates: string[],
  action: "block" | "unblock",
  reason?: string,
): { changed: string[]; skippedBooked: string[] } {
  assertCommercialWriteAllowed();
  const uniqueValidDates = Array.from(new Set(dates.filter((d) => isValidISODate(d)))).sort();
  if (uniqueValidDates.length === 0) {
    return { changed: [], skippedBooked: [] };
  }

  let updated: Listing | undefined;
  let changed: string[] = [];
  let skippedBooked: string[] = [];

  setState((s) => {
    const target = s.listings.find((x) => x.id === id);
    if (!target) throw new Error("Об'єкт не знайдено");
    assertCanManageListing(s, target);

    const bookedConflicts = new Set(
      findBookedConflictsInDates(id, s.bookings, uniqueValidDates, {
        includeTest: Boolean(target.isTest),
      }),
    );
    skippedBooked = uniqueValidDates.filter((d) => bookedConflicts.has(d));
    const eligible = uniqueValidDates.filter((d) => !bookedConflicts.has(d));
    if (eligible.length === 0) return s;

    const cleanReason = (reason ?? "").trim();
    return patchListing(s, id, (l) => {
      const blockedSet = new Set(l.blockedDates);
      const nextReasons: Record<string, string> = { ...(l.blockedReasons ?? {}) };
      const touched: string[] = [];

      if (action === "block") {
        for (const d of eligible) {
          const prevReason = nextReasons[d] ?? "";
          if (!blockedSet.has(d) || (cleanReason && prevReason !== cleanReason)) {
            touched.push(d);
          }
          blockedSet.add(d);
          if (cleanReason) {
            nextReasons[d] = cleanReason;
          }
        }
      } else {
        for (const d of eligible) {
          if (blockedSet.has(d)) {
            blockedSet.delete(d);
            delete nextReasons[d];
            touched.push(d);
          }
        }
      }

      changed = touched;
      if (touched.length === 0) return l;

      updated = {
        ...l,
        updatedAt: now(),
        blockedDates: Array.from(blockedSet).sort(),
        blockedReasons: nextReasons,
      };
      return updated;
    });
  });

  if (canWriteSupabase() && updated) {
    void persistListing(updated, false).catch((err) => {
      reportAsyncError(err, "Не вдалося оновити доступність календаря");
      void refreshFromSupabase();
    });
  }

  return { changed, skippedBooked };
}

/** Updates the listing's standard nightly price for future bookings without touching existing bookings. */
export const setBasePrice = (id: string, price: number) => {
  assertCommercialWriteAllowed();
  const cleanPrice = Math.round(Number(price));
  if (!Number.isFinite(cleanPrice) || cleanPrice < 1) {
    throw new Error("Ціна за ніч має бути додатною сумою");
  }
  let updated: Listing | undefined;
  setState((s) => {
    const target = s.listings.find((x) => x.id === id);
    if (!target) return s;
    assertCanManageListing(s, target);
    return patchListing(s, id, (l) => {
      updated = { ...l, updatedAt: now(), price: cleanPrice };
      return updated;
    });
  });
  if (canWriteSupabase() && updated) {
    void persistListing(updated, false).catch((err) => {
      reportAsyncError(err, "Не вдалося оновити стандартну ціну");
      void refreshFromSupabase();
    });
  }
};

export const setSeasonal = (id: string, seasonal: SeasonalPrice[]) => {
  assertCommercialWriteAllowed();
  let updated: Listing | undefined;
  setState((s) => {
    const target = s.listings.find((x) => x.id === id);
    if (!target) return s;
    assertCanManageListing(s, target);
    return patchListing(s, id, (l) => {
      updated = { ...l, updatedAt: now(), seasonal };
      return updated;
    });
  });
  if (canWriteSupabase() && updated) {
    void persistListing(updated, false).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти сезонні ціни");
      void refreshFromSupabase();
    });
  }
};

/** Adds or updates a single-date (`from === to`) or period (`from <= to`) custom price rule. */
export function upsertSeasonalPrice(
  id: string,
  entry: { id?: string; from: string; to: string; price: number; label?: string },
): SeasonalPrice {
  assertCommercialWriteAllowed();
  if (!isValidISODate(entry.from) || !isValidISODate(entry.to) || entry.from > entry.to) {
    throw new Error("Вкажіть коректну дату або період (початок не може бути пізніше кінця)");
  }
  const cleanPrice = Math.round(Number(entry.price));
  if (!Number.isFinite(cleanPrice) || cleanPrice < 1) {
    throw new Error("Ціна за ніч має бути додатною сумою");
  }
  const cleanLabel = entry.label?.trim();
  const nextRule: SeasonalPrice = {
    id: entry.id || uid("sp"),
    from: entry.from,
    to: entry.to,
    price: cleanPrice,
    ...(cleanLabel ? { label: cleanLabel } : {}),
  };

  let updated: Listing | undefined;
  setState((s) => {
    const target = s.listings.find((x) => x.id === id);
    if (!target) throw new Error("Об'єкт не знайдено");
    assertCanManageListing(s, target);
    return patchListing(s, id, (l) => {
      // Replace existing rule with same ID or exact same [from, to] interval
      const filtered = l.seasonal.filter(
        (sp) => sp.id !== nextRule.id && !(sp.from === nextRule.from && sp.to === nextRule.to),
      );
      updated = {
        ...l,
        updatedAt: now(),
        seasonal: [...filtered, nextRule].sort((a, b) => a.from.localeCompare(b.from)),
      };
      return updated;
    });
  });

  if (canWriteSupabase() && updated) {
    void persistListing(updated, false).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти ціну на обрані дати");
      void refreshFromSupabase();
    });
  }

  return nextRule;
}

export const setMinNights = (id: string, minNights: number) => {
  assertCommercialWriteAllowed();
  const safeMin = Math.max(1, Math.min(90, Math.round(Number(minNights) || 1)));
  let updated: Listing | undefined;
  setState((s) => {
    const target = s.listings.find((x) => x.id === id);
    if (!target) return s;
    assertCanManageListing(s, target);
    return patchListing(s, id, (l) => {
      updated = { ...l, updatedAt: now(), minNights: safeMin };
      return updated;
    });
  });
  if (canWriteSupabase() && updated) {
    void persistListing(updated, false).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти мінімальний термін");
      void refreshFromSupabase();
    });
  }
};

export const markNoticesRead = (hostId: string) => {
  const idsToMark: string[] = [];
  setState((s) => {
    const me = currentUser(s);
    const nextNotices = s.notices.map((n) => {
      const match =
        n.hostId === hostId ||
        (me && (n.hostUid === me.uid || n.hostUid === me.id || n.hostId === me.id));
      if (match && !n.read) idsToMark.push(n.id);
      return match ? { ...n, read: true } : n;
    });
    return { ...s, notices: nextNotices };
  });
  if (canWriteSupabase() && idsToMark.length) {
    void persistNotificationsRead(idsToMark).catch((err) =>
      reportAsyncError(err, "Не вдалося позначити сповіщення"),
    );
  }
};

export const sendThreadMessage = (threadId: string, text: string) => {
  assertCommercialWriteAllowed();
  let targetThread: Thread | undefined;
  setState((s) => ({
    ...s,
    threads: s.threads.map((t) => {
      if (t.id !== threadId) return t;
      const nextMessages = [...t.messages, { from: "host" as const, text, at: now() }];
      targetThread = { ...t, unread: false, messages: nextMessages };
      return targetThread;
    }),
  }));
  if (canWriteSupabase() && targetThread) {
    void persistThreadMessage(targetThread, "host", text).catch((err) => {
      reportAsyncError(err, "Не вдалося надіслати повідомлення");
      void refreshFromSupabase();
    });
  }
};

export const markThreadRead = (threadId: string) => {
  setState((s) => ({
    ...s,
    threads: s.threads.map((t) => (t.id === threadId ? { ...t, unread: false } : t)),
  }));
  if (canWriteSupabase()) {
    void persistThreadRead(threadId).catch(() => {});
  }
};

export const replyReview = (id: string, reply: string) => {
  assertCommercialWriteAllowed();
  setState((s) => ({ ...s, reviews: s.reviews.map((r) => (r.id === id ? { ...r, reply } : r)) }));
  if (canWriteSupabase()) {
    void persistReviewPatch(id, { reply }).catch((err) => {
      reportAsyncError(err, "Не вдалося надіслати відповідь");
      void refreshFromSupabase();
    });
  }
};

export const flagReview = (id: string, complaint: string) => {
  assertCommercialWriteAllowed();
  setState((s) => ({
    ...s,
    reviews: s.reviews.map((r) =>
      r.id === id ? { ...r, status: "flagged" as const, complaint } : r,
    ),
  }));
  if (canWriteSupabase()) {
    void persistReviewPatch(id, { status: "flagged", complaint }).catch((err) => {
      reportAsyncError(err, "Не вдалося надіслати скаргу");
      void refreshFromSupabase();
    });
  }
};

// ---------- admin ----------
export function moderate(id: string, decision: Decision, note: string) {
  assertCommercialWriteAllowed({ adminOnly: true });
  let updated: Listing | undefined;
  let notice: HostNotice | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const l = s.listings.find((x) => x.id === id);
    if (!l) return s;
    const d = DECISIONS[decision];
    if (d.needsReason && note.trim().length < 5) return s;
    const actor = currentUser(s)?.name ?? "Модератор";
    let next = patchListing(s, id, (x) => {
      updated = {
        ...x,
        status: d.status,
        pausedBy: decision === "pause" ? "admin" : "",
        moderationNote: d.needsReason ? note : "",
        updatedAt: now(),
        history: [...x.history, { at: now(), actor, action: d.action, note }],
      };
      return updated;
    });
    notice = createNoticeRecord(
      l.hostId,
      l.hostUid ?? l.hostId,
      `${d.action}: «${l.title}»${note ? ` — ${note}` : ""}`,
    );
    next = notify(next, l.hostId, notice.text, notice);
    auditEntry = makeAuditEntry(next, d.action, l.title);
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && updated) {
    void persistListing(updated, false, notice, auditEntry, authSession.uid ?? undefined).catch(
      (err) => reportAsyncError(err, "Не вдалося зберегти рішення модерації"),
    );
  }
}

export const adminUpdateListing = (
  id: string,
  patch: Partial<Pick<Listing, "title" | "description" | "category" | "region" | "city" | "price">>,
) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let updated: Listing | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const l = s.listings.find((x) => x.id === id);
    if (!l) return s;
    const actor = currentUser(s)?.name ?? "Адміністратор";
    const next = patchListing(s, id, (x) => {
      updated = {
        ...x,
        ...patch,
        updatedAt: now(),
        history: [
          ...x.history,
          {
            at: now(),
            actor,
            action: "Адміністратор відредагував дані",
            note: Object.keys(patch).join(", "),
          },
        ],
      };
      return updated;
    });
    auditEntry = makeAuditEntry(next, "Відредаговано дані об'єкта", l.title);
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && updated) {
    void persistListing(updated, false, undefined, auditEntry, authSession.uid ?? undefined).catch(
      (err) => {
        reportAsyncError(err, "Не вдалося оновити дані об'єкта");
        void refreshFromSupabase();
      },
    );
  }
};

export const setUserStatus = (id: string, status: User["status"], reason: string) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let activity: User["activity"] | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const u = s.users.find((x) => x.id === id);
    if (!u) return s;
    const text = status === "blocked" ? `Доступ заблоковано: ${reason}` : "Доступ відновлено";
    activity = [{ at: now(), text }, ...u.activity];
    const next = {
      ...s,
      users: s.users.map((x) =>
        x.id === id ? { ...x, status, activity: activity ?? x.activity } : x,
      ),
    };
    auditEntry = makeAuditEntry(
      next,
      status === "blocked" ? "Заблоковано користувача" : "Відновлено доступ користувача",
      u.name,
    );
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && activity) {
    void persistUserFields(id, { status, activity }).catch((err) =>
      reportAsyncError(err, "Не вдалося змінити статус користувача"),
    );
    if (auditEntry && authSession.uid) {
      void persistAuditOnly(auditEntry, authSession.uid).catch(() => {});
    }
  }
};

export const setUserTester = (id: string, isTester: boolean) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const u = s.users.find((x) => x.id === id);
    if (!u) return s;
    const text = isTester
      ? "Надано доступ до TEST MODE"
      : "Вимкнено доступ до TEST MODE";
    const activity = [{ at: now(), text }, ...u.activity];
    const next = {
      ...s,
      users: s.users.map((x) => (x.id === id ? { ...x, isTester, activity } : x)),
    };
    auditEntry = makeAuditEntry(next, text, u.name);
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase()) {
    void persistUserFields(id, { isTester }).catch((err) =>
      reportAsyncError(err, "Не вдалося оновити права тестувальника"),
    );
    if (auditEntry && authSession.uid) {
      void persistAuditOnly(auditEntry, authSession.uid).catch(() => {});
    }
  }
};

export const applyLocalTestDataCleanup = () => {
  setState((s) => {
    const testBookingIds = new Set(s.bookings.filter((b) => b.isTest).map((b) => b.id));
    const next: AppState = {
      ...s,
      listings: s.listings.filter((l) => !l.isTest),
      bookings: s.bookings.filter((b) => !b.isTest),
      payments: s.payments.filter((p) => !p.isTest && !testBookingIds.has(p.bookingId)),
      notifications: s.notifications.filter((n) => !n.isTest),
    };
    return audit(next, "Очищено тестові дані (TEST MODE)", "test_data", "success");
  });
};

export const moderateReview = (
  id: string,
  action: "hide" | "restore" | "dismiss",
  reason: string,
) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let auditEntry: AuditEntry | undefined;
  let patch: Partial<{ status: Review["status"]; complaint: string; hiddenReason: string }> | undefined;

  setState((s) => {
    const next = {
      ...s,
      reviews: s.reviews.map((r) => {
        if (r.id !== id) return r;
        if (action === "hide") {
          patch = { status: "hidden", hiddenReason: reason };
          return { ...r, status: "hidden" as const, hiddenReason: reason };
        }
        patch = {
          status: "published",
          hiddenReason: "",
          ...(action === "dismiss" ? { complaint: "" } : {}),
        };
        return {
          ...r,
          status: "published" as const,
          hiddenReason: "",
          complaint: action === "dismiss" ? "" : r.complaint,
        };
      }),
    };
    const label =
      action === "hide"
        ? "Приховано відгук"
        : action === "restore"
          ? "Відновлено відгук"
          : "Скаргу на відгук відхилено";
    auditEntry = makeAuditEntry(next, label, id);
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && patch) {
    void persistReviewPatch(id, patch, auditEntry, authSession.uid ?? undefined).catch((err) => {
      reportAsyncError(err, "Не вдалося оновити відгук");
      void refreshFromSupabase();
    });
  }
};

export const replyTicket = (id: string, text: string) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let nextPatch: Partial<{ status: Ticket["status"]; messages: Ticket["messages"]; updatedAt: string }> | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const next = {
      ...s,
      tickets: s.tickets.map((t) => {
        if (t.id !== id) return t;
        const status = (t.status === "open" ? "in_progress" : t.status) as TicketStatus;
        const updatedAt = now();
        const messages = [...t.messages, { from: "support" as const, text, at: updatedAt }];
        nextPatch = { status, updatedAt, messages };
        return { ...t, status, updatedAt, messages };
      }),
    };
    auditEntry = makeAuditEntry(next, "Відповідь на звернення", id);
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && nextPatch) {
    void persistTicketPatch(id, nextPatch, auditEntry, authSession.uid ?? undefined).catch(
      (err) => {
        reportAsyncError(err, "Не вдалося відповісти на звернення");
        void refreshFromSupabase();
      },
    );
  }
};

export const setTicketStatus = (id: string, status: TicketStatus) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let updatedAt = now();
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    updatedAt = now();
    const next = {
      ...s,
      tickets: s.tickets.map((t) => (t.id === id ? { ...t, status, updatedAt } : t)),
    };
    auditEntry = makeAuditEntry(
      next,
      `Статус звернення: ${status === "resolved" ? "вирішено" : status === "open" ? "відкрито" : "в роботі"}`,
      id,
    );
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase()) {
    void persistTicketPatch(
      id,
      { status, updatedAt },
      auditEntry,
      authSession.uid ?? undefined,
    ).catch((err) => {
      reportAsyncError(err, "Не вдалося змінити статус звернення");
      void refreshFromSupabase();
    });
  }
};

export const refundBooking = (bookingId: string, reason = "") => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let targetBooking: Booking | undefined;
  let travelerName = "";
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const b = s.bookings.find((x) => x.id === bookingId);
    if (!b || s.payments.some((p) => p.bookingId === bookingId && p.type === "refund")) return s;
    targetBooking = b;
    travelerName =
      s.users.find((u) => u.id === b.travelerId || (b.travelerUid && u.uid === b.travelerUid))
        ?.name ?? "Гість";
    const next: AppState = {
      ...s,
      bookings: s.bookings.map((x) =>
        x.id === bookingId ? { ...x, status: "cancelled" as const } : x,
      ),
      payments: [
        {
          id: `R-${bookingId}`,
          bookingId,
          type: "refund" as const,
          amount: b.total,
          status: "pending" as const,
          at: now(),
          party: travelerName,
        },
        ...s.payments.filter(
          (p) => !(p.bookingId === bookingId && (p.type === "payout" || p.type === "commission")),
        ),
      ],
    };
    auditEntry = makeAuditEntry(
      next,
      "Оформлено повернення (демо)",
      `${bookingId}${reason ? " — " + reason : ""}`,
    );
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && targetBooking) {
    const refundedBooking = targetBooking;
    void persistBookingRefundUpdate({
      booking: refundedBooking,
      nextBookingStatus: "cancelled",
      nextPaymentStatus: "refunded",
      cumulativeRefunded: refundedBooking.total,
      refundRef: `R-${refundedBooking.id}`,
      refundReason: reason || "Оформлено повернення адміністратором",
      ...(auditEntry ? { auditEntry } : {}),
      ...(authSession.uid ? { actorUid: authSession.uid } : {}),
    }).catch((err) => {
      reportAsyncError(err, "Не вдалося оформити повернення");
      void refreshFromSupabase();
    });
  }
};

export const setPaymentStatus = (id: string, status: "success" | "failed") => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let auditEntry: AuditEntry | undefined;
  setState((s) => {
    const next = { ...s, payments: s.payments.map((p) => (p.id === id ? { ...p, status } : p)) };
    auditEntry = makeAuditEntry(
      next,
      status === "success"
        ? "Операцію позначено виконаною (демо)"
        : "Операцію позначено невдалою (демо)",
      id,
    );
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });
  if (canWriteSupabase()) {
    void persistPaymentStatus(id, status, auditEntry, authSession.uid ?? undefined).catch((err) => {
      reportAsyncError(err, "Не вдалося оновити статус платежу");
      void refreshFromSupabase();
    });
  }
};

export const toggleCategory = (id: CategoryId, label: string) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let snapshot: AppState | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const off = s.disabledCategories.includes(id);
    const nextDisabled = off
      ? s.disabledCategories.filter((c) => c !== id)
      : [...s.disabledCategories, id];
    const next = { ...s, disabledCategories: nextDisabled };
    snapshot = next;
    auditEntry = makeAuditEntry(next, off ? "Увімкнено категорію" : "Вимкнено категорію", label);
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && snapshot) {
    void persistPlatformSettings(
      snapshot.settings,
      snapshot.disabledCategories,
      snapshot.regions,
      snapshot.legalDocs,
      auditEntry,
      authSession.uid ?? undefined,
    ).catch((err) => {
      reportAsyncError(err, "Не вдалося оновити категорії");
      void refreshFromSupabase();
    });
  }
};

export const toggleRegion = (id: string) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let snapshot: AppState | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const r = s.regions.find((x) => x.id === id);
    if (!r) return s;
    const updatedRegion = { ...r, enabled: !r.enabled };
    const next = { ...s, regions: s.regions.map((x) => (x.id === id ? updatedRegion : x)) };
    snapshot = next;
    auditEntry = makeAuditEntry(next, r.enabled ? "Вимкнено область" : "Увімкнено область", r.name);
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && snapshot) {
    void persistPlatformSettings(
      snapshot.settings,
      snapshot.disabledCategories,
      snapshot.regions,
      snapshot.legalDocs,
      auditEntry,
      authSession.uid ?? undefined,
    ).catch((err) => {
      reportAsyncError(err, "Не вдалося оновити область");
      void refreshFromSupabase();
    });
  }
};

export const addRegion = (name: string) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let snapshot: AppState | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const newRegion = { id: uid("rg"), name, enabled: true, cities: [] };
    const next = { ...s, regions: [...s.regions, newRegion] };
    snapshot = next;
    auditEntry = makeAuditEntry(next, "Додано область", name);
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && snapshot) {
    void persistPlatformSettings(
      snapshot.settings,
      snapshot.disabledCategories,
      snapshot.regions,
      snapshot.legalDocs,
      auditEntry,
      authSession.uid ?? undefined,
    ).catch((err) => {
      reportAsyncError(err, "Не вдалося додати область");
      void refreshFromSupabase();
    });
  }
};

export const addCity = (regionId: string, city: string) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let snapshot: AppState | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const nextRegions = s.regions.map((r) => {
      if (r.id !== regionId || r.cities.includes(city)) return r;
      return { ...r, cities: [...r.cities, city] };
    });
    const next = { ...s, regions: nextRegions };
    snapshot = next;
    auditEntry = makeAuditEntry(next, "Додано населений пункт", city);
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && snapshot) {
    void persistPlatformSettings(
      snapshot.settings,
      snapshot.disabledCategories,
      snapshot.regions,
      snapshot.legalDocs,
      auditEntry,
      authSession.uid ?? undefined,
    ).catch((err) => {
      reportAsyncError(err, "Не вдалося додати місто");
      void refreshFromSupabase();
    });
  }
};

export const removeCity = (regionId: string, city: string) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let snapshot: AppState | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const nextRegions = s.regions.map((r) => {
      if (r.id !== regionId) return r;
      return { ...r, cities: r.cities.filter((c) => c !== city) };
    });
    const next = { ...s, regions: nextRegions };
    snapshot = next;
    auditEntry = makeAuditEntry(next, "Видалено населений пункт", city);
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && snapshot) {
    void persistPlatformSettings(
      snapshot.settings,
      snapshot.disabledCategories,
      snapshot.regions,
      snapshot.legalDocs,
      auditEntry,
      authSession.uid ?? undefined,
    ).catch((err) => {
      reportAsyncError(err, "Не вдалося видалити місто");
      void refreshFromSupabase();
    });
  }
};

export const updateSettings = (patch: Partial<Settings>) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  let snapshot: AppState | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const nextSettings = { ...s.settings, ...patch };
    const next = { ...s, settings: nextSettings };
    snapshot = next;
    auditEntry = makeAuditEntry(
      next,
      "Змінено налаштування платформи",
      Object.keys(patch).join(", "),
    );
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && snapshot) {
    void persistPlatformSettings(
      snapshot.settings,
      snapshot.disabledCategories,
      snapshot.regions,
      snapshot.legalDocs,
      auditEntry,
      authSession.uid ?? undefined,
    ).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти налаштування");
      void refreshFromSupabase();
    });
  }
};

export const updateListingCommissionOverride = (
  listingId: string,
  commissionOverridePct: number | null,
) => {
  assertCommercialWriteAllowed({ adminOnly: true });
  if (
    commissionOverridePct !== null &&
    (!Number.isFinite(commissionOverridePct) ||
      commissionOverridePct < 0 ||
      commissionOverridePct > 50)
  ) {
    throw new Error("Індивідуальна комісія об'єкта повинна бути від 0% до 50%");
  }
  const normalized =
    commissionOverridePct === null ? null : Math.round(commissionOverridePct * 100) / 100;
  let updated: Listing | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const l = s.listings.find((x) => x.id === listingId);
    if (!l) return s;
    const actor = currentUser(s)?.name ?? "Адміністратор";
    const next = patchListing(s, listingId, (x) => {
      updated = {
        ...x,
        commissionOverridePct: normalized,
        updatedAt: now(),
        history: [
          ...x.history,
          {
            at: now(),
            actor,
            action:
              normalized === null
                ? "Скинуто індивідуальну комісію об'єкта"
                : `Встановлено індивідуальну комісію ${normalized}%`,
            note: "",
          },
        ],
      };
      return updated;
    });
    auditEntry = makeAuditEntry(
      next,
      normalized === null
        ? "Скинуто індивідуальну комісію"
        : `Індивідуальна комісія ${normalized}%`,
      l.title,
    );
    return audit(next, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && updated) {
    void persistListing(updated, false, undefined, auditEntry, authSession.uid ?? undefined).catch(
      (err) => {
        reportAsyncError(err, "Не вдалося зберегти комісію об'єкта");
        void refreshFromSupabase();
      },
    );
  }
};

export const saveHostPayoutSettings = (settings: HostPayoutSettings) => {
  assertVerifiedSession();
  const validationError = validatePayoutRequisites({
    method: settings.method,
    destination: settings.destination,
    recipientName: settings.recipientName,
    ...(settings.okpo ? { okpo: settings.okpo } : {}),
  });
  if (validationError) {
    throw new Error(validationError);
  }
  const normalized: HostPayoutSettings = {
    method: settings.method,
    destination: settings.destination.replace(/\s+/g, "").toUpperCase(),
    ...(settings.okpo?.trim() ? { okpo: settings.okpo.trim() } : {}),
    recipientName: settings.recipientName.trim(),
    payoutSchedule: settings.payoutSchedule ?? "manual",
    updatedAt: now(),
  };

  let targetUid = "";
  setState((s) => {
    const me = currentUser(s);
    if (!me) throw new Error("Увійдіть у кабінет власника");
    targetUid = me.uid ?? me.id;
    return {
      ...s,
      users: s.users.map((u) =>
        u.id === me.id ? { ...u, payoutSettings: normalized, lastActive: now() } : u,
      ),
    };
  });

  if (targetUid && canWriteSupabase(false)) {
    void persistUserFields(targetUid, {
      payoutSettings: normalized,
      lastActive: now(),
    }).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти реквізити для виплат");
      void refreshFromSupabase();
    });
  }
};

// ---------- Stage 2.2: Server-Verified Online Payments & Policy Refunds ----------
export function attachBookingPaymentOrder(
  bookingId: string,
  orderId: string,
  provider: string,
  mode: "test" | "live",
  serverState?: {
    status: "pending" | "paid" | "failed" | "partial_refund" | "refunded" | "cancelled";
    webhookVerified: boolean;
    transactionRef?: string;
  },
) {
  setState((s) => ({
    ...s,
    bookings: s.bookings.map((b) => {
      if (b.id !== bookingId) return b;
      const nextPayStatus =
        b.paymentStatus === "refunded"
          ? "refunded"
          : b.paymentStatus === "partial_refund" || serverState?.status === "partial_refund"
            ? "partial_refund"
            : b.paymentStatus === "paid" || serverState?.status === "paid"
              ? "paid"
              : serverState?.status === "refunded"
                ? "refunded"
                : serverState?.status === "failed"
                  ? "failed"
                  : "pending";
      return {
        ...b,
        paymentStatus: nextPayStatus,
        paymentOrderId: orderId,
        paymentProvider: provider,
        paymentMode: mode,
      };
    }),
  }));
}

export function recordBookingPaymentConfirmed(
  bookingId: string,
  orderId: string,
  provider: string,
  mode: "test" | "live",
  transactionRef: string,
) {
  assertCommercialWriteAllowed();
  let targetBooking: Booking | undefined;
  let travelerName = "";
  let alreadyConfirmedPaid = false;

  setState((s) => {
    const b = s.bookings.find((x) => x.id === bookingId);
    if (!b) return s;

    // Idempotency: ignore duplicate webhook confirmations if already paid & confirmed.
    if (b.paymentStatus === "paid" && b.status === "confirmed") {
      alreadyConfirmedPaid = true;
      return s;
    }

    // Verify availability before auto-confirming so concurrent bookings cannot double-book.
    if (b.status !== "confirmed" && b.status !== "completed") {
      const listing = s.listings.find((l) => l.id === b.listingId);
      if (listing) {
        const merged = getLockedBookingsForAvailability(
          b.listingId,
          s.bookings.filter((x) => x.id !== bookingId),
        );
        const issue = bookingIssue(listing, merged, b.from, b.to, b.guests);
        if (issue) throw new Error(issue);
      }
    }

    const nextStatus: BookingStatus =
      b.status === "completed" ? "completed" : "confirmed";

    targetBooking = {
      ...b,
      status: nextStatus,
      paymentStatus: "paid",
      paymentOrderId: orderId,
      paymentProvider: provider,
      paymentMode: mode,
    };
    travelerName =
      s.users.find((u) => u.id === b.travelerId || (b.travelerUid && u.uid === b.travelerUid))
        ?.name ?? "Гість";
    const ts = now();
    const hasPay = s.payments.some((p) => p.bookingId === bookingId && p.type === "payment");
    const nextPayments = hasPay
      ? s.payments.map((p) =>
          p.bookingId === bookingId && p.type === "payment"
            ? { ...p, status: "success" as const, orderId, provider, mode, transferRef: transactionRef }
            : p,
        )
      : [
          {
            id: `P-${bookingId}`,
            bookingId,
            type: "payment" as const,
            amount: b.total,
            status: "success" as const,
            at: ts,
            party: travelerName,
            travelerUid: b.travelerUid ?? b.travelerId,
            hostUid: b.hostUid ?? b.hostId,
            orderId,
            provider,
            mode,
            transferRef: transactionRef,
            currency: b.currency ?? "UAH",
            ...(b.isTest ? { isTest: true } : {}),
          },
          {
            id: `C-${bookingId}`,
            bookingId,
            type: "commission" as const,
            amount: b.commission,
            status: "success" as const,
            at: ts,
            party: "ROVVELA",
            travelerUid: b.travelerUid ?? b.travelerId,
            hostUid: b.hostUid ?? b.hostId,
            orderId,
            provider,
            mode,
            currency: b.currency ?? "UAH",
            ...(b.isTest ? { isTest: true } : {}),
          },
          {
            id: `O-${bookingId}`,
            bookingId,
            type: "payout" as const,
            amount: Math.max(0, b.total - b.commission),
            status: "pending" as const,
            at: ts,
            party: b.hostId,
            travelerUid: b.travelerUid ?? b.travelerId,
            hostUid: b.hostUid ?? b.hostId,
            orderId,
            provider,
            mode,
            currency: b.currency ?? "UAH",
            ...(b.isTest ? { isTest: true } : {}),
          },
          ...s.payments,
        ];

    const notice = createNoticeRecord(
      b.hostId,
      b.hostUid ?? b.hostId,
      b.isTest
        ? `[TEST] Тестову оплату ${b.total} ${b.currency ?? "UAH"} за ${bookingId} підтверджено в Sandbox (без реального списання).`
        : `Оплату ${b.total} ${b.currency ?? "UAH"} за бронювання ${bookingId} підтверджено (${mode === "test" ? "Тестовий шлюз" : provider.toUpperCase()}). Бронювання автоматично підтверджено, дати заблоковано.`,
      bookingId,
    );

    return notify(
      {
        ...s,
        bookings: s.bookings.map((x) => (x.id === bookingId ? targetBooking! : x)),
        payments: nextPayments,
      },
      b.hostId,
      notice.text,
      notice,
    );
  });

  if (alreadyConfirmedPaid || !targetBooking) return;

  // Immediately sync in-memory bookingLocks ONLY for LIVE bookings (test bookings never block real dates).
  const bLocked = targetBooking;
  if (!bLocked.isTest) {
    const existingLockIds = new Set(bookingLocks.map((lk) => lk.id));
    const newLocks: BookingLock[] = [];
    for (let i = 0; i < bLocked.nights; i += 1) {
      const date = addDays(bLocked.from, i);
      const lockId = `${bLocked.listingId}_${date}`;
      if (!existingLockIds.has(lockId)) {
        newLocks.push({
          id: lockId,
          listingId: bLocked.listingId,
          bookingId: bLocked.id,
          date,
          hostUid: bLocked.hostUid ?? bLocked.hostId,
        });
      }
    }
    if (newLocks.length) {
      bookingLocks = [...bookingLocks, ...newLocks];
      emitLocks();
    }
  }

  if (canWriteSupabase()) {
    void persistBookingPaymentConfirmed(
      bLocked,
      orderId,
      provider,
      mode,
    ).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти підтвердження оплати у Supabase");
      void refreshFromSupabase();
    });
  }

  const sNow = getState();
  const traveler = sNow.users.find((u) => u.id === bLocked.travelerId || u.uid === bLocked.travelerUid);
  const host = sNow.users.find((u) => u.id === bLocked.hostId || u.uid === bLocked.hostUid);
  void emitCommercialNotification({
    userId: bLocked.travelerId,
    userUid: bLocked.travelerUid ?? bLocked.travelerId,
    role: "traveler",
    event: "payment_confirmed",
    title: `Оплату за бронювання ${bLocked.id} підтверджено`,
    body: `Оплату ${bLocked.total} ${bLocked.currency ?? "UAH"} перевірено сервером (${mode === "test" ? "Тестовий режим" : provider}). Бронювання автоматично підтверджено! Код: ${transactionRef}.`,
    emailTo: traveler?.email,
    link: "/trips",
  });
  void emitCommercialNotification({
    userId: bLocked.hostId,
    userUid: bLocked.hostUid ?? bLocked.hostId,
    role: "host",
    event: "payment_confirmed",
    title: `Отримано оплату та підтверджено ${bLocked.id}`,
    body: `Гість оплатив ${bLocked.total} ${bLocked.currency ?? "UAH"}. Бронювання підтверджено автоматично, дати заблоковано в календарі.`,
    emailTo: host?.email,
    link: "/host/bookings",
  });
}

export function recordBookingPaymentFailed(bookingId: string, orderId: string) {
  let failedBooking: Booking | undefined;
  setState((s) => ({
    ...s,
    bookings: s.bookings.map((b) => {
      if (b.id !== bookingId) return b;
      if (
        b.paymentStatus === "paid" ||
        b.paymentStatus === "refunded" ||
        b.paymentStatus === "partial_refund"
      ) {
        failedBooking = b;
        return b;
      }
      failedBooking = { ...b, paymentStatus: "failed", paymentOrderId: orderId };
      return failedBooking;
    }),
  }));
  if (canWriteSupabase() && failedBooking && failedBooking.paymentStatus === "failed") {
    void persistBookingPaymentFailed(failedBooking, orderId).catch(() => {});
  }
}

export async function cancelBookingWithPolicyRefund(
  bookingId: string,
  initiator: "traveler" | "host" | "admin",
  reason = "",
  opts?: { requestedRefundAmount?: number; refundIdempotencyKey?: string },
): Promise<{ refundAmount: number; refundPercent: number; reason: string; refundRef: string }> {
  assertCommercialWriteAllowed();
  const s = getState();
  const b = s.bookings.find((x) => x.id === bookingId);
  if (!b) throw new Error("Бронювання не знайдено");
  const listing = s.listings.find((l) => l.id === b.listingId);
  const cancellation = listing?.cancellation ?? "moderate";
  const wasPaid =
    b.paymentStatus === "paid" ||
    b.paymentStatus === "partial_refund" ||
    s.payments.some((p) => p.bookingId === bookingId && p.type === "payment" && p.status === "success");

  const alreadyRefunded = Math.max(0, b.refundAmount ?? 0);
  const remainingRefundable = Math.max(0, b.total - alreadyRefunded);

  const localQuote = calcRefundQuote(b.total, cancellation, b.from, undefined, initiator);
  let refundDelta = wasPaid
    ? opts?.requestedRefundAmount !== undefined
      ? Math.round(opts.requestedRefundAmount)
      : Math.min(remainingRefundable, localQuote.refundAmount)
    : 0;
  if (wasPaid && opts?.requestedRefundAmount !== undefined) {
    if (!Number.isFinite(refundDelta) || refundDelta <= 0 || refundDelta > remainingRefundable) {
      throw new Error(
        `Сума повернення повинна бути від 1 до ${remainingRefundable} ${b.currency ?? "UAH"}`,
      );
    }
  }
  let refundPercent =
    wasPaid && b.total > 0 ? Math.round((refundDelta / b.total) * 100) : 0;
  let refundReason = wasPaid
    ? reason.trim() || localQuote.reason
    : "Бронювання скасовано до оплати.";
  let refundRef = wasPaid && refundDelta > 0 ? `RF-${bookingId}-${Date.now().toString(36)}` : "";
  let refundLedgerStatus: "success" | "pending" = "success";

  if (wasPaid && refundDelta > 0 && !isTestEnvironment()) {
    // Throws on provider error — never records fake refund if WebFP/WayForPay declines.
    const serverRefund = await requestServerRefund({
      bookingId,
      ...(b.paymentOrderId ? { orderId: b.paymentOrderId } : {}),
      total: b.total,
      cancellation,
      checkInDate: b.from,
      initiator,
      reason,
      ...(opts?.requestedRefundAmount !== undefined
        ? { requestedRefundAmount: refundDelta }
        : {}),
      ...(opts?.refundIdempotencyKey
        ? { refundIdempotencyKey: opts.refundIdempotencyKey }
        : {}),
    });
    if (serverRefund) {
      refundDelta = serverRefund.refundAmount;
      refundPercent = serverRefund.refundPercent;
      refundReason = serverRefund.reason;
      refundRef = serverRefund.refundRef;
      refundLedgerStatus = serverRefund.refundStatus === "refunded" ? "success" : "pending";
    }
  }

  const nextRefundTotal = Math.min(b.total, alreadyRefunded + refundDelta);
  const isFullRefund = wasPaid && nextRefundTotal >= b.total;
  const isPartialRefund = wasPaid && nextRefundTotal > 0 && nextRefundTotal < b.total;

  // Release dates immediately
  bookingLocks = bookingLocks.filter((lk) => lk.bookingId !== bookingId);
  emitLocks();

  const travelerName =
    s.users.find((u) => u.id === b.travelerId || (b.travelerUid && u.uid === b.travelerUid))
      ?.name ?? "Гість";

  const refundPaymentId =
    alreadyRefunded === 0
      ? `R-${bookingId}`
      : `R-${bookingId}-${Date.now().toString(36)}`;

  let createdRefundPayment: Payment | undefined;
  let updatedBookingSnap: Booking | undefined;

  setState((prev) => {
    const current = prev.bookings.find((x) => x.id === bookingId);
    if (!current) return prev;

    const retainedGross = Math.max(0, current.total - nextRefundTotal);
    const commPct =
      typeof current.commissionPct === "number"
        ? current.commissionPct
        : current.total > 0
          ? Math.round((current.commission / current.total) * 100)
          : prev.settings.commissionPct;
    const retained = calcFinancialBreakdown(
      retainedGross,
      commPct,
      resolveProviderFeePct(prev.settings),
    );

    const nextPaymentStatus = isFullRefund
      ? ("refunded" as const)
      : isPartialRefund
        ? ("partial_refund" as const)
        : current.paymentStatus;

    updatedBookingSnap = {
      ...current,
      status: "cancelled",
      ...(nextPaymentStatus ? { paymentStatus: nextPaymentStatus } : {}),
      refundAmount: nextRefundTotal,
      ...(refundRef ? { refundRef } : {}),
      ...(refundReason ? { refundReason } : {}),
    };

    let nextPayments = prev.payments;
    if (wasPaid && refundDelta > 0) {
      createdRefundPayment = {
        id: refundPaymentId,
        bookingId,
        type: "refund",
        amount: refundDelta,
        status: refundLedgerStatus,
        at: now(),
        party: travelerName,
        travelerUid: current.travelerUid ?? current.travelerId,
        hostUid: current.hostUid ?? current.hostId,
        ...(current.paymentOrderId ? { orderId: current.paymentOrderId } : {}),
        ...(current.paymentProvider ? { provider: current.paymentProvider } : {}),
        ...(current.paymentMode ? { mode: current.paymentMode } : {}),
        ...(refundRef ? { transferRef: refundRef } : {}),
        currency: current.currency ?? "UAH",
      };

      if (isFullRefund) {
        nextPayments = [
          createdRefundPayment,
          ...prev.payments.filter(
            (p) =>
              !(p.bookingId === bookingId && (p.type === "payout" || p.type === "commission")),
          ),
        ];
      } else {
        // Partial refund: proportionally adjust retained commission and host payout
        nextPayments = [
          createdRefundPayment,
          ...prev.payments.map((p) => {
            if (p.bookingId !== bookingId) return p;
            if (p.type === "commission") return { ...p, amount: retained.commission };
            if (p.type === "payout") return { ...p, amount: retained.payout };
            return p;
          }),
        ];
      }
    }

    return {
      ...prev,
      bookings: prev.bookings.map((x) => (x.id === bookingId ? updatedBookingSnap! : x)),
      payments: nextPayments,
    };
  });

  if (canWriteSupabase()) {
    if (wasPaid && createdRefundPayment && updatedBookingSnap) {
      void persistBookingRefundUpdate({
        booking: updatedBookingSnap,
        nextBookingStatus: "cancelled",
        nextPaymentStatus: isFullRefund ? "refunded" : "partial_refund",
        cumulativeRefunded: nextRefundTotal,
        refundRef,
        refundReason,
      }).catch((err) => {
        reportAsyncError(err, "Не вдалося зберегти повернення у Supabase");
        void refreshFromSupabase();
      });
    } else {
      void persistBookingStatus(b, "cancelled", travelerName, undefined, authSession.uid ?? undefined)
        .catch((err) => {
          reportAsyncError(err, "Не вдалося скасувати бронювання");
          void refreshFromSupabase();
        });
    }
  }

  const traveler = s.users.find((u) => u.id === b.travelerId || u.uid === b.travelerUid);
  const host = s.users.find((u) => u.id === b.hostId || u.uid === b.hostUid);
  void emitCommercialNotification({
    userId: b.travelerId,
    userUid: b.travelerUid ?? b.travelerId,
    role: "traveler",
    event: "booking_cancelled",
    title: `Бронювання ${bookingId} скасовано`,
    body: wasPaid
      ? `${refundReason} Сума повернення: ${refundDelta} ${b.currency ?? "UAH"} (${refundPercent}%).`
      : "Бронювання скасовано.",
    emailTo: traveler?.email,
    link: "/trips",
  });
  void emitCommercialNotification({
    userId: b.hostId,
    userUid: b.hostUid ?? b.hostId,
    role: "host",
    event: "booking_cancelled",
    title: `Скасовано бронювання ${bookingId}`,
    body: reason ? `Причина: ${reason}` : refundReason,
    emailTo: host?.email,
    link: "/host/bookings",
  });

  return { refundAmount: refundDelta, refundPercent, reason: refundReason, refundRef };
}

export async function adminIssueRefund(
  bookingId: string,
  amount: number,
  reason: string,
  opts?: { cancelBooking?: boolean; refundIdempotencyKey?: string },
): Promise<{
  refundAmount: number;
  refundTotal: number;
  isFullRefund: boolean;
  refundRef: string;
}> {
  assertCommercialWriteAllowed({ adminOnly: true });
  const s = getState();
  const b = s.bookings.find((x) => x.id === bookingId);
  if (!b) throw new Error("Бронювання не знайдено");

  const wasPaid =
    b.paymentStatus === "paid" ||
    b.paymentStatus === "partial_refund" ||
    s.payments.some((p) => p.bookingId === bookingId && p.type === "payment" && p.status === "success");
  if (!wasPaid) {
    throw new Error("Неможливо оформити повернення для неоплаченого бронювання");
  }

  const alreadyRefunded = Math.max(0, b.refundAmount ?? 0);
  const remaining = Math.max(0, b.total - alreadyRefunded);
  if (remaining <= 0 || b.paymentStatus === "refunded") {
    throw new Error("Повне повернення за цим бронюванням вже виконано (захист від повторного повернення)");
  }

  const reqAmount = Math.round(Number(amount));
  if (!Number.isFinite(reqAmount) || reqAmount <= 0 || reqAmount > remaining) {
    throw new Error(
      `Сума повернення повинна бути від 1 до ${remaining} ${b.currency ?? "UAH"}`,
    );
  }

  const cleanReason = reason.trim() || "Повернення коштів адміністратором ROVVELA CONTROL";
  const listing = s.listings.find((l) => l.id === b.listingId);
  let confirmedAmount = reqAmount;
  let refundRef = `RF-ADM-${bookingId}-${Date.now().toString(36)}`;
  let refundLedgerStatus: "success" | "pending" = "success";

  if (!isTestEnvironment()) {
    const serverRefund = await requestServerRefund({
      bookingId,
      ...(b.paymentOrderId ? { orderId: b.paymentOrderId } : {}),
      total: b.total,
      cancellation: listing?.cancellation ?? "moderate",
      checkInDate: b.from,
      initiator: "admin",
      reason: cleanReason,
      requestedRefundAmount: reqAmount,
      ...(opts?.refundIdempotencyKey
        ? { refundIdempotencyKey: opts.refundIdempotencyKey }
        : {}),
    });
    if (serverRefund) {
      confirmedAmount = serverRefund.refundAmount;
      refundRef = serverRefund.refundRef;
      refundLedgerStatus = serverRefund.refundStatus === "refunded" ? "success" : "pending";
    }
  }

  const nextRefundTotal = Math.min(b.total, alreadyRefunded + confirmedAmount);
  const isFullRefund = nextRefundTotal >= b.total;
  const shouldCancel = isFullRefund || Boolean(opts?.cancelBooking);
  const nextStatus: BookingStatus = shouldCancel ? "cancelled" : b.status;

  if (shouldCancel) {
    bookingLocks = bookingLocks.filter((lk) => lk.bookingId !== bookingId);
    emitLocks();
  }

  const travelerName =
    s.users.find((u) => u.id === b.travelerId || (b.travelerUid && u.uid === b.travelerUid))
      ?.name ?? "Гість";
  const refundPaymentId =
    alreadyRefunded === 0
      ? `R-${bookingId}`
      : `R-${bookingId}-${Date.now().toString(36)}`;

  let refundPayment: Payment | undefined;
  let updatedBookingSnap: Booking | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((prev) => {
    const current = prev.bookings.find((x) => x.id === bookingId);
    if (!current) return prev;

    const retainedGross = Math.max(0, current.total - nextRefundTotal);
    const commPct =
      typeof current.commissionPct === "number"
        ? current.commissionPct
        : current.total > 0
          ? Math.round((current.commission / current.total) * 100)
          : prev.settings.commissionPct;
    const retained = calcFinancialBreakdown(
      retainedGross,
      commPct,
      resolveProviderFeePct(prev.settings),
    );

    updatedBookingSnap = {
      ...current,
      status: nextStatus,
      paymentStatus: isFullRefund ? "refunded" : "partial_refund",
      refundAmount: nextRefundTotal,
      refundRef,
      refundReason: cleanReason,
    };

    refundPayment = {
      id: refundPaymentId,
      bookingId,
      type: "refund",
      amount: confirmedAmount,
      status: refundLedgerStatus,
      at: now(),
      party: travelerName,
      travelerUid: current.travelerUid ?? current.travelerId,
      hostUid: current.hostUid ?? current.hostId,
      ...(current.paymentOrderId ? { orderId: current.paymentOrderId } : {}),
      ...(current.paymentProvider ? { provider: current.paymentProvider } : {}),
      ...(current.paymentMode ? { mode: current.paymentMode } : {}),
      transferRef: refundRef,
      currency: current.currency ?? "UAH",
    };

    const nextPayments = isFullRefund
      ? [
          refundPayment,
          ...prev.payments.filter(
            (p) =>
              !(p.bookingId === bookingId && (p.type === "payout" || p.type === "commission")),
          ),
        ]
      : [
          refundPayment,
          ...prev.payments.map((p) => {
            if (p.bookingId !== bookingId) return p;
            if (p.type === "commission") return { ...p, amount: retained.commission };
            if (p.type === "payout") return { ...p, amount: retained.payout };
            return p;
          }),
        ];

    const label = isFullRefund
      ? `Повне повернення ${confirmedAmount} ${current.currency ?? "UAH"}`
      : `Часткове повернення ${confirmedAmount} ${current.currency ?? "UAH"}`;
    auditEntry = makeAuditEntry(prev, label, `${bookingId} — ${cleanReason}`);

    return audit(
      {
        ...prev,
        bookings: prev.bookings.map((x) => (x.id === bookingId ? updatedBookingSnap! : x)),
        payments: nextPayments,
      },
      auditEntry.action,
      auditEntry.target,
      "success",
      auditEntry,
    );
  });

  if (canWriteSupabase() && updatedBookingSnap && refundPayment) {
    void persistBookingRefundUpdate({
      booking: updatedBookingSnap,
      nextBookingStatus: nextStatus,
      nextPaymentStatus: isFullRefund ? "refunded" : "partial_refund",
      cumulativeRefunded: nextRefundTotal,
      refundRef,
      refundReason: cleanReason,
      ...(auditEntry ? { auditEntry } : {}),
      ...(authSession.uid ? { actorUid: authSession.uid } : {}),
    }).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти повернення у Supabase");
      void refreshFromSupabase();
    });
  }

  const traveler = s.users.find((u) => u.id === b.travelerId || u.uid === b.travelerUid);
  const host = s.users.find((u) => u.id === b.hostId || u.uid === b.hostUid);
  void emitCommercialNotification({
    userId: b.travelerId,
    userUid: b.travelerUid ?? b.travelerId,
    role: "traveler",
    event: isFullRefund ? "payment_refunded" : "payment_partial_refund",
    title: isFullRefund
      ? `Повне повернення за ${bookingId}`
      : `Часткове повернення за ${bookingId}`,
    body: `Повернено ${confirmedAmount} ${b.currency ?? "UAH"}. Код: ${refundRef}. Причина: ${cleanReason}`,
    emailTo: traveler?.email,
    link: "/trips",
  });
  void emitCommercialNotification({
    userId: b.hostId,
    userUid: b.hostUid ?? b.hostId,
    role: "host",
    event: isFullRefund ? "payment_refunded" : "payment_partial_refund",
    title: `Оформлено повернення за ${bookingId}`,
    body: `Повернено гостю ${confirmedAmount} ${b.currency ?? "UAH"} (${isFullRefund ? "повне" : "часткове"}). Баланс виплати перераховано.`,
    emailTo: host?.email,
    link: "/host/income",
  });

  return {
    refundAmount: confirmedAmount,
    refundTotal: nextRefundTotal,
    isFullRefund,
    refundRef,
  };
}

// ---------- Stage 2.3: Host Payout Requests & Admin Verification ----------
export function requestHostPayout(input: {
  amount: number;
  method: "iban" | "card";
  destination: string;
  okpo?: string;
  recipientName: string;
  note?: string;
}): string {
  assertCommercialWriteAllowed();
  const cleanDest = input.destination.replace(/\s+/g, "").toUpperCase();
  const cleanRecipient = input.recipientName.trim();
  const cleanOkpo = (input.okpo ?? "").trim();
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Вкажіть коректну суму виплати більше 0");
  }
  const reqValidation = validatePayoutRequisites({
    method: input.method,
    destination: cleanDest,
    recipientName: cleanRecipient,
    ...(cleanOkpo ? { okpo: cleanOkpo } : {}),
  });
  if (reqValidation) {
    throw new Error(reqValidation);
  }

  let created: PayoutRequest | null = null;
  setState((s) => {
    const me = currentUser(s);
    if (!me) throw new Error("Увійдіть у кабінет власника");
    const myBookings = s.bookings.filter((b) => isHostOfRecord(b, me));
    const myBookingIds = new Set(myBookings.map((b) => b.id));
    const myPayments = s.payments.filter((p) => myBookingIds.has(p.bookingId));
    const myRequests = (s.payoutRequests ?? []).filter((r) => isHostOfRecord(r, me));
    const balances = calcHostBalances(myBookings, myPayments, myRequests);
    if (amount > balances.availableBalance) {
      throw new Error(
        `Доступно до виплати лише ${balances.availableBalance} ${s.settings.defaultCurrency}. Сума запиту перевищує доступний баланс.`,
      );
    }

    created = {
      id: `PO-${Date.now().toString(36).toUpperCase()}${Math.floor(10 + Math.random() * 89)}`,
      hostId: me.id,
      hostUid: me.uid ?? me.id,
      hostName: me.name,
      amount,
      currency: s.settings.defaultCurrency,
      method: input.method,
      destination: cleanDest,
      ...(cleanOkpo ? { okpo: cleanOkpo } : {}),
      recipientName: cleanRecipient,
      status: "requested",
      transferRef: "",
      note: (input.note ?? "").trim(),
      requestedAt: now(),
      processedAt: "",
      processedBy: "",
      mode: "manual_bank",
    };

    return {
      ...s,
      payoutRequests: [created, ...(s.payoutRequests ?? [])],
    };
  });

  if (canWriteSupabase() && created) {
    void persistCreatePayoutRequest(created).catch((err) => {
      reportAsyncError(err, "Не вдалося створити запит на виплату");
      void refreshFromSupabase();
    });
  }

  if (created) {
    const req = created as PayoutRequest;
    const me = currentUser(getState());
    void emitCommercialNotification({
      userId: req.hostId,
      userUid: req.hostUid,
      role: "host",
      event: "payout_requested",
      title: `Запит на виплату ${req.id} створено`,
      body: `Сума ${req.amount} ${req.currency} на ${req.destination} передана на перевірку в ROVVELA CONTROL.`,
      emailTo: me?.email,
      link: "/host/income",
    });
  }

  return (created as PayoutRequest | null)?.id ?? "";
}

export function processPayoutRequest(
  reqId: string,
  nextStatus: PayoutRequestStatus,
  opts: { transferRef?: string; note?: string; mode?: "manual_bank" | "provider_api" } = {},
) {
  assertCommercialWriteAllowed({ adminOnly: true });
  const cleanRef = (opts.transferRef ?? "").trim();
  const cleanNote = (opts.note ?? "").trim();
  if (nextStatus === "paid" && cleanRef.length < 4) {
    throw new Error(
      "Для позначення виплати виконаною обов'язково вкажіть реальний номер банківського переказу або ID транзакції провайдера.",
    );
  }
  if (nextStatus === "rejected" && cleanNote.length < 4) {
    throw new Error("Вкажіть причину відхилення запиту на виплату.");
  }

  let updatedReq: PayoutRequest | undefined;
  let auditEntry: AuditEntry | undefined;

  setState((s) => {
    const actor = currentUser(s)?.name ?? "Адміністратор";
    const ts = now();
    const nextList = (s.payoutRequests ?? []).map((r) => {
      if (r.id !== reqId) return r;
      updatedReq = {
        ...r,
        status: nextStatus,
        transferRef: cleanRef || r.transferRef,
        note: cleanNote || r.note,
        processedAt: ts,
        processedBy: actor,
        mode: opts.mode ?? r.mode,
      };
      return updatedReq;
    });
    if (!updatedReq) return s;

    const statusLabel: Record<PayoutRequestStatus, string> = {
      requested: "Запит створено",
      approved: "Схвалено запит на виплату",
      processing: "Виплата в обробці",
      paid: `Підтверджено виплату (${cleanRef})`,
      rejected: "Відхилено запит на виплату",
    };

    const notice = createNoticeRecord(
      updatedReq.hostId,
      updatedReq.hostUid,
      `${statusLabel[nextStatus]}: ${updatedReq.amount} ${updatedReq.currency} (${updatedReq.id})`,
    );
    auditEntry = makeAuditEntry(s, statusLabel[nextStatus], `${updatedReq.id} — ${updatedReq.hostName}`);
    const withNotice = notify({ ...s, payoutRequests: nextList }, updatedReq.hostId, notice.text, notice);
    return audit(withNotice, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && updatedReq) {
    void persistPayoutRequestDecision(
      updatedReq,
      auditEntry,
      authSession.uid ?? undefined,
    ).catch((err) => {
      reportAsyncError(err, "Не вдалося оновити статус виплати");
      void refreshFromSupabase();
    });
  }

  if (updatedReq) {
    const req = updatedReq;
    const host = getState().users.find((u) => u.id === req.hostId || u.uid === req.hostUid);
    void emitCommercialNotification({
      userId: req.hostId,
      userUid: req.hostUid,
      role: "host",
      event: `payout_${req.status}`,
      title: `Оновлення виплати ${req.id}: ${req.status}`,
      body:
        req.status === "paid"
          ? `Виплату ${req.amount} ${req.currency} підтверджено. Номер переказу: ${req.transferRef}.`
          : req.note || `Статус запиту на виплату змінено на ${req.status}.`,
      emailTo: host?.email,
      link: "/host/income",
    });
  }
}

// ---------- Stage 2.4: Unified In-App + Honest Email Notifications ----------
export async function emitCommercialNotification(input: {
  userId: string;
  userUid: string;
  role: Role;
  event: string;
  title: string;
  body: string;
  emailTo?: string | undefined;
  link?: string | undefined;
  bookingId?: string | undefined;
}): Promise<AppNotification> {
  let emailStatus: AppNotification["emailStatus"] = "not_applicable";
  if (input.emailTo && input.emailTo.includes("@") && !isTestEnvironment()) {
    const res = await dispatchEmailNotification({
      to: input.emailTo,
      subject: `[ROVVELA] ${input.title}`,
      text: input.body,
      event: input.event,
    });
    emailStatus = res.emailStatus;
  } else if (input.emailTo && input.emailTo.includes("@")) {
    emailStatus = "queued_unconfigured";
  }

  const notif: AppNotification = {
    id: uid("ntf"),
    userId: input.userId,
    userUid: input.userUid,
    role: input.role,
    event: input.event,
    title: input.title,
    body: input.body,
    channel: emailStatus === "sent" ? "email" : "in_app",
    emailStatus,
    ...(input.emailTo ? { emailTo: input.emailTo } : {}),
    read: false,
    createdAt: now(),
    ...(input.link ? { link: input.link } : {}),
    ...(input.bookingId ? { bookingId: input.bookingId } : {}),
  };

  setState((s) => ({
    ...s,
    notifications: [notif, ...(s.notifications ?? [])].slice(0, 200),
  }));

  if (canWriteSupabase()) {
    void persistAppNotification(notif);
  }
  return notif;
}

export function markSingleNotificationRead(notificationId: string) {
  let changed = false;
  setState((s) => {
    const next = (s.notifications ?? []).map((n) => {
      if (n.id === notificationId && !n.read) {
        changed = true;
        return { ...n, read: true };
      }
      return n;
    });
    return changed ? { ...s, notifications: next } : s;
  });
  if (canWriteSupabase() && changed) {
    void persistNotificationsRead([notificationId]).catch(() => {});
  }
}

export function markAppNotificationsRead(userId: string) {
  const ids: string[] = [];
  setState((s) => {
    const me = currentUser(s);
    const next = (s.notifications ?? []).map((n) => {
      const match =
        n.userId === userId ||
        n.userUid === userId ||
        (me && (n.userUid === me.uid || n.userUid === me.id || n.userId === me.id));
      if (match && !n.read) ids.push(n.id);
      return match ? { ...n, read: true } : n;
    });
    return { ...s, notifications: next };
  });
  if (canWriteSupabase() && ids.length) {
    void persistNotificationsRead(ids).catch(() => {});
  }
}

// ---------- Stage 2.5: Legal Documents & User Consent ----------
export function acceptLegalDocuments(
  version = CURRENT_LEGAL_VERSION,
  options?: { marketingConsent?: boolean; consentType?: "mandatory_registration" | "mandatory_update" },
) {
  assertVerifiedSession();
  const ts = now();
  let targetId = "";
  const createdConsents: UserLegalConsent[] = [];
  const consentType = options?.consentType ?? "mandatory_registration";

  setState((s) => {
    const me = currentUser(s);
    if (!me) return s;
    targetId = me.uid ?? me.id;
    const docs = getLegalDocList(s.legalDocs);
    for (const slug of MANDATORY_REGISTRATION_SLUGS) {
      const doc = docs.find((d) => d.slug === slug);
      createdConsents.push({
        id: uid("cns"),
        userId: me.id,
        userUid: targetId,
        userEmail: me.email,
        userName: me.name,
        documentSlug: slug,
        documentTitle: doc?.title ?? slug,
        documentVersion: doc?.version ?? version,
        consentType,
        accepted: true,
        ...(doc?.effectiveDate ? { effectiveDate: doc.effectiveDate } : {}),
        acceptedAt: ts,
      });
    }
    if (typeof options?.marketingConsent === "boolean") {
      createdConsents.push({
        id: uid("cns"),
        userId: me.id,
        userUid: targetId,
        userEmail: me.email,
        userName: me.name,
        documentSlug: "marketing",
        documentTitle: "Опціональна згода на маркетингові та сервісні новини",
        documentVersion: version,
        consentType: "optional_marketing",
        accepted: options.marketingConsent,
        acceptedAt: ts,
      });
    }
    return {
      ...s,
      users: s.users.map((u) =>
        u.id === me.id
          ? {
              ...u,
              legalAcceptedAt: ts,
              legalVersion: version,
              ...(typeof options?.marketingConsent === "boolean"
                ? {
                    marketingConsent: options.marketingConsent,
                    marketingConsentUpdatedAt: ts,
                  }
                : {}),
            }
          : u,
      ),
      legalConsents: [...createdConsents, ...(s.legalConsents ?? [])],
    };
  });
  if (targetId && canWriteSupabase(false)) {
    void persistUserFields(targetId, {
      legalAcceptedAt: ts,
      legalVersion: version,
      ...(typeof options?.marketingConsent === "boolean"
        ? {
            marketingConsent: options.marketingConsent,
            marketingConsentUpdatedAt: ts,
          }
        : {}),
    }).catch(() => {});
    if (createdConsents.length) {
      void persistUserLegalConsents(createdConsents).catch(() => {});
    }
  }
}

export function acceptHostLegalAgreement(version = CURRENT_HOST_LEGAL_VERSION) {
  assertVerifiedSession();
  const ts = now();
  let targetId = "";
  let shouldUpgradeRoleToHost = false;
  const createdConsents: UserLegalConsent[] = [];

  setState((s) => {
    const me = currentUser(s);
    if (!me) return s;
    targetId = me.id;
    const isAdminAccount = authSession.isAdmin || me.role === "admin";
    shouldUpgradeRoleToHost = !isAdminAccount && me.role === "traveler";
    const docs = getLegalDocList(s.legalDocs);
    for (const slug of MANDATORY_HOST_SLUGS) {
      const doc = docs.find((d) => d.slug === slug);
      createdConsents.push({
        id: uid("cns"),
        userId: me.id,
        userUid: me.uid ?? me.id,
        userEmail: me.email,
        userName: me.name,
        documentSlug: slug,
        documentTitle: doc?.title ?? slug,
        documentVersion: doc?.version ?? version,
        consentType: "mandatory_host",
        accepted: true,
        ...(doc?.effectiveDate ? { effectiveDate: doc.effectiveDate } : {}),
        acceptedAt: ts,
      });
    }
    return {
      ...s,
      users: s.users.map((u) =>
        u.id === me.id
          ? {
              ...u,
              role: isAdminAccount ? "admin" : "host",
              canHost: true,
              hostTermsAcceptedAt: ts,
              hostTermsVersion: version,
            }
          : u,
      ),
      legalConsents: [...createdConsents, ...(s.legalConsents ?? [])],
    };
  });

  if (targetId) {
    authSession = {
      ...authSession,
      canHost: true,
      accountRole: authSession.isAdmin ? "admin" : "host",
    };
    emitAuth();
  }

  if (targetId && canWriteSupabase(false)) {
    void persistUserFields(targetId, {
      ...(shouldUpgradeRoleToHost ? { role: "host" } : {}),
      canHost: true,
      hostTermsAcceptedAt: ts,
      hostTermsVersion: version,
    }).catch(() => {});
    if (createdConsents.length) {
      void persistUserLegalConsents(createdConsents).catch(() => {});
    }
  }
}

export function updateMarketingConsent(accepted: boolean) {
  assertVerifiedSession();
  const ts = now();
  let targetId = "";
  let consentRecord: UserLegalConsent | undefined;

  setState((s) => {
    const me = currentUser(s);
    if (!me) return s;
    targetId = me.uid ?? me.id;
    consentRecord = {
      id: uid("cns"),
      userId: me.id,
      userUid: targetId,
      userEmail: me.email,
      userName: me.name,
      documentSlug: "marketing",
      documentTitle: "Опціональна згода на маркетингові та сервісні новини",
      documentVersion: CURRENT_LEGAL_VERSION,
      consentType: "optional_marketing",
      accepted,
      acceptedAt: ts,
    };
    return {
      ...s,
      users: s.users.map((u) =>
        u.id === me.id
          ? { ...u, marketingConsent: accepted, marketingConsentUpdatedAt: ts }
          : u,
      ),
      legalConsents: [consentRecord, ...(s.legalConsents ?? [])],
    };
  });

  if (targetId && canWriteSupabase(false)) {
    void persistUserFields(targetId, {
      marketingConsent: accepted,
      marketingConsentUpdatedAt: ts,
    }).catch(() => {});
    if (consentRecord) {
      void persistUserLegalConsents([consentRecord]).catch(() => {});
    }
  }
}

export function updateLegalDocument(
  slug: LegalDocSlug,
  patch: Pick<LegalDocument, "title" | "summary" | "content" | "version"> & {
    requiresLawyerReview?: boolean;
    effectiveDate?: string;
    isMandatory?: boolean;
    notifyUsersOnUpdate?: boolean;
  },
) {
  assertCommercialWriteAllowed({ adminOnly: true });
  let savedDoc: LegalDocument | undefined;
  let versionEntry: LegalDocumentVersion | undefined;
  let snapshot: AppState | undefined;
  let auditEntry: AuditEntry | undefined;
  let notifyTargets: User[] = [];

  setState((s) => {
    const actor = currentUser(s)?.name ?? "Адміністратор";
    const baseDocs = getLegalDocList(s.legalDocs);
    const ts = now();
    const nextDocs = baseDocs.map((d) => {
      if (d.slug !== slug) return d;
      savedDoc = {
        ...d,
        title: patch.title.trim() || d.title,
        summary: patch.summary.trim(),
        content: patch.content.trim(),
        version: patch.version.trim() || d.version,
        effectiveDate: (patch.effectiveDate ?? d.effectiveDate ?? ts.slice(0, 10)).trim(),
        isMandatory: patch.isMandatory ?? d.isMandatory ?? true,
        requiresLawyerReview: false,
        updatedAt: ts,
        updatedBy: actor,
      };
      return savedDoc;
    });
    if (!savedDoc) return s;

    versionEntry = {
      id: uid("ldv"),
      slug: savedDoc.slug,
      title: savedDoc.title,
      version: savedDoc.version,
      effectiveDate: savedDoc.effectiveDate ?? ts.slice(0, 10),
      summary: savedDoc.summary,
      content: savedDoc.content,
      isMandatory: savedDoc.isMandatory !== false,
      requiresLawyerReview: false,
      audience: savedDoc.audience ?? "all",
      publishedAt: ts,
      publishedBy: actor,
    };

    if (patch.notifyUsersOnUpdate && savedDoc.isMandatory !== false) {
      notifyTargets = s.users.filter((u) => u.status === "active" && !u.email.endsWith(".example"));
    }

    const nextState: AppState = {
      ...s,
      legalDocs: nextDocs,
      legalDocVersions: [versionEntry, ...(s.legalDocVersions ?? [])],
    };
    snapshot = nextState;
    auditEntry = makeAuditEntry(
      s,
      `Оновлено юридичний документ (${savedDoc.version})`,
      savedDoc.title,
    );
    return audit(nextState, auditEntry.action, auditEntry.target, "success", auditEntry);
  });

  if (canWriteSupabase() && savedDoc && snapshot) {
    void persistPlatformSettings(
      snapshot.settings,
      snapshot.disabledCategories,
      snapshot.regions,
      snapshot.legalDocs,
      auditEntry,
      authSession.uid ?? undefined,
    ).catch((err) => {
      reportAsyncError(err, "Не вдалося зберегти юридичний документ");
      void refreshFromSupabase();
    });
    if (versionEntry) {
      void persistLegalDocumentVersion(versionEntry).catch(() => {});
    }
  }

  if (savedDoc && notifyTargets.length > 0) {
    const docForNotice = savedDoc;
    for (const user of notifyTargets.slice(0, 50)) {
      void emitCommercialNotification({
        userId: user.id,
        userUid: user.uid ?? user.id,
        role: user.role,
        event: "legal_document_updated",
        title: `Оновлено документ: ${docForNotice.title}`,
        body: `Опубліковано нову редакцію v${docForNotice.version} (чинна з ${docForNotice.effectiveDate ?? docForNotice.updatedAt.slice(0, 10)}). Ознайомтеся з оновленими умовами ROVVELA.`,
        emailTo: user.email,
        link: `/legal/${docForNotice.slug}`,
      }).catch(() => {});
    }
  }
}
