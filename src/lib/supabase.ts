import { createClient, type Session, type SupabaseClient, type User as SupaUser } from "@supabase/supabase-js";
import { getAuthRedirectUrl } from "./site-config";

export type SelfRegistrableRole = "traveler" | "host";

export interface SupabaseAuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
  requestedRole?: SelfRegistrableRole;
}

export type OAuthProviderId = "google" | "apple" | "facebook";

const PENDING_OAUTH_ROLE_KEY = "rovvela_pending_oauth_role";

export function sanitizeRegistrableRole(role?: string | null): SelfRegistrableRole {
  return role === "host" ? "host" : "traveler";
}

export function savePendingOAuthRole(role?: SelfRegistrableRole | null): void {
  if (typeof window === "undefined") return;
  try {
    if (role === "host") {
      window.sessionStorage.setItem(PENDING_OAUTH_ROLE_KEY, "host");
    } else {
      window.sessionStorage.removeItem(PENDING_OAUTH_ROLE_KEY);
    }
  } catch {
    // ignore storage errors in private browsing
  }
}

export function consumePendingOAuthRole(): SelfRegistrableRole | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_OAUTH_ROLE_KEY);
    window.sessionStorage.removeItem(PENDING_OAUTH_ROLE_KEY);
    return raw === "host" ? "host" : null;
  } catch {
    return null;
  }
}

export interface AuthProviderAvailability {
  email: boolean;
  google: boolean;
  apple: boolean;
  facebook: boolean;
  loaded: boolean;
}

interface PublicRuntimeSupabaseConfig {
  supabaseUrl?: string;
  supabasePublishableKey?: string;
}

export type SupabaseKeyFormat =
  | "publishable"
  | "legacy_jwt"
  | "other"
  | "missing"
  | "rejected_secret";

export type SupabaseErrorCategory =
  | "not_configured"
  | "invalid_url_path"
  | "invalid_api_key"
  | "timeout"
  | "offline"
  | "server_unreachable"
  | "auth"
  | "rls"
  | "rate_limit"
  | "unknown";

export interface NormalizedSupabaseUrlResult {
  url: string;
  valid: boolean;
  hadPathStripped: boolean;
  issue: "missing_url" | "stale_lovable_url" | "invalid_protocol" | "invalid_url" | null;
}

export interface NormalizedSupabaseKeyResult {
  key: string;
  valid: boolean;
  format: SupabaseKeyFormat;
  issue: "missing_key" | "secret_key_in_browser" | "invalid_key" | null;
}

export interface SupabaseDiagnosticError {
  category: SupabaseErrorCategory;
  message: string;
  context: string;
  at: string;
}

export interface SupabaseDiagnosticsSnapshot {
  configured: boolean;
  source: "runtime" | "build" | "none";
  urlOrigin: string | null;
  urlHadPathStripped: boolean;
  urlIssue: NormalizedSupabaseUrlResult["issue"];
  keyFormat: SupabaseKeyFormat;
  keyIssue: NormalizedSupabaseKeyResult["issue"];
  staticSpaMode: boolean;
  authRedirectUrl: string;
  lastError: SupabaseDiagnosticError | null;
}

export interface SupabaseEndpointProbe {
  ok: boolean;
  status: number | null;
  category?: SupabaseErrorCategory;
  error?: string;
}

export interface SupabaseHealthCheckResult {
  ok: boolean;
  configured: boolean;
  urlOrigin: string | null;
  authEndpoint: SupabaseEndpointProbe;
  restEndpoint: SupabaseEndpointProbe;
  checkedAt: string;
  diagnostics: SupabaseDiagnosticsSnapshot;
}

declare global {
  interface Window {
    __ROVVELA_PUBLIC_CONFIG__?: PublicRuntimeSupabaseConfig;
    __ROVVELA_SUPABASE_DIAG__?: {
      getStatus: () => SupabaseDiagnosticsSnapshot;
      checkHealth: () => Promise<SupabaseHealthCheckResult>;
    };
  }
}

const SUPABASE_FETCH_TIMEOUT_MS = 20_000;
const SUPABASE_PROBE_TIMEOUT_MS = 10_000;

function stripWrappingQuotesAndNoise(raw: string | undefined): string {
  return String(raw ?? "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .replace(/^['"`]+|['"`]+$/g, "")
    .trim();
}

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "::1" ||
    lower === "[::1]" ||
    lower === "0.0.0.0" ||
    lower.endsWith(".localhost")
  );
}

/**
 * Strictly normalizes a Supabase project URL to its base origin (e.g. https://<ref>.supabase.co).
 * Automatically strips accidental API suffixes (/rest/v1, /auth/v1, /storage/v1), quotes, and whitespace
 * to prevent Kong Gateway "Invalid path specified in request URL" failures.
 */
