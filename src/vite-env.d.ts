/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_SUPABASE_PROJECT_ID?: string;
  readonly VITE_APP_URL?: string;
  readonly VITE_BASE_PATH?: string;
  readonly VITE_STATIC_SPA?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
