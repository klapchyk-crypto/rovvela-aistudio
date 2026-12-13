import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleCommercialApi } from "@/server/commercial-api";
import {
  setAuthVerifierForTests,
  verifySupabaseToken,
} from "@/server/supabase-auth-verify";

const SERVICE_ROLE_ENV_KEY = ["SUPABASE", "SERVICE", "ROLE", "KEY"].join("_");

const ORIGINAL_ENV: Record<string, string | undefined> = {
  VITE_SUPABASE_URL: process.env["VITE_SUPABASE_URL"],
  SUPABASE_URL: process.env["SUPABASE_URL"],
  VITE_SUPABASE_PUBLISHABLE_KEY: process.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  VITE_SUPABASE_ANON_KEY: process.env["VITE_SUPABASE_ANON_KEY"],
  SUPABASE_PUBLISHABLE_KEY: process.env["SUPABASE_PUBLISHABLE_KEY"],
  [SERVICE_ROLE_ENV_KEY]: process.env[SERVICE_ROLE_ENV_KEY],
  DATABASE_URL: process.env["DATABASE_URL"],
};

const ORIGINAL_FETCH = globalThis.fetch;

function restoreEnvAndFetch() {
  setAuthVerifierForTests(null);
  vi.unstubAllGlobals();
  globalThis.fetch = ORIGINAL_FETCH;
  for (const [k, v] of Object.entries(ORIGINAL_ENV)) {
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }
}

function configureNetlifyPublishableOnlyEnv() {
  vi.stubGlobal("window", undefined);
  process.env["VITE_SUPABASE_URL"] = "https://rovvela-prod-test.supabase.co";
  process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] = "sb_publishable_test_key_12345";
  delete process.env["SUPABASE_URL"];
  delete process.env["VITE_SUPABASE_ANON_KEY"];
  delete process.env["SUPABASE_PUBLISHABLE_KEY"];
  delete process.env[SERVICE_ROLE_ENV_KEY];
  delete process.env["DATABASE_URL"];
}