export function normalizePublicSupabaseUrl(raw: string | undefined): NormalizedSupabaseUrlResult {
  const cleaned = stripWrappingQuotesAndNoise(raw);
  if (!cleaned) {
    return { url: "", valid: false, hadPathStripped: false, issue: "missing_url" };
  }
  if (/\.lovable\.cloud(?:\/|$)/i.test(cleaned)) {
    return { url: "", valid: false, hadPathStripped: false, issue: "stale_lovable_url" };
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { url: "", valid: false, hadPathStripped: false, issue: "invalid_protocol" };
    }
    if (!parsed.hostname) {
      return { url: "", valid: false, hadPathStripped: false, issue: "invalid_url" };
    }
    if (parsed.protocol === "http:" && !isLocalHostname(parsed.hostname)) {
      return { url: "", valid: false, hadPathStripped: false, issue: "invalid_protocol" };
    }
    if (/\.lovable\.cloud$/i.test(parsed.hostname)) {
      return { url: "", valid: false, hadPathStripped: false, issue: "stale_lovable_url" };
    }
    const hadPathStripped =
      (parsed.pathname !== "" && parsed.pathname !== "/") ||
      Boolean(parsed.search) ||
      Boolean(parsed.hash);
    return {
      url: parsed.origin,
      valid: true,
      hadPathStripped,
      issue: null,
    };
  } catch {
    return { url: "", valid: false, hadPathStripped: false, issue: "invalid_url" };
  }
}

/**
 * Strictly normalizes a browser-safe Supabase public key (publishable or legacy anon JWT).
 * Rejects secret keys (sb_secret_*) so they can never be used in browser requests.
 */
export function normalizePublicSupabaseKey(raw: string | undefined): NormalizedSupabaseKeyResult {
  const cleaned = stripWrappingQuotesAndNoise(raw);
  if (!cleaned) {
    return { key: "", valid: false, format: "missing", issue: "missing_key" };
  }
  if (/^sb_secret_/i.test(cleaned)) {
    return { key: "", valid: false, format: "rejected_secret", issue: "secret_key_in_browser" };
  }
  if (/\s/.test(cleaned) || cleaned.length < 16) {
    return { key: "", valid: false, format: "other", issue: "invalid_key" };
  }
  if (/^sb_publishable_/i.test(cleaned)) {
    return { key: cleaned, valid: true, format: "publishable", issue: null };
  }
  if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(cleaned)) {
    return { key: cleaned, valid: true, format: "legacy_jwt", issue: null };
  }
  return { key: cleaned, valid: true, format: "other", issue: null };
}

// Dot notation ensures Vite statically replaces these env vars at build time.
const IS_STATIC_SPA = import.meta.env.VITE_STATIC_SPA === "true";
const RAW_BUILD_SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? "";
const RAW_BUILD_SUPABASE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";

const BUILD_URL_INFO = normalizePublicSupabaseUrl(RAW_BUILD_SUPABASE_URL);
const BUILD_KEY_INFO = normalizePublicSupabaseKey(RAW_BUILD_SUPABASE_KEY);

let runtimeSupabaseConfig: PublicRuntimeSupabaseConfig | null = null;
let runtimeFetchPromise: Promise<void> | null = null;
let browserClient: SupabaseClient | null = null;
let browserClientCacheKey = "";
let cachedProviderAvailability: AuthProviderAvailability | null = null;
let cachedProviderAvailabilityAt = 0;
let providerFetchPromise: Promise<AuthProviderAvailability> | null = null;
let lastDiagnosticError: SupabaseDiagnosticError | null = null;
const PROVIDER_AVAILABILITY_TTL_MS = 30_000;

export function clearAuthProviderAvailabilityCache(): void {
  cachedProviderAvailability = null;
  cachedProviderAvailabilityAt = 0;
}

interface ResolvedPublicSupabaseConfig {
  url: string;
  key: string;
  source: "runtime" | "build" | "none";
  urlInfo: NormalizedSupabaseUrlResult;
  keyInfo: NormalizedSupabaseKeyResult;
}

function resolvePublicSupabaseConfig(): ResolvedPublicSupabaseConfig {
  const winCfg =
    typeof window !== "undefined" ? window.__ROVVELA_PUBLIC_CONFIG__ : undefined;
  const runtimeRawUrl = runtimeSupabaseConfig?.supabaseUrl ?? winCfg?.supabaseUrl;
  const runtimeRawKey =
    runtimeSupabaseConfig?.supabasePublishableKey ?? winCfg?.supabasePublishableKey;

  if (runtimeRawUrl || runtimeRawKey) {
    const runtimeUrlInfo = normalizePublicSupabaseUrl(runtimeRawUrl);
    const runtimeKeyInfo = normalizePublicSupabaseKey(runtimeRawKey);
    if (runtimeUrlInfo.valid && runtimeKeyInfo.valid) {
      return {
        url: runtimeUrlInfo.url,
        key: runtimeKeyInfo.key,
        source: "runtime",
        urlInfo: runtimeUrlInfo,
        keyInfo: runtimeKeyInfo,
      };
    }
  }

  if (BUILD_URL_INFO.valid && BUILD_KEY_INFO.valid) {
    return {
      url: BUILD_URL_INFO.url,
      key: BUILD_KEY_INFO.key,
      source: "build",
      urlInfo: BUILD_URL_INFO,
      keyInfo: BUILD_KEY_INFO,
    };
  }

  return {
    url: "",
    key: "",
    source: "none",
    urlInfo: BUILD_URL_INFO,
    keyInfo: BUILD_KEY_INFO,
  };
}

