import { createClient, type Session, type SupabaseClient, type User as SupaUser } from "@supabase/supabase-js";
import { getAuthRedirectUrl } from "./site-config";

export interface SupabaseAuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
}

export type OAuthProviderId = "google" | "apple" | "facebook";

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

declare global {
  interface Window {
    __ROVVELA_PUBLIC_CONFIG__?: PublicRuntimeSupabaseConfig;
  }
}

const BUILD_SUPABASE_URL = String(import.meta.env["VITE_SUPABASE_URL"] ?? "")
  .trim()
  .replace(/\/+$/, "");
const BUILD_SUPABASE_PUBLISHABLE_KEY = String(
  import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ??
    import.meta.env["VITE_SUPABASE_ANON_KEY"] ??
    "",
).trim();

let runtimeSupabaseConfig: PublicRuntimeSupabaseConfig | null = null;
let runtimeFetchPromise: Promise<void> | null = null;
let browserClient: SupabaseClient | null = null;
let browserClientCacheKey = "";
let cachedProviderAvailability: AuthProviderAvailability | null = null;
let providerFetchPromise: Promise<AuthProviderAvailability> | null = null;

function isValidPublicSupabaseUrl(url: string): boolean {
  return Boolean(
    url &&
      /^https?:\/\/[^/\s]+/i.test(url) &&
      !/\.lovable\.cloud(?:\/|$)/i.test(url),
  );
}

function resolvePublicSupabaseConfig(): { url: string; key: string } {
  const winCfg =
    typeof window !== "undefined" ? window.__ROVVELA_PUBLIC_CONFIG__ : undefined;
  const runtimeUrl = String(
    runtimeSupabaseConfig?.supabaseUrl ?? winCfg?.supabaseUrl ?? "",
  )
    .trim()
    .replace(/\/+$/, "");
  const runtimeKey = String(
    runtimeSupabaseConfig?.supabasePublishableKey ?? winCfg?.supabasePublishableKey ?? "",
  ).trim();

  // Prefer runtime SSR/API config if valid, then Vite build-time env vars
  if (isValidPublicSupabaseUrl(runtimeUrl) && runtimeKey) {
    return { url: runtimeUrl, key: runtimeKey };
  }
  if (isValidPublicSupabaseUrl(BUILD_SUPABASE_URL) && BUILD_SUPABASE_PUBLISHABLE_KEY) {
    return { url: BUILD_SUPABASE_URL, key: BUILD_SUPABASE_PUBLISHABLE_KEY };
  }
  return { url: "", key: "" };
}

export async function ensurePublicSupabaseConfigLoaded(): Promise<boolean> {
  if (isSupabaseConfigured()) return true;
  if (typeof window === "undefined" || import.meta.env.MODE === "test") {
    return false;
  }
  if (!runtimeFetchPromise) {
    runtimeFetchPromise = fetch("/api/public-config", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as PublicRuntimeSupabaseConfig;
        if (data?.supabaseUrl && data?.supabasePublishableKey) {
          runtimeSupabaseConfig = {
            supabaseUrl: data.supabaseUrl.trim().replace(/\/+$/, ""),
            supabasePublishableKey: data.supabasePublishableKey.trim(),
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
  return Boolean(isValidPublicSupabaseUrl(url) && key);
}

export function getSupabaseUrl(): string {
  return resolvePublicSupabaseConfig().url;
}

export function getSupabaseBrowserClient(): SupabaseClient | null {
  const { url, key } = resolvePublicSupabaseConfig();
  if (!isValidPublicSupabaseUrl(url) || !key) return null;
  const cacheKey = `${url}::${key.slice(0, 16)}`;
  if (!browserClient || browserClientCacheKey !== cacheKey) {
    browserClient = createClient(url, key, {
      auth: {
        persistSession: typeof window !== "undefined",
        autoRefreshToken: typeof window !== "undefined",
        detectSessionInUrl: typeof window !== "undefined",
        flowType: "pkce",
      },
    });
    browserClientCacheKey = cacheKey;
  }
  return browserClient;
}

export function toAuthUser(user: SupaUser | null | undefined): SupabaseAuthUser | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const displayName =
    (typeof meta["full_name"] === "string" && meta["full_name"].trim()) ||
    (typeof meta["name"] === "string" && meta["name"].trim()) ||
    (user.email ? user.email.split("@")[0] ?? null : null);
  const photoURL =
    (typeof meta["avatar_url"] === "string" && meta["avatar_url"].trim()) ||
    (typeof meta["picture"] === "string" && meta["picture"].trim()) ||
    null;

  return {
    uid: user.id,
    email: user.email ?? null,
    emailVerified: Boolean(user.email_confirmed_at || user.confirmed_at),
    displayName,
    photoURL,
  };
}

async function requireClient(): Promise<SupabaseClient> {
  let client = getSupabaseBrowserClient();
  if (!client) {
    await ensurePublicSupabaseConfigLoaded();
    client = getSupabaseBrowserClient();
  }
  if (!client) {
    throw new Error(
      "Supabase ще не підключено. Додайте VITE_SUPABASE_URL та VITE_SUPABASE_PUBLISHABLE_KEY у змінні середовища.",
    );
  }
  return client;
}

export function formatAuthError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message?: unknown }).message ?? "")
        : "";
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
  if (lower.includes("provider is not enabled")) {
    return "Обраний спосіб входу ще не активовано у налаштуваннях Supabase Authentication.";
  }
  if (lower.includes("access_denied") || lower.includes("cancel")) {
    return "Авторизацію скасовано користувачем.";
  }
  if (lower.includes("otp_expired") || lower.includes("invalid or has expired")) {
    return "Посилання для підтвердження недійсне або його термін дії минув. Надішліть лист повторно.";
  }
  if (lower.includes("network") || lower.includes("failed to fetch")) {
    return "Помилка мережі. Перевірте інтернет-з'єднання та налаштування Supabase.";
  }
  return message || "Помилка авторизації. Спробуйте ще раз.";
}

