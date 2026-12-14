/**
 * Centralized public brand, canonical domain, auth redirect, and email configuration
 * for ROVVELA NEXT.
 *
 * Technical compatibility keys (storage keys, API headers, Realtime channels, SQL schema)
 * intentionally remain separate and unchanged.
 */

export const SITE_BRAND = "ROVVELA";
export const SITE_CANONICAL_ORIGIN = "https://rovvela.com";
export const SITE_PRODUCTION_AUTH_ORIGIN = "https://rovvela-aistudio.netlify.app";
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

export function isLocalOrigin(origin: string): boolean {
  try {
    const { hostname } = new URL(origin);
    const lower = hostname.toLowerCase();
    return (
      lower === "localhost" ||
      lower === "127.0.0.1" ||
      lower === "::1" ||
      lower === "[::1]" ||
      lower === "0.0.0.0" ||
      lower.endsWith(".localhost")
    );
  } catch {
    return false;
  }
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

export interface ResolveAuthOriginOptions {
  browserOrigin?: string;
  configuredOrigin?: string;
  isProd?: boolean;
}

/**
 * Resolves the origin for Supabase Auth callbacks (email verification, OAuth, password recovery).
 *
 * - On any live HTTPS deployment (e.g. https://rovvela-aistudio.netlify.app or https://rovvela.com),
 *   uses the active browser origin.
 * - During local development (non-production builds on localhost / 127.0.0.1), preserves localhost.
 * - In production builds, strictly forbids localhost/127.0.0.1 and falls back to a configured
 *   non-local origin or https://rovvela-aistudio.netlify.app.
 */
export function resolveAuthOrigin(options?: ResolveAuthOriginOptions): string {
  const isProd =
    options?.isProd ??
    Boolean(
      typeof import.meta !== "undefined" &&
        import.meta.env?.PROD &&
        import.meta.env?.MODE !== "test",
    );

  const browserOrigin = normalizeOrigin(
    options?.browserOrigin !== undefined
      ? options.browserOrigin
      : typeof window !== "undefined"
        ? window.location?.origin
        : undefined,
  );

  if (browserOrigin) {
    if (!isLocalOrigin(browserOrigin)) {
      return browserOrigin;
    }
    if (!isProd) {
      return browserOrigin;
    }
  }

  const configuredOrigin =
    options?.configuredOrigin !== undefined
      ? normalizeOrigin(options.configuredOrigin)
      : normalizeOrigin(
          typeof import.meta !== "undefined" && import.meta.env
            ? (import.meta.env["VITE_APP_URL"] as string | undefined)
            : undefined,
        ) ||
        normalizeOrigin(
          typeof process !== "undefined" && process.env
            ? process.env["APP_URL"] || process.env["VITE_APP_URL"]
            : undefined,
        );

  if (configuredOrigin && !isLocalOrigin(configuredOrigin)) {
    return configuredOrigin;
  }

  return SITE_PRODUCTION_AUTH_ORIGIN;
}

/**
 * Returns the normalized Vite base path prefix without a trailing slash:
 * - "" for root deployments ("/")
 * - "/repo-name" for subpath deployments (e.g. GitHub Pages "/repo-name/")
 */
export function getAppBasePath(rawBase?: string): string {
  const source =
    rawBase !== undefined
      ? rawBase
      : typeof import.meta !== "undefined" && import.meta.env
        ? String(import.meta.env.BASE_URL ?? "/")
        : "/";
  const trimmed = source.trim();
  if (!trimmed || trimmed === "/") return "";
  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeading.replace(/\/+$/, "");
}

/**
 * Resolves a public/ static asset path relative to the active Vite base path
 * (e.g. "data/ua-settlements.json" -> "/data/ua-settlements.json" or "/repo/data/ua-settlements.json").
 */
export function resolvePublicAssetUrl(assetPath: string, rawBase?: string): string {
  const cleanAsset = assetPath.replace(/^\/+/, "");
  const basePrefix = getAppBasePath(rawBase);
  return `${basePrefix}/${cleanAsset}`;
}

/**
 * Resolves the safe runtime redirect URL for Supabase Auth callbacks
 * (OAuth login, email confirmation, password recovery), preserving subpath base if deployed on GitHub Pages.
 */
export function getAuthRedirectUrl(pathname = "/login"): string {
  const basePrefix = getAppBasePath();
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${resolveAuthOrigin()}${basePrefix}${normalizedPath}`;
}