export async function ensurePublicSupabaseConfigLoaded(): Promise<boolean> {
  if (isSupabaseConfigured()) return true;
  if (
    typeof window === "undefined" ||
    import.meta.env.MODE === "test" ||
    IS_STATIC_SPA
  ) {
    return false;
  }
  if (!runtimeFetchPromise) {
    runtimeFetchPromise = fetch("/api/public-config", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const ct = res.headers.get("content-type") ?? "";
        if (!ct.includes("application/json")) return;
        const data = (await res.json()) as PublicRuntimeSupabaseConfig;
        const normUrl = normalizePublicSupabaseUrl(data?.supabaseUrl);
        const normKey = normalizePublicSupabaseKey(data?.supabasePublishableKey);
        if (normUrl.valid && normKey.valid) {
          runtimeSupabaseConfig = {
            supabaseUrl: normUrl.url,
            supabasePublishableKey: normKey.key,
          };
          if (typeof window !== "undefined") {
            window.__ROVVELA_PUBLIC_CONFIG__ = runtimeSupabaseConfig;
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        runtimeFetchPromise = null;
      });
  }
  await runtimeFetchPromise;
  return isSupabaseConfigured();
}

export function isSupabaseConfigured(): boolean {
  const { url, key } = resolvePublicSupabaseConfig();
  return Boolean(url && key);
}

export function getSupabaseUrl(): string {
  return resolvePublicSupabaseConfig().url;
}

function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function extractRawErrorMessage(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message || err.name;
  if (typeof err === "object" && err !== null) {
    const rec = err as Record<string, unknown>;
    for (const field of ["message", "error_description", "msg", "error", "details"]) {
      if (typeof rec[field] === "string" && rec[field]) {
        return rec[field] as string;
      }
    }
  }
  return "";
}

function extractHttpStatus(err: unknown): number | null {
  if (typeof err !== "object" || err === null) return null;
  const rec = err as Record<string, unknown>;
  const candidate = rec["status"] ?? rec["statusCode"];
  return typeof candidate === "number" && Number.isFinite(candidate) ? candidate : null;
}

export function classifySupabaseError(
  err: unknown,
  opts?: { isOffline?: boolean },
): { category: SupabaseErrorCategory; message: string; raw: string } {
  const raw = extractRawErrorMessage(err);
  const lower = raw.toLowerCase();
  const status = extractHttpStatus(err);
  const offline = opts?.isOffline ?? isBrowserOffline();

  if (
    lower.includes("invalid path specified in request url") ||
    lower.includes("no route matched with those values")
  ) {
    return {
      category: "invalid_url_path",
      raw,
      message:
        "Некоректний URL підключення Supabase (зайвий шлях на кшталт /rest/v1). Вкажіть базовий URL проєкту https://<project-ref>.supabase.co та перезберіть сайт.",
    };
  }

  if (
    lower.includes("supabase ще не підключено") ||
    lower.includes("supabase не налаштовано") ||
    lower.includes("missing_url") ||
    lower.includes("missing_key")
  ) {
    return {
      category: "not_configured",
      raw,
      message:
        "Supabase ще не підключено. Перевірте VITE_SUPABASE_URL та VITE_SUPABASE_PUBLISHABLE_KEY у змінних GitHub Actions і перезапустіть публікацію.",
    };
  }

  if (
    lower.includes("invalid api key") ||
    lower.includes("no api key found") ||
    lower.includes("apikey") ||
    lower.includes("invalid jwt") ||
    (status === 401 && lower.includes("jwt"))
  ) {
    return {
      category: "invalid_api_key",
      raw,
      message:
        "Невірний публічний ключ Supabase (VITE_SUPABASE_PUBLISHABLE_KEY). Перевірте значення ключа в налаштуваннях GitHub Variables.",
    };
  }

  const isAbortOrTimeout =
    (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) ||
    lower.includes("aborterror") ||
    lower.includes("timed out") ||
    lower.includes("timeout");
  if (isAbortOrTimeout) {
    return {
      category: "timeout",
      raw,
      message:
        "Сервер Supabase не відповів вчасно (таймаут запиту). Спробуйте повторити дію через кілька секунд.",
    };
  }

  const isTransportFailure =
    lower.includes("failed to fetch") ||
    lower.includes("load failed") ||
    lower.includes("networkerror") ||
    lower.includes("network request failed") ||
    lower.includes("err_name_not_resolved") ||
    lower.includes("fetch failed");

  if (isTransportFailure) {
    if (offline) {
      return {
        category: "offline",
        raw,
        message: "Відсутнє інтернет-з'єднання. Підключіться до мережі та спробуйте ще раз.",
      };
    }
    return {
      category: "server_unreachable",
      raw,
      message:
        "Не вдалося з'єднатися із сервером Supabase. Можливі причини: некоректний URL проєкту, обмеження CORS/браузера або призупинений проєкт Supabase.",
    };
  }

  if (lower.includes("rate limit") || lower.includes("too many requests") || status === 429) {
    return {
      category: "rate_limit",
      raw,
      message: "Забагато спроб. Зачекайте кілька хвилин і спробуйте знову.",
    };
  }

  if (lower.includes("row-level security") || lower.includes("permission denied")) {
    return {
      category: "rls",
      raw,
      message: "Недостатньо прав у Supabase (RLS) для виконання цієї дії.",
    };
  }

  return {
    category: "unknown",
    raw,
    message: raw || "Помилка з'єднання із Supabase. Спробуйте ще раз.",
  };
}

export function recordSupabaseDiagnosticError(context: string, err: unknown): void {
  const classified = classifySupabaseError(err);
  lastDiagnosticError = {
    category: classified.category,
    message: classified.raw || classified.message,
    context,
    at: new Date().toISOString(),
  };
}

export function clearSupabaseDiagnosticError(): void {
  lastDiagnosticError = null;
}

export function getSupabaseDiagnostics(): SupabaseDiagnosticsSnapshot {
  const resolved = resolvePublicSupabaseConfig();
  return {
    configured: Boolean(resolved.url && resolved.key),
    source: resolved.source,
    urlOrigin: resolved.url || null,
    urlHadPathStripped: resolved.urlInfo.hadPathStripped,
    urlIssue: resolved.urlInfo.issue,
    keyFormat: resolved.keyInfo.format,
    keyIssue: resolved.keyInfo.issue,
    staticSpaMode: IS_STATIC_SPA,
    authRedirectUrl: getAuthRedirectUrl("/auth/callback"),
    lastError: lastDiagnosticError ? { ...lastDiagnosticError } : null,
  };
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeoutMs: number,
): Promise<Response> {
  if (typeof AbortController === "undefined") {
    return fetch(input, init);
  }
  const controller = new AbortController();
  const upstreamSignal = init?.signal;
  let timedOut = false;

  const onUpstreamAbort = () => {
    controller.abort(upstreamSignal?.reason);
  };
  if (upstreamSignal) {
    if (upstreamSignal.aborted) {
      controller.abort(upstreamSignal.reason);
    } else {
      upstreamSignal.addEventListener("abort", onUpstreamAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("Supabase request timed out"));
  }, timeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error("Supabase request timed out");
      timeoutErr.name = "TimeoutError";
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (upstreamSignal) {
      upstreamSignal.removeEventListener("abort", onUpstreamAbort);
    }
  }
}

async function readErrorBodyText(res: Response): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const extracted = extractRawErrorMessage(parsed);
      return extracted || text.slice(0, 200);
    } catch {
      return text.slice(0, 200);
    }
  } catch {
    return `HTTP ${res.status}`;
  }
}