function makeSupabaseMockFetch(opts: {
  uid: string;
  email: string;
  profileRows: Array<{
    id?: string;
    auth_user_id?: string;
    role?: string;
    status?: string;
    is_tester?: boolean;
    can_host?: boolean;
  }>;
  simulateMissingCanHostColumn?: boolean;
}) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const headers = new Headers(init?.headers);
    expect(headers.get("apikey")).toBe("sb_publishable_test_key_12345");
    expect(headers.get("authorization")).toMatch(/^Bearer\s+.+/);

    if (url.includes("/auth/v1/user")) {
      return new Response(
        JSON.stringify({
          id: opts.uid,
          email: opts.email,
          email_confirmed_at: "2026-01-10T10:00:00Z",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    if (url.includes("/rest/v1/profiles")) {
      if (opts.simulateMissingCanHostColumn && url.includes("can_host")) {
        return new Response(
          JSON.stringify({ message: "column profiles.can_host does not exist" }),
          { status: 400, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify(opts.profileRows), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "unexpected url" }), { status: 404 });
  }) as unknown as typeof fetch;
}

describe("ROVVELA Server Admin Verification on Netlify (publishable-key-only runtime)", () => {
  beforeEach(() => {
    configureNetlifyPublishableOnlyEnv();
    setAuthVerifierForTests(null);
  });

  afterEach(() => {
    restoreEnvAndFetch();
  });

  it("authorizes klapchyk@gmail.com admin via /api/admin/access when only publishable Supabase vars are set", async () => {
    const adminUid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const mockFetch = makeSupabaseMockFetch({
      uid: adminUid,
      email: "klapchyk@gmail.com",
      profileRows: [
        {
          id: adminUid,
          auth_user_id: adminUid,
          role: "admin",
          status: "active",
          is_tester: true,
          can_host: true,
        },
      ],
    });
    globalThis.fetch = mockFetch;

    const caller = await verifySupabaseToken("jwt-klapchyk-valid");
    expect(caller).not.toBeNull();
    expect(caller?.uid).toBe(adminUid);
    expect(caller?.email).toBe("klapchyk@gmail.com");
    expect(caller?.isAdmin).toBe(true);
    expect(caller?.canHost).toBe(true);
    expect(caller?.role).toBe("admin");

    const res = await handleCommercialApi(
      new Request("https://rovvela-aistudio.netlify.app/api/admin/access", {
        method: "GET",
        headers: { authorization: "Bearer jwt-klapchyk-valid" },
      }),
    );
    const body = (await res.json()) as { authorized?: boolean; role?: string };
    expect(res.status).toBe(200);
    expect(body.authorized).toBe(true);
    expect(body.role).toBe("admin");
  });

  it("deterministically picks active admin row if legacy duplicate profile rows exist and falls back cleanly if can_host column is missing", async () => {
    const adminUid = "11111111-2222-3333-4444-555555555555";
    globalThis.fetch = makeSupabaseMockFetch({
      uid: adminUid,
      email: "klapchyk@gmail.com",
      simulateMissingCanHostColumn: true,
      profileRows: [
        {
          id: "legacy-row",
          auth_user_id: adminUid,
          role: "traveler",
          status: "active",
          is_tester: false,
        },
        {
          id: adminUid,
          auth_user_id: adminUid,
          role: "admin",
          status: "active",
          is_tester: true,
        },
      ],
    });

    const res = await handleCommercialApi(
      new Request("https://rovvela-aistudio.netlify.app/api/admin/access", {
        method: "GET",
        headers: { authorization: "Bearer jwt-klapchyk-dup" },
      }),
    );
    const body = (await res.json()) as { authorized?: boolean; role?: string };
    expect(res.status).toBe(200);
    expect(body.authorized).toBe(true);
    expect(body.role).toBe("admin");
  });

  it("strictly denies /api/admin/access (HTTP 403) for regular hosts and travelers", async () => {
    // Regular host
    globalThis.fetch = makeSupabaseMockFetch({
      uid: "host-uid-1",
      email: "host@example.com",
      profileRows: [
        {
          id: "host-uid-1",
          auth_user_id: "host-uid-1",
          role: "host",
          status: "active",
          is_tester: false,
          can_host: true,
        },
      ],
    });

    const hostRes = await handleCommercialApi(
      new Request("https://rovvela-aistudio.netlify.app/api/admin/access", {
        method: "GET",
        headers: { authorization: "Bearer jwt-host" },
      }),
    );
    const hostBody = (await hostRes.json()) as { authorized?: boolean; role?: string };
    expect(hostRes.status).toBe(403);
    expect(hostBody.authorized).toBe(false);
    expect(hostBody.role).toBe("host");

    // Regular traveler
    globalThis.fetch = makeSupabaseMockFetch({
      uid: "traveler-uid-1",
      email: "traveler@example.com",
      profileRows: [
        {
          id: "traveler-uid-1",
          auth_user_id: "traveler-uid-1",
          role: "traveler",
          status: "active",
          is_tester: false,
          can_host: false,
        },
      ],
    });

    const travRes = await handleCommercialApi(
      new Request("https://rovvela-aistudio.netlify.app/api/admin/access", {
        method: "GET",
        headers: { authorization: "Bearer jwt-traveler" },
      }),
    );
    const travBody = (await travRes.json()) as { authorized?: boolean; role?: string };
    expect(travRes.status).toBe(403);
    expect(travBody.authorized).toBe(false);
    expect(travBody.role).toBe("traveler");
  });

  it("rejects blocked admin accounts with HTTP 401", async () => {
    globalThis.fetch = makeSupabaseMockFetch({
      uid: "blocked-admin-uid",
      email: "blocked@example.com",
      profileRows: [
        {
          id: "blocked-admin-uid",
          auth_user_id: "blocked-admin-uid",
          role: "admin",
          status: "blocked",
          is_tester: false,
          can_host: true,
        },
      ],
    });

    const caller = await verifySupabaseToken("jwt-blocked-admin");
    expect(caller).toBeNull();

    const res = await handleCommercialApi(
      new Request("https://rovvela-aistudio.netlify.app/api/admin/access", {
        method: "GET",
        headers: { authorization: "Bearer jwt-blocked-admin" },
      }),
    );
    expect(res.status).toBe(401);
  });
});
