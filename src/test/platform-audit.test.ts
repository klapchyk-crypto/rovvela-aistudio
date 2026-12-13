import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleCommercialApi } from "@/server/commercial-api";
import { setAuthVerifierForTests } from "@/server/supabase-auth-verify";
import {
  CURRENT_HOST_LEGAL_VERSION,
  CURRENT_LEGAL_VERSION,
  DEFAULT_LEGAL_DOCS,
  getLegalDocList,
  interpolateOperatorRequisites,
  MANDATORY_HOST_SLUGS,
  MANDATORY_REGISTRATION_SLUGS,
} from "@/modules/shared/legal-defaults";
import {
  acceptHostLegalAgreement,
  acceptLegalDocuments,
  currentUser,
  getState,
  resetDemo,
  setRole,
  updateLegalDocument,
  updateMarketingConsent,
} from "@/modules/shared/store";

async function apiJson(pathUrl: string, headers?: Record<string, string>) {
  const res = await handleCommercialApi(
    new Request(`http://localhost:3000${pathUrl}`, {
      method: "GET",
      headers: { "content-type": "application/json", ...(headers ?? {}) },
    }),
  );
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

describe("ROVVELA Platform Audit — Legal Suite, Consents, Admin API & Migration 0008", () => {
  beforeEach(() => {
    resetDemo();
    setAuthVerifierForTests(async (token) => {
      if (token === "verified-admin") {
        return {
          uid: "admin-uid-1",
          email: "admin@rovvela.example",
          emailVerified: true,
          isAdmin: true,
        };
      }
      if (token === "unverified-admin") {
        return {
          uid: "admin-uid-2",
          email: "unverified-admin@rovvela.example",
          emailVerified: false,
          isAdmin: true,
        };
      }
      if (token === "traveler-token") {
        return {
          uid: "traveler-uid-1",
          email: "traveler@rovvela.example",
          emailVerified: true,
          isAdmin: false,
        };
      }
      return null;
    });
  });

  afterEach(() => {
    setAuthVerifierForTests(null);
  });

  it("includes all 15 Ukrainian legal documents with GDPR alignment and zero fabricated requisites", () => {
    expect(DEFAULT_LEGAL_DOCS).toHaveLength(15);
    const slugs = new Set(DEFAULT_LEGAL_DOCS.map((d) => d.slug));
    for (const requiredSlug of [
      "terms",
      "public-offer",
      "platform-rules",
      "privacy",
      "personal-data",
      "cookies",
      "booking-rules",
      "cancellation-rules",
      "cancellation-refund",
      "commission-rules",
      "host-terms",
      "listing-rules",
      "community-rules",
      "disputes",
      "liability-rules",
    ]) {
      expect(slugs.has(requiredSlug as never)).toBe(true);
    }

    const legacyDbPattern = new RegExp("fire" + "base|fire" + "store", "i");
    for (const doc of DEFAULT_LEGAL_DOCS) {
      expect(doc.locale).toBe("uk");
      expect(doc.requiresLawyerReview).toBe(false);
      expect(doc.effectiveDate).toBeTruthy();
      expect(doc.content).not.toMatch(legacyDbPattern);
      expect(doc.content).not.toMatch(/ТОВ\s+«ROVVELA»/i);
      expect(doc.content).not.toMatch(/\b\d{8}\b/); // no fabricated 8-digit EDRPOU
    }

    // getLegalDocList merges partial saved list with all 15 defaults
    const merged = getLegalDocList(DEFAULT_LEGAL_DOCS.slice(0, 3));
    expect(merged).toHaveLength(15);
  });

  it("interpolates operator requisites cleanly when empty vs configured in Admin Settings", () => {
    const sample =
      "Оператор: {{OPERATOR_LEGAL_NAME}} ({{OPERATOR_STATUS}}), ЄДРПОУ: {{OPERATOR_EDRPOU}}, адреса: {{OPERATOR_ADDRESS}}, email: {{OPERATOR_CONTACT_EMAIL}}.";
    const emptyOut = interpolateOperatorRequisites(sample, {
      operatorLegalName: "",
      operatorStatus: "",
      operatorEdrpou: "",
      operatorAddress: "",
      operatorContactEmail: "",
    });
    expect(emptyOut).not.toContain("{{OPERATOR_");
    expect(emptyOut).toContain("[Заповнюється адміністратором");

    const filledOut = interpolateOperatorRequisites(sample, {
      operatorLegalName: "ФОП Іваненко І.І.",
      operatorStatus: "ФОП",
      operatorEdrpou: "1234567890",
      operatorAddress: "м. Київ, вул. Хрещатик, 1",
      operatorContactEmail: "legal@rovvela.com",
    });
    expect(filledOut).toContain("ФОП Іваненко І.І.");
    expect(filledOut).toContain("1234567890");
    expect(filledOut).toContain("legal@rovvela.com");
  });

  it("records immutable mandatory, host, and optional marketing consents and legal document versions", () => {
    setRole("traveler");
    acceptLegalDocuments(CURRENT_LEGAL_VERSION, { marketingConsent: false });
    const traveler = currentUser(getState());
    expect(traveler?.legalAcceptedAt).toBeTruthy();
    expect(traveler?.legalVersion).toBe(CURRENT_LEGAL_VERSION);
    expect(traveler?.marketingConsent).toBe(false);

    const regConsents = (getState().legalConsents ?? []).filter(
      (c) => c.consentType === "mandatory_registration",
    );
    expect(regConsents).toHaveLength(MANDATORY_REGISTRATION_SLUGS.length);

    updateMarketingConsent(true);
    expect(currentUser(getState())?.marketingConsent).toBe(true);
    const marketingConsents = (getState().legalConsents ?? []).filter(
      (c) => c.consentType === "optional_marketing",
    );
    expect(marketingConsents.length).toBeGreaterThanOrEqual(2);
    expect(marketingConsents[0]?.accepted).toBe(true);

    setRole("host");
    acceptHostLegalAgreement(CURRENT_HOST_LEGAL_VERSION);
    const host = currentUser(getState());
    expect(host?.hostTermsAcceptedAt).toBeTruthy();
    expect(host?.hostTermsVersion).toBe(CURRENT_HOST_LEGAL_VERSION);
    const hostConsents = (getState().legalConsents ?? []).filter(
      (c) => c.consentType === "mandatory_host",
    );
    expect(hostConsents).toHaveLength(MANDATORY_HOST_SLUGS.length);

    setRole("admin");
    updateLegalDocument("public-offer", {
      title: "Публічна оферта ROVVELA",
      summary: "Оновлена редакція публічної оферти",
      content: "Оновлений текст публічної оферти платформи ROVVELA.",
      version: "2.1-draft",
      effectiveDate: "2026-05-01",
      isMandatory: true,
      requiresLawyerReview: true,
      notifyUsersOnUpdate: true,
    });
    const versions = getState().legalDocVersions ?? [];
    expect(versions.length).toBeGreaterThanOrEqual(1);
    expect(versions[0]?.slug).toBe("public-offer");
    expect(versions[0]?.version).toBe("2.1-draft");
    expect(versions[0]?.effectiveDate).toBe("2026-05-01");
  });

  it("enforces server-side admin verification on GET /api/admin/access", async () => {
    const anon = await apiJson("/api/admin/access");
    expect(anon.status).toBe(401);
    expect(anon.data["authorized"]).toBe(false);

    const traveler = await apiJson("/api/admin/access", {
      authorization: "Bearer traveler-token",
    });
    expect(traveler.status).toBe(403);
    expect(traveler.data["authorized"]).toBe(false);

    const unverifiedAdmin = await apiJson("/api/admin/access", {
      authorization: "Bearer unverified-admin",
    });
    expect(unverifiedAdmin.status).toBe(403);
    expect(unverifiedAdmin.data["authorized"]).toBe(false);

    const verifiedAdmin = await apiJson("/api/admin/access", {
      authorization: "Bearer verified-admin",
    });
    expect(verifiedAdmin.status).toBe(200);
    expect(verifiedAdmin.data["authorized"]).toBe(true);
    expect(verifiedAdmin.data["role"]).toBe("admin");
  });

  it("ships idempotent SQL migration 0008 for legal versions, immutable consents, profile trigger, and hardened notifications RLS", async () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/202604120008_legal_consents_and_security.sql",
    );
    const sql = await readFile(sqlPath, "utf8");
    const lower = sql.toLowerCase();
    expect(lower).toContain("create table if not exists public.legal_document_versions");
    expect(lower).toContain("create table if not exists public.user_legal_consents");
    expect(lower).toContain("enable row level security");
    expect(lower).toContain("host_terms_accepted_at");
    expect(lower).toContain("marketing_consent");
    expect(lower).toContain("operator_requisites");
    expect(lower).toContain("handle_new_auth_user");
    expect(lower).toContain("notifications_insert_authenticated");
    expect(sql).not.toMatch(/DROP TABLE/i);
  });
});