/**
 * Honest live diagnostic probe against Supabase Auth & PostgREST endpoints.
 * Never fabricates a healthy status and never exposes API keys.
 */
export async function checkSupabaseHealth(): Promise<SupabaseHealthCheckResult> {
  const checkedAt = new Date().toISOString();
  await ensurePublicSupabaseConfigLoaded();
  const resolved = resolvePublicSupabaseConfig();

  if (!resolved.url || !resolved.key) {
    const diagnostics = getSupabaseDiagnostics();
    return {
      ok: false,
      configured: false,
      urlOrigin: null,
      authEndpoint: {
        ok: false,
        status: null,
        category: "not_configured",
        error: "Supabase URL або ключ не задано.",
      },
      restEndpoint: {
        ok: false,
        status: null,
        category: "not_configured",
        error: "Supabase URL або ключ не задано.",
      },
      checkedAt,
      diagnostics,
    };
  }

  const probeEndpoint = async (endpointUrl: string, label: string): Promise<SupabaseEndpointProbe> => {
    try {
      const res = await fetchWithTimeout(
        endpointUrl,
        {
          headers: { apikey: resolved.key },
          cache: "no-store",
        },
        SUPABASE_PROBE_TIMEOUT_MS,
      );
      if (res.ok) {
        return { ok: true, status: res.status };
      }
      const bodyMsg = await readErrorBodyText(res);
      const classified = classifySupabaseError({ message: bodyMsg, status: res.status });
      recordSupabaseDiagnosticError(label, { message: bodyMsg, status: res.status });
      return {
        ok: false,
        status: res.status,
        category: classified.category,
        error: classified.message,
      };
    } catch (err) {
      const classified = classifySupabaseError(err);
      recordSupabaseDiagnosticError(label, err);
      return {
        ok: false,
        status: null,
        category: classified.category,
        error: classified.message,
      };
    }
  };

  const [authEndpoint, restEndpoint] = await Promise.all([
    probeEndpoint(`${resolved.url}/auth/v1/settings`, "health:auth"),
    probeEndpoint(`${resolved.url}/rest/v1/platform_settings?select=id&limit=1`, "health:rest"),
  ]);

  if (authEndpoint.ok && restEndpoint.ok) {
    clearSupabaseDiagnosticError();
  }

  return {
    ok: authEndpoint.ok && restEndpoint.ok,
    configured: true,
    urlOrigin: resolved.url,
    authEndpoint,
    restEndpoint,
    checkedAt,
    diagnostics: getSupabaseDiagnostics(),
  };
}

if (typeof window !== "undefined") {
  window.__ROVVELA_SUPABASE_DIAG__ = {
    getStatus: getSupabaseDiagnostics,
    checkHealth: checkSupabaseHealth,
  };
}

export function getSupabaseBrowserClient(): SupabaseClient | null {
  const { url, key } = resolvePublicSupabaseConfig();
  if (!url || !key) return null;
  const cacheKey = `${url}::${key.slice(0, 16)}`;
  if (!browserClient || browserClientCacheKey !== cacheKey) {
    browserClient = createClient(url, key, {
      auth: {
        persistSession: typeof window !== "undefined",
        autoRefreshToken: typeof window !== "undefined",
        detectSessionInUrl: typeof window !== "undefined",
        flowType: "pkce",
      },
      global: {
        fetch: (input, init) => fetchWithTimeout(input, init, SUPABASE_FETCH_TIMEOUT_MS),
      },
    });
    browserClientCacheKey = cacheKey;
  }
  return browserClient;
}

