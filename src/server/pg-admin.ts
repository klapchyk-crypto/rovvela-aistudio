import postgres, { type Sql } from "postgres";

let cachedSql: Sql | null = null;

function getDbUrl(): string {
  // Never connect to live PostgreSQL during Vitest unit tests unless explicitly opted in.
  if (process.env["VITEST"] === "true" && process.env["ROVVELA_ALLOW_TEST_PG"] !== "true") {
    return "";
  }
  return process.env["SUPABASE_DB_URL"]?.trim() ?? "";
}

export function isPgAdminConfigured(): boolean {
  return Boolean(getDbUrl());
}

/**
 * Strictly server-side PostgreSQL client using SUPABASE_DB_URL.
 * NEVER import this module from browser/client code.
 */
export function getPgAdmin(): Sql | null {
  const url = getDbUrl();
  if (!url) return null;
  if (!cachedSql) {
    cachedSql = postgres(url, {
      ssl: "require",
      max: 5,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false,
    });
  }
  return cachedSql;
}

export interface PlatformModeFlags {
  showDemoListings: boolean;
  testModeEnabled: boolean;
  livePaymentsEnabled: boolean;
}

export const DEFAULT_PLATFORM_MODE_FLAGS: PlatformModeFlags = {
  showDemoListings: true,
  testModeEnabled: true,
  livePaymentsEnabled: false,
};

export async function getPlatformModeFlags(): Promise<PlatformModeFlags> {
  const sql = getPgAdmin();
  if (!sql) return DEFAULT_PLATFORM_MODE_FLAGS;
  try {
    const rows = await sql<
      Array<{
        show_demo_listings: boolean | null;
        test_mode_enabled: boolean | null;
        live_payments_enabled: boolean | null;
      }>
    >`
      select show_demo_listings, test_mode_enabled, live_payments_enabled
      from public.platform_settings
      where id = ${"platform"}
      limit 1
    `;
    const row = rows[0];
    if (!row) return DEFAULT_PLATFORM_MODE_FLAGS;
    return {
      showDemoListings: row.show_demo_listings !== false,
      testModeEnabled: row.test_mode_enabled !== false,
      livePaymentsEnabled: row.live_payments_enabled === true,
    };
  } catch {
    return DEFAULT_PLATFORM_MODE_FLAGS;
  }
}
