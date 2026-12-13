import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  getAuthRedirectUrl,
  resolveAuthOrigin,
  SITE_PRODUCTION_AUTH_ORIGIN,
} from "@/lib/site-config";
import {
  clearAuthProviderAvailabilityCache,
  consumePendingOAuthRole,
  consumeUrlAuthFeedback,
  fetchAuthProviderAvailability,
  formatAuthError,
  sanitizeRegistrableRole,
  savePendingOAuthRole,
  toAuthUser,
} from "@/lib/supabase";
import {
  CURRENT_HOST_LEGAL_VERSION,
  CURRENT_LEGAL_VERSION,
  DEFAULT_LEGAL_DOCS,
  getLegalDocList,
  MANDATORY_HOST_SLUGS,
  MANDATORY_REGISTRATION_SLUGS,
} from "@/modules/shared/legal-defaults";
import {
  acceptHostLegalAgreement,
  acceptLegalDocuments,
  activateHostCapability,
  currentUser,
  emptyForm,
  getAuthSession,
  getState,
  isOwnerOfListing,
  resetDemo,
  saveDraft,
  setAuthSessionForTests,
  setRole,
  setState,
  submitDraft,
  updateLegalDocument,
} from "@/modules/shared/store";
import type { User } from "@/modules/shared/types";

const ROOT = process.cwd();