export function toAuthUser(user: SupaUser | null | undefined): SupabaseAuthUser | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;
  const givenName =
    (typeof meta["given_name"] === "string" && meta["given_name"].trim()) ||
    (typeof meta["first_name"] === "string" && meta["first_name"].trim()) ||
    "";
  const familyName =
    (typeof meta["family_name"] === "string" && meta["family_name"].trim()) ||
    (typeof meta["last_name"] === "string" && meta["last_name"].trim()) ||
    "";
  const combinedName = [givenName, familyName].filter(Boolean).join(" ").trim();

  const displayName =
    (typeof meta["full_name"] === "string" && meta["full_name"].trim()) ||
    (typeof meta["name"] === "string" && meta["name"].trim()) ||
    combinedName ||
    (user.email ? user.email.split("@")[0] ?? null : null);
  const photoURL =
    (typeof meta["avatar_url"] === "string" && meta["avatar_url"].trim()) ||
    (typeof meta["picture"] === "string" && meta["picture"].trim()) ||
    null;

  const requestedRole: SelfRegistrableRole =
    meta["requested_role"] === "host" ? "host" : "traveler";

  const primaryProvider = typeof appMeta["provider"] === "string" ? appMeta["provider"].toLowerCase() : "";
  const isOAuthProvider =
    primaryProvider === "google" ||
    primaryProvider === "apple" ||
    primaryProvider === "facebook";

  return {
    uid: user.id,
    email: user.email ?? null,
    emailVerified: Boolean(user.email_confirmed_at || user.confirmed_at || isOAuthProvider),
    displayName,
    photoURL,
    requestedRole,
  };
}

async function requireClient(): Promise<SupabaseClient> {
  let client = getSupabaseBrowserClient();
  if (!client) {
    await ensurePublicSupabaseConfigLoaded();
    client = getSupabaseBrowserClient();
  }
  if (!client) {
    const diag = getSupabaseDiagnostics();
    const detail =
      diag.keyIssue === "secret_key_in_browser"
        ? "Виявлено секретний ключ замість публічного VITE_SUPABASE_PUBLISHABLE_KEY."
        : diag.urlIssue === "invalid_url" || diag.urlIssue === "invalid_protocol"
          ? "Некоректний формат VITE_SUPABASE_URL (потрібен https://<project-ref>.supabase.co)."
          : "Додайте VITE_SUPABASE_URL та VITE_SUPABASE_PUBLISHABLE_KEY у змінні середовища.";
    const err = new Error(`Supabase ще не підключено. ${detail}`);
    recordSupabaseDiagnosticError("requireClient", err);
    throw err;
  }
  return client;
}

export function formatAuthError(err: unknown): string {
  const message = extractRawErrorMessage(err);
  const lower = message.toLowerCase();

  if (lower.includes("invalid login credentials")) {
    return "Невірна електронна пошта або пароль.";
  }
  if (lower.includes("email not confirmed")) {
    return "Електронну пошту ще не підтверджено. Перевірте лист у поштовій скриньці.";
  }
  if (lower.includes("user already registered") || lower.includes("already been registered")) {
    return "Обліковий запис із такою електронною поштою вже існує. Спробуйте увійти.";
  }
  if (lower.includes("password should be at least") || lower.includes("weak password")) {
    return "Пароль має містити щонайменше 8 символів.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Забагато спроб. Зачекайте кілька хвилин і спробуйте знову.";
  }
  if (lower.includes("provider is not enabled") || lower.includes("unsupported provider")) {
    return "Обраний спосіб входу ще не активовано у налаштуваннях Supabase Authentication (перевірте Client ID / Secret та збережіть провайдер).";
  }
  if (lower.includes("redirect_uri_mismatch")) {
    return "Невірний Redirect URI в налаштуваннях OAuth-провайдера. Перевірте callback URL Supabase Auth.";
  }
  if (lower.includes("invalid_client") || lower.includes("unauthorized_client")) {
    return "Помилка OAuth Client ID або Client Secret у налаштуваннях Supabase Authentication.";
  }
  if (lower.includes("identity_already_exists") || lower.includes("account_exists_with_different_credential")) {
    return "Обліковий запис із цією поштою вже існує. Увійдіть попереднім способом.";
  }
  if (lower.includes("access_denied") || lower.includes("cancel")) {
    return "Авторизацію скасовано користувачем.";
  }
  if (lower.includes("otp_expired") || lower.includes("invalid or has expired")) {
    return "Посилання для підтвердження недійсне або його термін дії минув. Надішліть лист повторно.";
  }

  const classified = classifySupabaseError(err);
  if (
    classified.category === "invalid_url_path" ||
    classified.category === "invalid_api_key" ||
    classified.category === "timeout" ||
    classified.category === "offline" ||
    classified.category === "server_unreachable" ||
    classified.category === "not_configured"
  ) {
    recordSupabaseDiagnosticError("auth", err);
    return classified.message;
  }

  return message || "Помилка авторизації. Спробуйте ще раз.";
}

/**
 * Queries Supabase Auth public /auth/v1/settings endpoint to detect which OAuth providers
 * are enabled and configured in the connected Supabase project.
 */
