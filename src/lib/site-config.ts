/**
 * Centralized public brand, canonical domain, auth redirect, and email configuration
 * for ROVVELA NEXT.
 *
 * Technical compatibility keys (storage keys, API headers, Realtime channels, SQL schema)
 * intentionally remain separate and unchanged.
 */

export const SITE_BRAND = "ROVVELA";
export const SITE_CANONICAL_ORIGIN = "https://rovvela.com";
export const SITE_WWW_HOST = "www.rovvela.com";

export const SITE_EMAILS = {
  info: "info@rovvela.com",
  support: "support@rovvela.com",
  noreply: "noreply@rovvela.com",
  defaultFrom: "ROVVELA <noreply@rovvela.com>",
} as const;

function normalizeOrigin(raw: string | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim().replace(/\/+$/, "");
  return /^https?:\/\/[^/\s]+$/i.test(trimmed) ? trimmed : "";
}

/**
 * Resolves the canonical public origin for SEO metadata (canonical link, og:url).
 * Prefers explicitly configured VITE_APP_URL / APP_URL and defaults to https://rovvela.com.
 */
export function getCanonicalOrigin(): string {
  const viteOrigin =
    typeof import.meta !== "undefined" && import.meta.env
      ? normalizeOrigin(import.meta.env["VITE_APP_URL"] as string | undefined)
      : "";
  if (viteOrigin) return viteOrigin;

  if (typeof process !== "undefined" && process.env) {
    const serverOrigin = normalizeOrigin(
      process.env["APP_URL"] || process.env["VITE_APP_URL"],
    );
    if (serverOrigin) return serverOrigin;
  }

  return SITE_CANONICAL_ORIGIN;
}

/**
 * Builds an absolute canonical URL for a given route pathname (e.g. "/", "/about", "/legal/terms").
 */
export function buildCanonicalUrl(pathname = "/"): string {
  const base = getCanonicalOrigin();
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${base}${normalizedPath}`;
}

/**
 * Resolves the safe runtime redirect URL for Supabase Auth callbacks
 * (OAuth login, email confirmation, password recovery).
 *
 * Uses the active browser origin when available so localhost, Netlify preview URLs,
 * and the future https://rovvela.com domain all work seamlessly without redirecting
 * preview sessions to an unconnected domain.
 */
export function getAuthRedirectUrl(pathname = "/login"): string | undefined {
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (typeof window !== "undefined" && window.location?.origin) {
    const browserOrigin = normalizeOrigin(window.location.origin);
    if (browserOrigin) {
      return `${browserOrigin}${normalizedPath}`;
    }
  }
  return buildCanonicalUrl(normalizedPath);
}
