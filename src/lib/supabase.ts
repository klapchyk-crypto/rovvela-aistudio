import { createClient, type Session, type SupabaseClient, type User as SupaUser } from "@supabase/supabase-js";
import { getAuthRedirectUrl } from "./site-config";

export interface SupabaseAuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
}

const SUPABASE_URL = (import.meta.env["VITE_SUPABASE_URL"] ?? "").trim();
const SUPABASE_PUBLISHABLE_KEY = (
  import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ??
  import.meta.env["VITE_SUPABASE_ANON_KEY"] ??
  ""
).trim();

let browserClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    SUPABASE_URL &&
      SUPABASE_PUBLISHABLE_KEY &&
      /^https?:\/\//i.test(SUPABASE_URL),
  );
}

export function getSupabaseUrl(): string {
  return SUPABASE_URL;
}

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!browserClient) {
    browserClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: typeof window !== "undefined",
        autoRefreshToken: typeof window !== "undefined",
        detectSessionInUrl: typeof window !== "undefined",
        flowType: "pkce",
      },
    });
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

function requireClient(): SupabaseClient {
  const client = getSupabaseBrowserClient();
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
    return "Вхід через Google ще не активовано у налаштуваннях Supabase Authentication.";
  }
  if (lower.includes("network") || lower.includes("failed to fetch")) {
    return "Помилка мережі. Перевірте інтернет-з'єднання та налаштування Supabase.";
  }
  return message || "Помилка авторизації. Спробуйте ще раз.";
}

export async function signInWithGoogle(): Promise<void> {
  const client = requireClient();
  const redirectTo = getAuthRedirectUrl("/login");
  const { error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: redirectTo ? { redirectTo } : {},
  });
  if (error) {
    throw new Error(formatAuthError(error));
  }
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
  const client = requireClient();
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
  const client = requireClient();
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
  const client = requireClient();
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
  const client = requireClient();
  const redirectTo = getAuthRedirectUrl("/login");
  const { error } = await client.auth.resetPasswordForEmail(
    cleanEmail,
    redirectTo ? { redirectTo } : undefined,
  );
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
  callback: (user: SupabaseAuthUser | null, session: Session | null) => void,
): () => void {
  const client = getSupabaseBrowserClient();
  if (!client) {
    queueMicrotask(() => callback(null, null));
    return () => {};
  }

  void client.auth.getSession().then(({ data }) => {
    callback(toAuthUser(data.session?.user), data.session ?? null);
  });

  const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
    callback(toAuthUser(session?.user), session ?? null);
  });

  return () => {
    sub.subscription.unsubscribe();
  };
}

export async function logOut(): Promise<void> {
  const client = getSupabaseBrowserClient();
  if (!client) return;
  await client.auth.signOut();
}