export async function fetchAuthProviderAvailability(
  forceRefresh = false,
): Promise<AuthProviderAvailability> {
  const cacheFresh =
    Boolean(cachedProviderAvailability) &&
    Date.now() - cachedProviderAvailabilityAt < PROVIDER_AVAILABILITY_TTL_MS;
  if (!forceRefresh && cacheFresh && cachedProviderAvailability) {
    return cachedProviderAvailability;
  }
  const fallback: AuthProviderAvailability = {
    email: true,
    google: false,
    apple: false,
    facebook: false,
    loaded: false,
  };
  if (typeof window === "undefined") {
    return fallback;
  }
  if (import.meta.env.MODE === "test" && !forceRefresh) {
    return fallback;
  }
  await ensurePublicSupabaseConfigLoaded();
  const { url, key } = resolvePublicSupabaseConfig();
  if (!url || !key) {
    return fallback;
  }
  if (!providerFetchPromise || forceRefresh) {
    providerFetchPromise = fetchWithTimeout(
      `${url}/auth/v1/settings`,
      {
        headers: { apikey: key },
        cache: "no-store",
      },
      SUPABASE_PROBE_TIMEOUT_MS,
    )
      .then(async (res) => {
        if (!res.ok) {
          const bodyMsg = await readErrorBodyText(res);
          recordSupabaseDiagnosticError("auth:settings", { message: bodyMsg, status: res.status });
          return fallback;
        }
        const data = (await res.json()) as { external?: Record<string, unknown> };
        const ext = data?.external ?? {};
        const result: AuthProviderAvailability = {
          email: ext["email"] !== false,
          google: ext["google"] === true,
          apple: ext["apple"] === true,
          facebook: ext["facebook"] === true,
          loaded: true,
        };
        cachedProviderAvailability = result;
        cachedProviderAvailabilityAt = Date.now();
        return result;
      })
      .catch((err) => {
        recordSupabaseDiagnosticError("auth:settings", err);
        return fallback;
      })
      .finally(() => {
        providerFetchPromise = null;
      });
  }
  return providerFetchPromise;
}

/**
 * Reads and clears any OAuth / email callback error returned in URL query or hash.
 */
export function consumeUrlAuthFeedback(): { errorMessage: string | null; isRecovery: boolean } {
  if (typeof window === "undefined") {
    return { errorMessage: null, isRecovery: false };
  }
  const searchParams = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(hashRaw);

  const errCode = searchParams.get("error") || hashParams.get("error") || "";
  const errDesc =
    searchParams.get("error_description") || hashParams.get("error_description") || "";
  const isRecovery =
    searchParams.get("type") === "recovery" || hashParams.get("type") === "recovery";

  if (errCode || errDesc) {
    searchParams.delete("error");
    searchParams.delete("error_code");
    searchParams.delete("error_description");
    const nextSearch = searchParams.toString();
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`;
    window.history.replaceState({}, "", cleanUrl);
    return {
      errorMessage: formatAuthError(new Error(errDesc || errCode)),
      isRecovery,
    };
  }
  return { errorMessage: null, isRecovery };
}

export interface AuthCallbackResult {
  ok: boolean;
  user: SupabaseAuthUser | null;
  isRecovery: boolean;
  errorMessage: string | null;
}

/**
 * Completes an incoming Supabase Auth redirect on /auth/callback (or /login):
 * - OAuth PKCE (?code=...)
 * - Email confirmation / password recovery token_hash (?token_hash=...&type=...)
 * - Implicit hash tokens (#access_token=...)
 * - Error reporting (?error=... / #error=...)
 */
export async function completeAuthCallback(): Promise<AuthCallbackResult> {
  if (typeof window === "undefined") {
    return { ok: false, user: null, isRecovery: false, errorMessage: null };
  }

  const feedback = consumeUrlAuthFeedback();
  if (feedback.errorMessage) {
    return {
      ok: false,
      user: null,
      isRecovery: feedback.isRecovery,
      errorMessage: feedback.errorMessage,
    };
  }

  await ensurePublicSupabaseConfigLoaded();
  const client = getSupabaseBrowserClient();
  if (!client) {
    return {
      ok: false,
      user: null,
      isRecovery: feedback.isRecovery,
      errorMessage:
        "Supabase ще не підключено. Перевірте VITE_SUPABASE_URL та VITE_SUPABASE_PUBLISHABLE_KEY.",
    };
  }

  const searchParams = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(hashRaw);

  const isRecovery =
    feedback.isRecovery ||
    searchParams.get("type") === "recovery" ||
    hashParams.get("type") === "recovery";

  const tokenHash = searchParams.get("token_hash");
  const otpType = searchParams.get("type");
  const code = searchParams.get("code");

  const stripAuthParamsFromUrl = () => {
    const clean = new URLSearchParams(window.location.search);
    clean.delete("code");
    clean.delete("token_hash");
    clean.delete("type");
    clean.delete("error");
    clean.delete("error_code");
    clean.delete("error_description");
    const nextSearch = clean.toString();
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`;
    window.history.replaceState({}, "", cleanUrl);
  };

  try {
    // 1. Token hash verification (email confirmation / recovery / magiclink templates)
    if (
      tokenHash &&
      (otpType === "signup" ||
        otpType === "email" ||
        otpType === "recovery" ||
        otpType === "invite" ||
        otpType === "magiclink")
    ) {
      stripAuthParamsFromUrl();
      const { data, error } = await client.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType,
      });
      if (error) {
        return {
          ok: false,
          user: null,
          isRecovery,
          errorMessage: formatAuthError(error),
        };
      }
      return {
        ok: Boolean(data.session || data.user),
        user: toAuthUser(data.session?.user ?? data.user),
        isRecovery,
        errorMessage: null,
      };
    }

    // 2. Check whether detectSessionInUrl already restored the session (PKCE or hash tokens)
    const initial = await client.auth.getSession();
    if (initial.data.session?.user) {
      stripAuthParamsFromUrl();
      return {
        ok: true,
        user: toAuthUser(initial.data.session.user),
        isRecovery,
        errorMessage: null,
      };
    }

    // 3. Explicit PKCE code exchange if detectSessionInUrl did not exchange it yet
    if (code) {
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (data.session?.user) {
        stripAuthParamsFromUrl();
        return {
          ok: true,
          user: toAuthUser(data.session.user),
          isRecovery,
          errorMessage: null,
        };
      }
      // Re-check session once in case Supabase client completed the same PKCE exchange concurrently
      const retry = await client.auth.getSession();
      if (retry.data.session?.user) {
        stripAuthParamsFromUrl();
        return {
          ok: true,
          user: toAuthUser(retry.data.session.user),
          isRecovery,
          errorMessage: null,
        };
      }
      stripAuthParamsFromUrl();
      return {
        ok: false,
        user: null,
        isRecovery,
        errorMessage: formatAuthError(
          error ?? new Error("Не вдалося завершити вхід. Спробуйте увійти ще раз."),
        ),
      };
    }

    // 4. Fallback refresh for hash-based tokens (#access_token=...)
    if (hashParams.get("access_token") && hashParams.get("refresh_token")) {
      const { data, error } = await client.auth.setSession({
        access_token: hashParams.get("access_token") ?? "",
        refresh_token: hashParams.get("refresh_token") ?? "",
      });
      stripAuthParamsFromUrl();
      if (error || !data.session?.user) {
        return {
          ok: false,
          user: null,
          isRecovery,
          errorMessage: formatAuthError(error ?? new Error("Сесію не відновлено.")),
        };
      }
      return {
        ok: true,
        user: toAuthUser(data.session.user),
        isRecovery,
        errorMessage: null,
      };
    }

    // 5. Final check via getUser()
    const { data: userRes } = await client.auth.getUser();
    if (userRes.user) {
      return {
        ok: true,
        user: toAuthUser(userRes.user),
        isRecovery,
        errorMessage: null,
      };
    }

    return {
      ok: false,
      user: null,
      isRecovery,
      errorMessage: null,
    };
  } catch (err) {
    return {
      ok: false,
      user: null,
      isRecovery,
      errorMessage: formatAuthError(err),
    };
  }
}

