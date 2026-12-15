import { afterEach, describe, expect, it, vi } from "vitest";
import { pickBestProfileRow } from "@/modules/shared/rules";
import { handleCommercialApi } from "@/server/commercial-api";
import { setAuthVerifierForTests } from "@/server/supabase-auth-verify";

const originalEnv = { ...process.env };

afterEach(() => {
  setAuthVerifierForTests(null);
  vi.restoreAllMocks();
  for (const key of ["RESEND_API_KEY", "EMAIL_WEBHOOK_URL", "PAYOUT_API_URL"]) {
    if (originalEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = originalEnv[key];
    }
  }
});

describe("Audit stabilization — shared helpers & server security hardening", () => {
  it("picks active admin profile deterministically before regular duplicates in pickBestProfileRow", () => {
    const uid = "00000000-0000-4000-8000-0000000000aa";
    const chosen = pickBestProfileRow(
      [
        { id: uid, auth_user_id: uid, role: "traveler", status: "active" },
        { id: "legacy-admin", auth_user_id: uid, role: "admin", status: "blocked" },
        { id: "active-admin", auth_user_id: uid, role: "admin", status: "active" },
      ],
      uid,
    );
    expect(chosen?.id).toBe("active-admin");

    const fallback = pickBestProfileRow(
      [
        { id: uid, auth_user_id: "other", role: "traveler", status: "active" },
        { id: "row-2", auth_user_id: uid, role: "host", status: "active" },
      ],
      uid,
    );
    expect(fallback?.id).toBe("row-2");
    expect(pickBestProfileRow([], uid)).toBeNull();
  });

  it("blocks open email-relay attempts from non-admin/non-host callers when a live mail provider is configured", async () => {
    process.env["RESEND_API_KEY"] = "re_test_key_12345";
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    setAuthVerifierForTests(async () => ({
      uid: "traveler-uid-1",
      email: "traveler@example.com",
      emailVerified: true,
      role: "traveler",
      isAdmin: false,
      canHost: false,
      isTester: false,
    }));

    const res = await handleCommercialApi(
      new Request("http://localhost:3000/api/notifications/send", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer test-token",
        },
        body: JSON.stringify({
          to: "victim@thirdparty.example",
          subject: "Phishing\r\nBcc: secret@evil.example",
          text: "Unauthorized relay body",
          event: "custom",
        }),
      }),
    );

    expect(res.status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("blocks private/non-HTTPS EMAIL_WEBHOOK_URL targets (SSRF guard) and strips CR/LF from email subjects", async () => {
    process.env["EMAIL_WEBHOOK_URL"] = "http://169.254.169.254/latest/meta-data/";
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    setAuthVerifierForTests(async () => ({
      uid: "admin-uid-1",
      email: "admin@rovvela.example",
      emailVerified: true,
      role: "admin",
      isAdmin: true,
      canHost: true,
      isTester: false,
    }));

    const blockedRes = await handleCommercialApi(
      new Request("http://localhost:3000/api/notifications/send", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer admin-token",
        },
        body: JSON.stringify({
          to: "host@rovvela.example",
          subject: "Нове бронювання\r\nInjected: header",
          text: "Деталі бронювання",
          event: "booking_created",
        }),
      }),
    );

    const blockedData = (await blockedRes.json()) as {
      delivered: boolean;
      emailStatus: string;
    };
    expect(blockedRes.status).toBe(200);
    expect(blockedData.delivered).toBe(false);
    expect(blockedData.emailStatus).toBe("failed");
    expect(fetchSpy).not.toHaveBeenCalled();

    // Valid external HTTPS webhook receives sanitized subject (CR/LF removed)
    process.env["EMAIL_WEBHOOK_URL"] = "https://hooks.example.com/rovvela-mail";
    fetchSpy.mockResolvedValueOnce(new Response("ok", { status: 200 }));

    const okRes = await handleCommercialApi(
      new Request("http://localhost:3000/api/notifications/send", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer admin-token",
        },
        body: JSON.stringify({
          to: "host@rovvela.example",
          subject: "Нове бронювання\r\nInjected: header",
          text: "Деталі бронювання",
          event: "booking_created",
        }),
      }),
    );

    expect(okRes.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const forwardedBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body ?? "{}")) as {
      subject?: string;
    };
    expect(forwardedBody.subject).not.toContain("\r");
    expect(forwardedBody.subject).not.toContain("\n");
  });

  it("rejects malformed percent-encoding or oversized orderId on GET /api/payments/status/:orderId", async () => {
    const malformed = await handleCommercialApi(
      new Request("http://localhost:3000/api/payments/status/%E0%A4%A", {
        method: "GET",
      }),
    );
    expect(malformed.status).toBe(400);

    const oversized = await handleCommercialApi(
      new Request(`http://localhost:3000/api/payments/status/${"a".repeat(200)}`, {
        method: "GET",
      }),
    );
    expect(oversized.status).toBe(400);
  });
});
