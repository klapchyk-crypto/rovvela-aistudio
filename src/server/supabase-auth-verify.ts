import { getSupabaseAdmin, getSupabaseServerUrl } from "./supabase-admin";

export interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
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
}> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return { role: "traveler", status: "active" };
  }
  const { data } = await admin
    .from("profiles")
    .select("role, status")
    .eq("auth_user_id", uid)
    .maybeSingle();

  const rawRole = typeof data?.role === "string" ? data.role : "traveler";
  const role: "traveler" | "host" | "admin" =
    rawRole === "admin" || rawRole === "host" ? rawRole : "traveler";
  const status = typeof data?.status === "string" ? data.status : "active";
  return { role, status };
}

/**
 * Verifies a Supabase Auth JWT Bearer token on the server.
 * Admin privileges are verified strictly against public.profiles (never trusted from client input).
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
      process.env["SUPABASE_PUBLISHABLE_KEY"]?.trim() ||
      process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]?.trim() ||
      process.env["VITE_SUPABASE_ANON_KEY"]?.trim() ||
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

  return {
    uid,
    email,
    emailVerified,
    isAdmin,
    role: profile.role,
  };
}

export async function verifyBearerAuth(request: Request): Promise<VerifiedCaller | null> {
  const token = extractBearerToken(request);
  if (!token) return null;
  return verifySupabaseToken(token);
}