function buildProviderNotEnabledMessage(provider: OAuthProviderId): string {
  if (provider === "google") {
    return "Вхід через Google ще не активовано в підключеному проєкті Supabase (Authentication → Sign In / Providers → Google: увімкніть провайдер, вкажіть Client ID і Client Secret та натисніть Save).";
  }
  if (provider === "apple") {
    return "Вхід через Apple ще не активовано в підключеному проєкті Supabase (Authentication → Sign In / Providers → Apple: увімкніть провайдер, вкажіть Services ID і Secret Key та натисніть Save).";
  }
  return "Вхід через Facebook ще не активовано в підключеному проєкті Supabase (Authentication → Sign In / Providers → Facebook: увімкніть провайдер, вкажіть App ID і App Secret та натисніть Save).";
}

export async function signInWithOAuthProvider(
  provider: OAuthProviderId,
  options?: { requestedRole?: SelfRegistrableRole },
): Promise<void> {
  const client = await requireClient();
  // Always perform a fresh live check against Supabase /auth/v1/settings (no stale cache)
  // so enabling a provider in Supabase works immediately without reloading the page.
  const availability = await fetchAuthProviderAvailability(true);
  if (availability.loaded && !availability[provider]) {
    throw new Error(buildProviderNotEnabledMessage(provider));
  }

  savePendingOAuthRole(
    options?.requestedRole ? sanitizeRegistrableRole(options.requestedRole) : null,
  );
  const redirectTo = getAuthRedirectUrl("/auth/callback");
  const providerOptions =
    provider === "google"
      ? { queryParams: { access_type: "offline", prompt: "select_account" } }
      : provider === "apple"
        ? { scopes: "name email" }
        : { scopes: "email,public_profile" };

  const { error } = await client.auth.signInWithOAuth({
    provider,
    options: {
      ...(redirectTo ? { redirectTo } : {}),
      ...providerOptions,
    },
  });
  if (error) {
    savePendingOAuthRole(null);
    throw new Error(formatAuthError(error));
  }
}

export async function signInWithGoogle(options?: {
  requestedRole?: SelfRegistrableRole;
}): Promise<void> {
  await signInWithOAuthProvider("google", options);
}

export async function signInWithApple(options?: {
  requestedRole?: SelfRegistrableRole;
}): Promise<void> {
  await signInWithOAuthProvider("apple", options);
}

