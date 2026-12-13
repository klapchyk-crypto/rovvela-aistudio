import { getPgAdmin } from "./pg-admin";
import {
  getPublicSupabaseRuntimeConfig,
  getSupabaseAdmin,
} from "./supabase-admin";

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

interface RawProfileRow {
  id?: string | null;
  auth_user_id?: string | null;
  role?: string | null;
  status?: string | null;
  is_tester?: boolean | null;
  can_host?: boolean | null;
}

/**
 * Deterministically picks the authoritative profile row when matching by auth_user_id or id:
 * prioritizes active admin rows first, then exact auth_user_id match, then id match.
 */
function pickBestProfileRow(rows: RawProfileRow[], uid: string): RawProfileRow | null {
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => {
    const aAdmin = a.role === "admin" && a.status !== "blocked" ? 0 : 1;
    const bAdmin = b.role === "admin" && b.status !== "blocked" ? 0 : 1;
    if (aAdmin !== bAdmin) return aAdmin - bAdmin;
    const aUid = a.auth_user_id === uid ? 0 : 1;
    const bUid = b.auth_user_id === uid ? 0 : 1;
    if (aUid !== bUid) return aUid - bUid;
    const aId = a.id === uid ? 0 : 1;
    const bId = b.id === uid ? 0 : 1;
    return aId - bId;
  });
  return sorted[0] ?? null;
}

function normalizeResolvedProfile(row: RawProfileRow | null): {
  role: "traveler" | "host" | "admin";
  status: string;
  isTester: boolean;
  canHost: boolean;
} {
  const rawRole = typeof row?.role === "string" ? row.role : "traveler";
  const role: "traveler" | "host" | "admin" =
    rawRole === "admin" || rawRole === "host" ? rawRole : "traveler";
  const status = typeof row?.status === "string" ? row.status : "active";
  const isTester = Boolean(row?.is_tester);
  const canHost = Boolean(row?.can_host) || role === "host" || role === "admin";
  return { role, status, isTester, canHost };
}

async function resolveProfileViaRestWithUserJwt(
  uid: string,
  accessToken: string,
): Promise<RawProfileRow | null> {
  const { supabaseUrl, supabasePublishableKey } = getPublicSupabaseRuntimeConfig();
  if (!supabaseUrl || !supabasePublishableKey || !accessToken) {
    return null;
  }

  const base = supabaseUrl.replace(/\/+$/, "");
  const safeUid = encodeURIComponent(uid);
  const filter = `(auth_user_id.eq.${safeUid},id.eq.${safeUid})`;
  const headers = {
    apikey: supabasePublishableKey,
    authorization: `Bearer ${accessToken}`,
    accept: "application/json",
  };

  try {
    let resp = await fetch(
      `${base}/rest/v1/profiles?select=id,auth_user_id,role,status,is_tester,can_host&or=${filter}&limit=5`,
      { headers, cache: "no-store" },
    );

    // Graceful fallback if migration 0010 (can_host column) has not yet been applied
    if (!resp.ok && resp.status === 400) {
      resp = await fetch(
        `${base}/rest/v1/profiles?select=id,auth_user_id,role,status,is_tester&or=${filter}&limit=5`,
        { headers, cache: "no-store" },
      );
    }

    if (!resp.ok) {
      return null;
    }

    const payload = (await resp.json()) as unknown;
    const rows = Array.isArray(payload) ? (payload as RawProfileRow[]) : [];
    return pickBestProfileRow(rows, uid);
  } catch {
    return null;
  }
}

async function resolveProfileRole(
  uid: string,
  accessToken: string,
): Promise<{
  role: "traveler" | "host" | "admin";
  status: string;
  isTester: boolean;
  canHost: boolean;
}> {
  const admin = getSupabaseAdmin();
  if (admin) {
    const initial = await admin
      .from("profiles")
      .select("id, auth_user_id, role, status, is_tester, can_host")
      .or(`auth_user_id.eq.${uid},id.eq.${uid}`)
      .limit(5);

    let rows = (initial.data ?? []) as RawProfileRow[];

    // Graceful fallback if migration 0010 (can_host column) has not yet been applied
    if (initial.error && /column|schema cache/i.test(initial.error.message)) {
      const retry = await admin
        .from("profiles")
        .select("id, auth_user_id, role, status, is_tester")
        .or(`auth_user_id.eq.${uid},id.eq.${uid}`)
        .limit(5);
      rows = (retry.data ?? []) as RawProfileRow[];
    }

    const picked = pickBestProfileRow(rows, uid);
    if (picked) {
      return normalizeResolvedProfile(picked);
    }
  }

  const sql = getPgAdmin();
  if (sql) {
    try {
      const rows = await sql<RawProfileRow[]>`
        select id, auth_user_id::text as auth_user_id, role, status, is_tester
        from public.profiles
        where auth_user_id = ${uid}::uuid or id = ${uid}::text
        limit 5
      `;
      const picked = pickBestProfileRow(rows, uid);
      if (picked) {
        return normalizeResolvedProfile(picked);
      }
    } catch {
      // Fall through to RLS-verified PostgREST lookup
    }
  }

  // Fallback when SUPABASE_SERVICE_ROLE_KEY and DATABASE_URL are not set on the server
  // (e.g. Netlify with VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY):
  // The caller's JWT has ALREADY been verified by Supabase Auth (/auth/v1/user),
  // and PostgREST enforces PostgreSQL RLS (profiles_select_own_or_admin).
  const restRow = await resolveProfileViaRestWithUserJwt(uid, accessToken);
  if (restRow) {
    return normalizeResolvedProfile(restRow);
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
    const provider = String(
      (data.user.app_metadata as Record<string, unknown> | undefined)?.["provider"] ?? "",
    ).toLowerCase();
    const isOAuth = provider === "google" || provider === "apple" || provider === "facebook";
    emailVerified = Boolean(data.user.email_confirmed_at || data.user.confirmed_at || isOAuth);
  } else {
    // Verify JWT directly via Supabase Auth REST /auth/v1/user using publishable key
    const { supabaseUrl: url, supabasePublishableKey: apiKey } =
      getPublicSupabaseRuntimeConfig();
    if (!url || !apiKey) {
      return null;
    }
    try {
      const resp = await fetch(`${url.replace(/\/+$/, "")}/auth/v1/user`, {
        headers: {
          apikey: apiKey,
          authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });
      if (!resp.ok) {
        return null;
      }
      const userJson = (await resp.json()) as {
        id?: string;
        email?: string;
        email_confirmed_at?: string | null;
        confirmed_at?: string | null;
        app_metadata?: { provider?: string | null } | null;
      };
      if (!userJson.id) {
        return null;
      }
      uid = userJson.id;
      email = userJson.email ?? "";
      const provider = String(userJson.app_metadata?.provider ?? "").toLowerCase();
      const isOAuth = provider === "google" || provider === "apple" || provider === "facebook";
      emailVerified = Boolean(userJson.email_confirmed_at || userJson.confirmed_at || isOAuth);
    } catch {
      return null;
    }
  }

  const profile = await resolveProfileRole(uid, token);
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
