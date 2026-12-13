import { getPgAdmin } from "./pg-admin";
import { getSupabaseAdmin, getSupabaseServerUrl } from "./supabase-admin";

export interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
  canHost?: boolean;
  isTester?: boolean;
  role?: "traveler" | "host" | "admin";
}

type TokenVerifier = (token: string) => Promise<VerifiedCaller | null>;

let testVerifierOverride: TokenVerifier | null = null;

export function setAuthVerifierForTests(fn: TokenVerifier | null): void {
  testVerifierOverride = fn;
}

function extractBearerToken(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? "";
}

async function resolveProfileRole(uid: string): Promise<{
  role: "traveler" | "host" | "admin";
  status: string;
  isTester: boolean;
  canHost: boolean;
}> {
  const admin = getSupabaseAdmin();
  if (admin) {
    const initial = await admin
      .from("profiles")
      .select("role, status, is_tester, can_host")
      .or(`auth_user_id.eq.${uid},id.eq.${uid}`)
      .limit(1)
      .maybeSingle();

    let data = initial.data;

    // Graceful fallback if migration 0010 (can_host column) has not yet been applied
    if (initial.error && /column|schema cache/i.test(initial.error.message)) {
      const retry = await admin
        .from("profiles")
        .select("role, status, is_tester")
        .or(`auth_user_id.eq.${uid},id.eq.${uid}`)
        .limit(1)
        .maybeSingle();
      data = retry.data as typeof data;
    }

    const rawRole = typeof data?.role === "string" ? data.role : "traveler";
    const role: "traveler" | "host" | "admin" =
      rawRole === "admin" || rawRole === "host" ? rawRole : "traveler";
    const status = typeof data?.status === "string" ? data.status : "active";
    const isTester = Boolean(data?.is_tester);
    const canHost =
      Boolean((data as Record<string, unknown> | null)?.["can_host"]) ||
      role === "host" ||
      role === "admin";
    return { role, status, isTester, canHost };
  }

  const sql = getPgAdmin();
  if (sql) {
    try {
      const rows = await sql<
        Array<{ role: string | null; status: string | null; is_tester: boolean | null }>
      >`
        select role, status, is_tester
        from public.profiles
        where auth_user_id = ${uid}::uuid or id = ${uid}::uuid
        limit 1
      `;
      const row = rows[0];
      if (row) {
        const rawRole = row.role ?? "traveler";
        const role: "traveler" | "host" | "admin" =
          rawRole === "admin" || rawRole === "host" ? rawRole : "traveler";
        return {
          role,
          status: row.status ?? "active",
          isTester: Boolean(row.is_tester),
          canHost: role === "host" || role === "admin",
        };
      }
    } catch {
      // Fall back to least-privilege traveler if lookup fails
    }
  }

  return { role: "traveler", status: "active", isTester: false, canHost: false };
}

/**
 * Verifies a Supabase Auth JWT Bearer token on the server.
 * Admin and tester privileges are verified strictly against public.profiles (never trusted from client input).
 */
export async function verifySupabaseToken(token: string): Promise<VerifiedCaller | null> {
  if (!token) return null;

  if (testVerifierOverride) {
    return testVerifierOverride(token);
  }

  const admin = getSupabaseAdmin();
  let uid = "";
  let email = "";
  let emailVerified = false;

  if (admin) {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) {
      return null;
    }
    uid = data.user.id;
    email = data.user.email ?? "";
    emailVerified = Boolean(data.user.email_confirmed_at || data.user.confirmed_at);
  } else {
    // Fallback verification via Supabase Auth REST /auth/v1/user if publishable key is present
    const url = getSupabaseServerUrl();
    const apiKey =
      process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]?.trim() ||
      process.env["VITE_SUPABASE_ANON_KEY"]?.trim() ||
      process.env["SUPABASE_PUBLISHABLE_KEY"]?.trim() ||
      "";
    if (!url || !apiKey) {
      return null;
    }
    try {
      const resp = await fetch(`${url.replace(/\/+$/, "")}/auth/v1/user`, {
        headers: {
          apikey: apiKey,
          authorization: `Bearer ${token}`,
        },
      });
      if (!resp.ok) {
        return null;
      }
      const userJson = (await resp.json()) as {
        id?: string;
        email?: string;
        email_confirmed_at?: string | null;
        confirmed_at?: string | null;
      };
      if (!userJson.id) {
        return null;
      }
      uid = userJson.id;
      email = userJson.email ?? "";
      emailVerified = Boolean(userJson.email_confirmed_at || userJson.confirmed_at);
    } catch {
      return null;
    }
  }

  const profile = await resolveProfileRole(uid);
  if (profile.status === "blocked") {
    return null;
  }

  const isAdmin = profile.role === "admin" && profile.status === "active";
  const isTester = (profile.isTester || isAdmin) && profile.status === "active";

  return {
    uid,
    email,
    emailVerified,
    isAdmin,
    canHost: profile.canHost,
    isTester,
    role: profile.role,
  };
}

export async function verifyBearerAuth(request: Request): Promise<VerifiedCaller | null> {
  const token = extractBearerToken(request);
  if (!token) return null;
  return verifySupabaseToken(token);
}