export async function signInWithFacebook(options?: {
  requestedRole?: SelfRegistrableRole;
}): Promise<void> {
  await signInWithOAuthProvider("facebook", options);
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string,
  requestedRole: SelfRegistrableRole = "traveler",
): Promise<{ user: SupabaseAuthUser | null; verificationSent: boolean }> {
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  const safeRole = sanitizeRegistrableRole(requestedRole);
  if (cleanName.length < 2) {
    throw new Error("Вкажіть ім'я та прізвище (щонайменше 2 символи).");
  }
  if (password.length < 8) {
    throw new Error("Пароль має містити щонайменше 8 символів.");
  }
  const client = await requireClient();
  const emailRedirectTo = getAuthRedirectUrl("/auth/callback");

  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: { full_name: cleanName, requested_role: safeRole },
      ...(emailRedirectTo ? { emailRedirectTo } : {}),
    },
  });
  if (error) {
    throw new Error(formatAuthError(error));
  }
  const mapped = toAuthUser(data.user);
  return {
    user: mapped,
    verificationSent: Boolean(data.user && !mapped?.emailVerified),
  };
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<SupabaseAuthUser | null> {
  const client = await requireClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) {
    throw new Error(formatAuthError(error));
  }
  return toAuthUser(data.user);
}

export async function resendVerificationEmail(email?: string): Promise<boolean> {
  const client = await requireClient();
  const { data: userRes } = await client.auth.getUser();
  const targetEmail = (email ?? userRes.user?.email ?? "").trim();
  if (!targetEmail) {
    throw new Error("Спочатку увійдіть у свій обліковий запис.");
  }
  if (userRes.user?.email_confirmed_at) {
    return false;
  }
  const emailRedirectTo = getAuthRedirectUrl("/auth/callback");
  const { error } = await client.auth.resend({
    type: "signup",
    email: targetEmail,
    options: emailRedirectTo ? { emailRedirectTo } : {},
  });
  if (error) {
    throw new Error(formatAuthError(error));
  }
  return true;
}

export async function sendPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error("Введіть електронну пошту.");
  }
  const client = await requireClient();
  const redirectTo = getAuthRedirectUrl("/auth/callback?type=recovery");
  const { error } = await client.auth.resetPasswordForEmail(
    cleanEmail,
    redirectTo ? { redirectTo } : undefined,
  );
  if (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function updateUserPassword(newPassword: string): Promise<void> {
  if (newPassword.length < 8) {
    throw new Error("Новий пароль має містити щонайменше 8 символів.");
  }
  const client = await requireClient();
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function reloadCurrentUser(): Promise<SupabaseAuthUser | null> {
  const client = getSupabaseBrowserClient();
  if (!client) return null;
  await client.auth.refreshSession().catch(() => {});
  const { data, error } = await client.auth.getUser();
  if (error) return null;
  return toAuthUser(data.user);
}

export async function getAccessToken(): Promise<string | null> {
  const client = getSupabaseBrowserClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function getCurrentAuthUser(): Promise<SupabaseAuthUser | null> {
  const client = getSupabaseBrowserClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return toAuthUser(data.session?.user);
}

export function subscribeAuthState(
  callback: (user: SupabaseAuthUser | null, session: Session | null, event?: string) => void,
): () => void {
  let disposed = false;
  let unsubscribeInner: (() => void) | null = null;

  const attach = (client: SupabaseClient) => {
    if (disposed) return;

    // Also support token_hash confirmation/recovery links on non-callback routes (e.g. /login)
    if (
      typeof window !== "undefined" &&
      window.location.search &&
      !window.location.pathname.endsWith("/auth/callback")
    ) {
      const params = new URLSearchParams(window.location.search);
      const tokenHash = params.get("token_hash");
      const otpType = params.get("type");
      if (
        tokenHash &&
        (otpType === "signup" ||
          otpType === "email" ||
          otpType === "recovery" ||
          otpType === "invite" ||
          otpType === "magiclink")
      ) {
        params.delete("token_hash");
        params.delete("type");
        const nextSearch = params.toString();
        const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
        window.history.replaceState({}, "", cleanUrl);
        void client.auth.verifyOtp({ token_hash: tokenHash, type: otpType });
      }
    }

    void client.auth.getSession().then(({ data }) => {
      if (!disposed) {
        callback(toAuthUser(data.session?.user), data.session ?? null, "INITIAL_SESSION");
      }
    });
    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if (!disposed) {
        callback(toAuthUser(session?.user), session ?? null, event);
      }
    });
    unsubscribeInner = () => sub.subscription.unsubscribe();
  };

  const client = getSupabaseBrowserClient();
  if (client) {
    attach(client);
  } else if (typeof window !== "undefined" && import.meta.env.MODE !== "test") {
    void ensurePublicSupabaseConfigLoaded().then((ready) => {
      if (disposed) return;
      const hydratedClient = ready ? getSupabaseBrowserClient() : null;
      if (hydratedClient) {
        attach(hydratedClient);
      } else {
        callback(null, null, "UNCONFIGURED");
      }
    });
  } else {
    queueMicrotask(() => {
      if (!disposed) callback(null, null, "UNCONFIGURED");
    });
  }

  return () => {
    disposed = true;
    unsubscribeInner?.();
  };
}

export async function logOut(): Promise<void> {
  const client = getSupabaseBrowserClient();
  if (!client) return;
  await client.auth.signOut();
}
