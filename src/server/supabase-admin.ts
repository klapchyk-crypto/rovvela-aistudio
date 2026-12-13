import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let adminClient: SupabaseClient | null = null;
let cachedConfigKey = "";

export function getSupabaseServerUrl(): string {
  const viteUrl = process.env["VITE_SUPABASE_URL"]?.trim() || "";
  const srvUrl = process.env["SUPABASE_URL"]?.trim() || "";
  if (viteUrl && /^https?:\/\//i.test(viteUrl)) {
    return viteUrl;
  }
  if (srvUrl && /^https?:\/\//i.test(srvUrl) && !/\.lovable\.cloud(?:\/|$)/i.test(srvUrl)) {
    return srvUrl;
  }
  return srvUrl || viteUrl;
}

export function getSupabaseServiceRoleKey(): string {
  return process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim() || "";
}

export function isSupabaseServerConfigured(): boolean {
  const url = getSupabaseServerUrl();
  const key = getSupabaseServiceRoleKey();
  return Boolean(url && key && /^https?:\/\//i.test(url));
}

/**
 * Server-only Supabase admin client using SUPABASE_SERVICE_ROLE_KEY.
 * Must NEVER be imported in browser bundles.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  if (typeof window !== "undefined") {
    throw new Error("getSupabaseAdmin() must only run on the server");
  }
  const url = getSupabaseServerUrl();
  const key = getSupabaseServiceRoleKey();
  if (!url || !key || !/^https?:\/\//i.test(url)) {
    return null;
  }
  const cfgKey = `${url}::${key.slice(0, 12)}`;
  if (!adminClient || cachedConfigKey !== cfgKey) {
    adminClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedConfigKey = cfgKey;
  }
  return adminClient;
}