describe("ROVVELA — Legal Documents, Google Auth, Redirects & Three Roles", () => {
  beforeEach(() => {
    resetDemo();
    setAuthSessionForTests({
      authReady: true,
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
      dbSeeded: true,
      syncing: false,
    });
  });

  it("1. Removes lawyer review warning & AlertTriangle from all legal pages while preserving all 15 legal docs & consents", () => {
    const legalPagesSrc = readFileSync(
      path.join(ROOT, "src/modules/shared/pages/LegalPages.tsx"),
      "utf8",
    );
    const legalDefaultsSrc = readFileSync(
      path.join(ROOT, "src/modules/shared/legal-defaults.ts"),
      "utf8",
    );

    // No AlertTriangle, no lawyer disclaimer, no template/draft warning labels in legal UI
    expect(legalPagesSrc).not.toContain("AlertTriangle");
    expect(legalPagesSrc).not.toContain("LEGAL_REVIEW_DISCLAIMER");
    expect(legalPagesSrc).not.toMatch(/кваліфікованим юристом|перевірки юристом|Базовий шаблон/i);
    expect(legalDefaultsSrc).not.toContain("LEGAL_REVIEW_DISCLAIMER");
    expect(legalDefaultsSrc).not.toMatch(/кваліфікованим юристом/i);

    // All 15 legal documents remain intact with requiresLawyerReview = false
    expect(DEFAULT_LEGAL_DOCS).toHaveLength(15);
    expect(DEFAULT_LEGAL_DOCS.every((d) => d.requiresLawyerReview === false)).toBe(true);
    expect(MANDATORY_REGISTRATION_SLUGS).toEqual([
      "terms",
      "public-offer",
      "privacy",
      "personal-data",
    ]);
    expect(MANDATORY_HOST_SLUGS).toEqual(["host-terms", "listing-rules"]);

    // Even if legacy stored legalDocs had requiresLawyerReview: true, getLegalDocList normalizes it to false
    const legacySaved = DEFAULT_LEGAL_DOCS.map((d) => ({ ...d, requiresLawyerReview: true }));
    expect(getLegalDocList(legacySaved).every((d) => d.requiresLawyerReview === false)).toBe(true);

    // Consent logging & admin document editing continue working cleanly
    setRole("traveler");
    acceptLegalDocuments(CURRENT_LEGAL_VERSION, { marketingConsent: true });
    expect((getState().legalConsents ?? []).length).toBeGreaterThanOrEqual(5);

    setRole("admin");
    updateLegalDocument("terms", {
      title: "Угода користувача",
      summary: "Оновлена версія",
      content: "Актуальний текст угоди користувача ROVVELA.",
      version: "2.1",
      effectiveDate: "2026-12-13",
      isMandatory: true,
    });
    const updatedDoc = getState().legalDocs.find((d) => d.slug === "terms");
    expect(updatedDoc?.version).toBe("2.1");
    expect(updatedDoc?.requiresLawyerReview).toBe(false);
  });

  it("2. Enforces three separate roles (traveler, host, admin) and strictly blocks self-registration as admin", () => {
    expect(sanitizeRegistrableRole("traveler")).toBe("traveler");
    expect(sanitizeRegistrableRole("host")).toBe("host");
    // Attempting to inject 'admin' via registration metadata or OAuth intent is strictly downgraded to 'traveler'
    expect(sanitizeRegistrableRole("admin")).toBe("traveler");
    expect(sanitizeRegistrableRole("ADMIN")).toBe("traveler");
    expect(sanitizeRegistrableRole("")).toBe("traveler");

    // toAuthUser also never promotes requested_role = 'admin'
    const spoofed = toAuthUser({
      id: "u-spoof",
      email: "spoof@example.com",
      email_confirmed_at: "2026-12-13T10:00:00Z",
      user_metadata: { full_name: "Spoof", requested_role: "admin" },
    } as never);
    expect(spoofed?.requestedRole).toBe("traveler");

    const hostSignup = toAuthUser({
      id: "u-host-new",
      email: "newhost@example.com",
      email_confirmed_at: "2026-12-13T10:00:00Z",
      user_metadata: { full_name: "New Host", requested_role: "host" },
    } as never);
    expect(hostSignup?.requestedRole).toBe("host");

    // LoginPage registration form exposes Traveler & Host options only (never Admin)
    const accountPagesSrc = readFileSync(
      path.join(ROOT, "src/modules/travel/pages/AccountPages.tsx"),
      "utf8",
    );
    expect(accountPagesSrc).toContain('setRegisterRole("traveler")');
    expect(accountPagesSrc).toContain('setRegisterRole("host")');
    expect(accountPagesSrc).not.toContain('setRegisterRole("admin")');
  });

  it("3. Allows an existing traveler to become a host on the SAME account without duplicating profiles", () => {
    const existingTraveler: User = {
      id: "u-trav-upgrade",
      uid: "u-trav-upgrade",
      name: "Ірина Мандрівник",
      email: "iryna@example.com",
      phone: "+380671234567",
      role: "traveler",
      canHost: false,
      status: "active",
      city: "Львів",
      joinedAt: "2026-12-01",
      lastActive: "2026-12-13T10:00:00",
      about: "",
      activity: [],
    };
    setState((s) => ({ ...s, role: "traveler", users: [...s.users, existingTraveler] }));
    setAuthSessionForTests({
      authReady: true,
      uid: existingTraveler.uid!,
      email: existingTraveler.email,
      emailVerified: true,
      isAdmin: false,
      accountRole: "traveler",
      canHost: false,
    });

    const userCountBefore = getState().users.length;
    acceptHostLegalAgreement(CURRENT_HOST_LEGAL_VERSION);

    const afterUsers = getState().users;
    expect(afterUsers).toHaveLength(userCountBefore); // NO duplicate profile created
    const upgraded = afterUsers.find((u) => u.id === existingTraveler.id)!;
    expect(upgraded.role).toBe("host");
    expect(upgraded.canHost).toBe(true);
    expect(upgraded.hostTermsVersion).toBe(CURRENT_HOST_LEGAL_VERSION);
    expect(getAuthSession().accountRole).toBe("host");
    expect(getAuthSession().canHost).toBe(true);
    expect(getAuthSession().isAdmin).toBe(false);

    // Switching workspace to traveler view to browse/book NEVER downgrades persistent host role
    setRole("traveler");
    expect(getState().role).toBe("traveler");
    expect(getState().users.find((u) => u.id === existingTraveler.id)?.role).toBe("host");
  });

  it("4. Preserves klapchyk@gmail.com admin role AND existing owner listings/history across workspace switches", () => {
    const adminOwnerId = "11111111-2222-3333-4444-555555555555";
    const klapchykProfile: User = {
      id: adminOwnerId,
      uid: adminOwnerId,
      name: "Klapchyk Admin",
      email: "klapchyk@gmail.com",
      phone: "+380671110000",
      role: "admin",
      canHost: true,
      status: "active",
      city: "Київ",
      joinedAt: "2025-10-01",
      lastActive: "2026-12-13T10:00:00",
      about: "Primary platform admin and property owner",
      activity: [{ at: "2026-12-10T10:00:00", text: "Раніше опублікований об'єкт" }],
      hostTermsAcceptedAt: "2025-10-02T10:00:00",
      hostTermsVersion: CURRENT_HOST_LEGAL_VERSION,
    };

    const existingListing = {
      ...getState().listings[0]!,
      id: "lst-klapchyk-legacy",
      hostId: adminOwnerId,
      hostUid: adminOwnerId,
      title: "Власний котедж адміністратора у Карпатах",
      status: "published" as const,
      isDemo: false,
    };

    setState((s) => ({
      ...s,
      role: "admin",
      users: [...s.users.filter((u) => u.id !== adminOwnerId), klapchykProfile],
      listings: [existingListing, ...s.listings],
    }));
    setAuthSessionForTests({
      authReady: true,
      uid: adminOwnerId,
      email: "klapchyk@gmail.com",
      emailVerified: true,
      isAdmin: true,
      accountRole: "admin",
      canHost: true,
      isTester: true,
    });

    // Admin switches to HOST workspace to manage their own listings
    setRole("host");
    expect(getState().role).toBe("host");

    // CRITICAL: Persistent DB/profile role and authSession MUST remain 'admin'!
    const meInHost = currentUser(getState())!;
    expect(meInHost.id).toBe(adminOwnerId);
    expect(meInHost.role).toBe("admin");
    expect(meInHost.canHost).toBe(true);
    expect(getAuthSession().isAdmin).toBe(true);
    expect(getAuthSession().accountRole).toBe("admin");

    // Existing owner listing belongs to the same unchanged UUID
    const ownedListing = getState().listings.find((l) => l.id === "lst-klapchyk-legacy")!;
    expect(isOwnerOfListing(ownedListing, meInHost)).toBe(true);

    // Calling activateHostCapability or acceptHostLegalAgreement as admin NEVER demotes admin to host
    activateHostCapability();
    acceptHostLegalAgreement(CURRENT_HOST_LEGAL_VERSION);
    expect(getState().users.find((u) => u.id === adminOwnerId)?.role).toBe("admin");
    expect(getAuthSession().isAdmin).toBe(true);
    expect(getAuthSession().accountRole).toBe("admin");

    // Admin can publish a new own listing from /host while keeping admin privileges intact
    const newListingForm = {
      ...emptyForm(),
      category: "cottage" as const,
      title: "Новий сімейний будинок у Яремче",
      description:
        "Просторий дерев'яний будинок із терасою, каміном, швидким Wi-Fi та автономним живленням поруч із гірською річкою.",
      guests: 4,
      sleeps: 4,
      bedrooms: 2,
      beds: 3,
      bathrooms: 1,
      area: 92,
      price: 3600,
      currency: "UAH" as const,
      includedGuests: 2,
      extraGuestFee: 350,
      minNights: 1,
      cancellation: "moderate" as const,
      region: "lviv",
      city: "Славське",
      address: "вул. Свободи 24",
      lat: 48.847,
      lng: 23.448,
      photos: [
        "https://images.unsplash.com/photo-1510798831971-661eb04b3739?w=1200&q=80",
        "https://images.unsplash.com/photo-1449158743715-0a90ebb6d2d8?w=1200&q=80",
        "https://images.unsplash.com/photo-1518780664697-55e3ad937233?w=1200&q=80",
      ],
      amenities: ["wifi", "parking", "kitchen"],
    };
    saveDraft({
      listingId: "",
      step: 5,
      agreed: true,
      savedAt: "2026-12-13T10:00:00",
      form: newListingForm,
    });
    const createdId = submitDraft();
    expect(createdId).toBeTruthy();
    const created = getState().listings.find((l) => l.id === createdId)!;
    expect(created.hostId).toBe(adminOwnerId);
    expect(created.status).toBe("published");
    expect(getState().users.find((u) => u.id === adminOwnerId)?.role).toBe("admin");

    // Switching back to CONTROL workspace works seamlessly
    setRole("admin");
    expect(getState().role).toBe("admin");
    expect(getAuthSession().isAdmin).toBe(true);
  });

  it("5. Routes admins directly to /control without role-picker and supports both /control and /admin", () => {
    const adminRouteSrc = readFileSync(path.join(ROOT, "src/routes/admin.tsx"), "utf8");
    expect(adminRouteSrc).toContain('to: "/control"');
    expect(adminRouteSrc).toContain("session.syncing && !session.accountRole");

    const accountPagesSrc = readFileSync(
      path.join(ROOT, "src/modules/travel/pages/AccountPages.tsx"),
      "utf8",
    );
    expect(accountPagesSrc).toContain('if (session.isAdmin)');
    expect(accountPagesSrc).toContain('navigate({ to: "/control", replace: true })');

    const dashboardShellSrc = readFileSync(
      path.join(ROOT, "src/modules/shared/ui/dashboard-shell.tsx"),
      "utf8",
    );
    expect(dashboardShellSrc).toContain("canAutoEnterWorkspace");
    expect(dashboardShellSrc).toContain("Панель ROVVELA CONTROL");
    expect(dashboardShellSrc).toContain("Кабінет власника (HOST)");
    expect(dashboardShellSrc).toContain("session.syncing && !session.accountRole");
  });

  it("6. Never uses localhost:3000 in production email confirmation or OAuth redirects and handles /auth/callback", () => {
    const prodOrigin = resolveAuthOrigin({
      browserOrigin: "http://localhost:3000",
      configuredOrigin: "http://localhost:3000",
      isProd: true,
    });
    expect(prodOrigin).toBe(SITE_PRODUCTION_AUTH_ORIGIN);
    expect(prodOrigin).not.toContain("localhost");

    const netlifyOrigin = resolveAuthOrigin({
      browserOrigin: "https://rovvela-aistudio.netlify.app",
      isProd: true,
    });
    expect(netlifyOrigin).toBe("https://rovvela-aistudio.netlify.app");

    const callbackUrl = getAuthRedirectUrl("/auth/callback");
    expect(callbackUrl.endsWith("/auth/callback")).toBe(true);

    // Supabase client uses /auth/callback for signup, resend, password reset, and OAuth
    const supabaseClientSrc = readFileSync(path.join(ROOT, "src/lib/supabase.ts"), "utf8");
    expect(supabaseClientSrc).toContain('getAuthRedirectUrl("/auth/callback")');
    expect(supabaseClientSrc).toContain('getAuthRedirectUrl("/auth/callback?type=recovery")');
    expect(supabaseClientSrc).toContain('prompt: "select_account"');
    expect(supabaseClientSrc).toContain("completeAuthCallback");

    // Dedicated /auth/callback route exists and routes admin -> /control, host -> /host, traveler -> /profile
    const callbackRouteSrc = readFileSync(path.join(ROOT, "src/routes/auth.callback.tsx"), "utf8");
    expect(callbackRouteSrc).toContain('createFileRoute("/auth/callback")');
    expect(callbackRouteSrc).toContain('navigate({ to: "/control", replace: true })');
    expect(callbackRouteSrc).toContain('navigate({ to: "/host", replace: true })');
    expect(callbackRouteSrc).toContain('navigate({ to: "/profile", replace: true })');

    // Pending OAuth role storage only accepts 'host' (never 'admin')
    savePendingOAuthRole("host");
    expect(consumePendingOAuthRole()).toBe("host");
    expect(consumePendingOAuthRole()).toBeNull();

    // URL auth error feedback parses and clears OAuth errors cleanly
    window.history.replaceState(
      {},
      "",
      "/auth/callback?error=access_denied&error_description=User+cancelled",
    );
    const fb = consumeUrlAuthFeedback();
    expect(fb.errorMessage).toContain("скасовано");
    expect(window.location.search).toBe("");
  });

  it("7. Verifies Migration 0010 SQL preserves klapchyk@gmail.com, blocks privilege escalation & admin self-demotion, and keeps RLS enabled", () => {
    const sql = readFileSync(
      path.join(ROOT, "supabase/migrations/202604120010_roles_admin_owner_and_auth_hardening.sql"),
      "utf8",
    );
    expect(sql).toContain("add column if not exists can_host boolean not null default false");
    expect(sql).toContain("lower(u.email) = 'klapchyk@gmail.com'");
    expect(sql).toContain("role = 'admin'");
    expect(sql).toContain("can_host = true");
    expect(sql).toContain("when lower(coalesce(new.raw_user_meta_data ->> 'requested_role', '')) = 'host' then 'host'");
    expect(sql).toContain("Active admin role cannot be downgraded from the browser client");
    expect(sql).toContain("cannot self-assign admin role");
    expect(sql).toContain("notify pgrst, 'reload schema'");
    expect(sql).not.toMatch(/disable row level security/i);
    expect(sql).not.toMatch(/delete\s+from\s+public\.profiles/i);
  });

  it("8. Supports Google, Apple, and Facebook via Supabase Auth with fresh availability check and OAuth identity handling", async () => {
    const accountPagesSrc = readFileSync(
      path.join(ROOT, "src/modules/travel/pages/AccountPages.tsx"),
      "utf8",
    );
    expect(accountPagesSrc).toContain("Увійти через Google");
    expect(accountPagesSrc).toContain("Увійти через Apple");
    expect(accountPagesSrc).toContain("Увійти через Facebook");
    expect(accountPagesSrc).toContain("loginWithGoogle");
    expect(accountPagesSrc).toContain("loginWithApple");
    expect(accountPagesSrc).toContain("loginWithFacebook");

    const supabaseSrc = readFileSync(path.join(ROOT, "src/lib/supabase.ts"), "utf8");
    expect(supabaseSrc).toContain("fetchAuthProviderAvailability(true)");
    expect(supabaseSrc).toContain('scopes: "name email"');
    expect(supabaseSrc).toContain('scopes: "email,public_profile"');
    expect(supabaseSrc).toContain('prompt: "select_account"');

    // Apple OAuth user with given_name/family_name and Private Relay email is verified cleanly
    const appleUser = toAuthUser({
      id: "u-apple-1",
      email: "hidden@privaterelay.appleid.com",
      app_metadata: { provider: "apple" },
      user_metadata: { given_name: "Олександр", family_name: "Мельник" },
    } as never);
    expect(appleUser?.displayName).toBe("Олександр Мельник");
    expect(appleUser?.emailVerified).toBe(true);

    // Facebook OAuth user without email still authenticates cleanly as OAuth identity
    const fbUser = toAuthUser({
      id: "u-fb-1",
      email: null,
      app_metadata: { provider: "facebook" },
      user_metadata: { full_name: "Марія Коваль", picture: "https://example.com/fb.jpg" },
    } as never);
    expect(fbUser?.displayName).toBe("Марія Коваль");
    expect(fbUser?.photoURL).toBe("https://example.com/fb.jpg");
    expect(fbUser?.emailVerified).toBe(true);

    // Email + password signup without email_confirmed_at remains strictly unverified
    const unconfirmedEmailUser = toAuthUser({
      id: "u-email-1",
      email: "pending@example.com",
      email_confirmed_at: null,
      app_metadata: { provider: "email" },
      user_metadata: { full_name: "Pending User" },
    } as never);
    expect(unconfirmedEmailUser?.emailVerified).toBe(false);

    // Fresh availability check picks up newly enabled Google/Apple/Facebook without stale caching
    const origFetch = globalThis.fetch;
    const origWinCfg = window.__ROVVELA_PUBLIC_CONFIG__;
    try {
      clearAuthProviderAvailabilityCache();
      window.__ROVVELA_PUBLIC_CONFIG__ = {
        supabaseUrl: "https://rovvela-test.supabase.co",
        supabasePublishableKey: "sb_publishable_test",
      };
      let enabled = false;
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            external: { email: true, google: enabled, apple: enabled, facebook: enabled },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        )) as typeof fetch;

      const before = await fetchAuthProviderAvailability(true);
      expect(before.loaded).toBe(true);
      expect(before.google).toBe(false);
      expect(before.apple).toBe(false);
      expect(before.facebook).toBe(false);

      enabled = true;
      const after = await fetchAuthProviderAvailability(true);
      expect(after.loaded).toBe(true);
      expect(after.google).toBe(true);
      expect(after.apple).toBe(true);
      expect(after.facebook).toBe(true);
    } finally {
      clearAuthProviderAvailabilityCache();
      if (origWinCfg) {
        window.__ROVVELA_PUBLIC_CONFIG__ = origWinCfg;
      } else {
        delete window.__ROVVELA_PUBLIC_CONFIG__;
      }
      globalThis.fetch = origFetch;
    }

    // OAuth error messages format cleanly in Ukrainian
    expect(formatAuthError(new Error("redirect_uri_mismatch"))).toContain("Redirect URI");
    expect(formatAuthError(new Error("Unsupported provider: provider is not enabled"))).toContain(
      "Supabase Authentication",
    );
  });
});