/**
 * Queries Supabase Auth public /auth/v1/settings endpoint to detect which OAuth providers
 * are actually enabled and configured (never shows an unconfigured provider as active).
 */
export async function fetchAuthProviderAvailability(
  forceRefresh = false,
): Promise<AuthProviderAvailability> {
  if (!forceRefresh && cachedProviderAvailability) {
    return cachedProviderAvailability;
  }
  const fallback: AuthProviderAvailability = {
    email: true,
    google: false,
    apple: false,
    facebook: false,
    loaded: false,
  };
  if (typeof window === "undefined" || import.meta.env.MODE === "test") {
    return fallback;
  }
  await ensurePublicSupabaseConfigLoaded();
  const { url, key } = resolvePublicSupabaseConfig();
  if (!isValidPublicSupabaseUrl(url) || !key) {
    return fallback;
  }
  if (!providerFetchPromise || forceRefresh) {
    providerFetchPromise = fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: key },
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return fallback;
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
        return result;
      })
      .catch(() => fallback)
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

export async function signInWithOAuthProvider(provider: OAuthProviderId): Promise<void> {
  const availability = await fetchAuthProviderAvailability();
  if (availability.loaded && !availability[provider]) {
    const label =
      provider === "google" ? "Google" : provider === "apple" ? "Apple" : "Facebook";
    throw new Error(
      `Вхід через ${label} ще не активовано у налаштуваннях Supabase Authentication.`,
    );
  }
  const client = await requireClient();
  const redirectTo = getAuthRedirectUrl("/login");
  const { error } = await client.auth.signInWithOAuth({
    provider,
    options: redirectTo ? { redirectTo } : {},
  });
  if (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function signInWithGoogle(): Promise<void> {
  await signInWithOAuthProvider("google");
}

export async function signInWithApple(): Promise<void> {
  await signInWithOAuthProvider("apple");
}

export async function signInWithFacebook(): Promise<void> {
  await signInWithOAuthProvider("facebook");
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string,
): Promise<{ user: SupabaseAuthUser | null; verificationSent: boolean }> {
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (cleanName.length < 2) {
    throw new Error("Вкажіть ім'я та прізвище (щонайменше 2 символи).");
  }
  if (password.length < 8) {
    throw new Error("Пароль має містити щонайменше 8 символів.");
  }
  const client = await requireClient();
  const emailRedirectTo = getAuthRedirectUrl("/login");

  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: { full_name: cleanName },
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
  const emailRedirectTo = getAuthRedirectUrl("/login");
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
  const redirectTo = getAuthRedirectUrl("/login");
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

    // Also support token_hash confirmation/recovery links if configured in Supabase Email Templates
    if (typeof window !== "undefined" && window.location.search) {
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
