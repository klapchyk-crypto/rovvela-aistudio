import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let adminClient: SupabaseClient | null = null;
let cachedConfigKey = "";

function isStaleLovableUrl(url: string): boolean {
  return /\.lovable\.cloud(?:\/|$)/i.test(url);
}

function normalizeServerSupabaseUrl(raw: string | undefined): string {
  if (!raw) return "";
  const cleaned = raw
    .trim()
    .replace(/^['"`]+|['"`]+$/g, "")
    .trim();
  if (!cleaned || isStaleLovableUrl(cleaned)) return "";
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    if (!parsed.hostname || isStaleLovableUrl(parsed.hostname)) return "";
    return parsed.origin;
  } catch {
    return "";
  }
}

function normalizeServerKey(raw: string | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/^['"`]+|['"`]+$/g, "")
    .trim();
}

export function getSupabaseServerUrl(): string {
  const viteUrl = normalizeServerSupabaseUrl(process.env["VITE_SUPABASE_URL"]);
  if (viteUrl) return viteUrl;
  const srvUrl = normalizeServerSupabaseUrl(process.env["SUPABASE_URL"]);
  if (srvUrl) return srvUrl;
  return "";
}

export function getPublicSupabaseRuntimeConfig(): {
  supabaseUrl: string;
  supabasePublishableKey: string;
} {
  const supabaseUrl = getSupabaseServerUrl();
  const viteKey = normalizeServerKey(process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]);
  const viteAnon = normalizeServerKey(process.env["VITE_SUPABASE_ANON_KEY"]);
  const srvKey = normalizeServerKey(process.env["SUPABASE_PUBLISHABLE_KEY"]);
  // Only expose publishable/anon key (NEVER service_role or sb_secret_* or DB URL)
  const candidate = viteKey || viteAnon || srvKey;
  const supabasePublishableKey = /^sb_secret_/i.test(candidate) ? "" : candidate;
  return { supabaseUrl, supabasePublishableKey };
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
