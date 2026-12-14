import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildSeed } from "@/modules/shared/seed";
import { formatAuthError, isSupabaseConfigured } from "@/lib/supabase";
import { SUPABASE_BUCKETS, extractListingStoragePath } from "@/lib/storage";
import { resolveListingPhotoUrl } from "@/modules/shared/photos";

const ROOT = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT, "supabase", "migrations");

function readMigration(filename: string): string {
  const full = path.join(MIGRATIONS_DIR, filename);
  expect(existsSync(full), `Missing migration file: ${filename}`).toBe(true);
  return readFileSync(full, "utf8");
}

function listAllSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...listAllSourceFiles(full));
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

describe("ROVELA NEXT — Supabase + Netlify Production Migration Verification", () => {
  it("defines all 20 required PostgreSQL tables, GIST double-booking protection, and Realtime publication", () => {
    const schemaSql = readMigration("202604120001_initial_schema.sql");
    const requiredTables = [
      "profiles",
      "listings",
      "listing_photos",
      "listing_amenities",
      "bookings",
      "availability",
      "seasonal_prices",
      "favorites",
      "reviews",
      "notifications",
      "messages",
      "payments",
      "payment_transactions",
      "owner_payouts",
      "platform_commissions",
      "advertising_campaigns",
      "listing_promotions",
      "admin_logs",
      "support_requests",
      "platform_settings",
    ];

    for (const table of requiredTables) {
      expect(schemaSql, `Table public.${table} must exist in initial schema`).toMatch(
        new RegExp(`create table if not exists public\\.${table}\\b`, "i"),
      );
    }

    // PostgreSQL native double-booking exclusion constraint via btree_gist
    expect(schemaSql).toMatch(/create extension if not exists "?btree_gist"?/i);
    expect(schemaSql).toMatch(/exclude using gist/i);
    expect(schemaSql).toMatch(/stay_range\s+with\s+&&/i);
    expect(schemaSql).toMatch(/supabase_realtime/i);
  });

  it("enables RLS on all 20 tables, enforces DB-backed is_admin(), blocks role self-escalation, and verifies completed stay for reviews", () => {
    const rlsSql = readMigration("202604120002_rls_and_security.sql");
    const requiredTables = [
      "profiles",
      "listings",
      "listing_photos",
      "listing_amenities",
      "bookings",
      "availability",
      "seasonal_prices",
      "favorites",
      "reviews",
      "notifications",
      "messages",
      "payments",
      "payment_transactions",
      "owner_payouts",
      "platform_commissions",
      "advertising_campaigns",
      "listing_promotions",
      "admin_logs",
      "support_requests",
      "platform_settings",
    ];

    for (const table of requiredTables) {
      expect(rlsSql, `RLS must be enabled on public.${table}`).toMatch(
        new RegExp(`alter table public\\.${table} enable row level security`, "i"),
      );
    }

    expect(rlsSql).toMatch(/create or replace function public\.is_admin\(\)/i);
    expect(rlsSql).toMatch(/p\.role = 'admin'\s+and p\.status = 'active'/i);
    expect(rlsSql).toMatch(/prevent_profile_privilege_escalation/i);
    expect(rlsSql).toMatch(/handle_new_auth_user/i);
    expect(rlsSql).toMatch(/public_host_profiles/i);
    expect(rlsSql).toMatch(/b\.status = 'completed'/i);
  });

  it("provides atomic booking and payment PostgreSQL RPCs", () => {
    const rpcSql = readMigration("202604120003_booking_and_payment_rpcs.sql");
    expect(rpcSql).toMatch(/create or replace function public\.create_booking_atomic/i);
    expect(rpcSql).toMatch(/create or replace function public\.cancel_booking_atomic/i);
    expect(rpcSql).toMatch(/create or replace function public\.confirm_booking_payment_atomic/i);
  });

  it("creates all 4 Supabase Storage buckets with owner folder RLS isolation", () => {
    const storageSql = readMigration("202604120004_storage_buckets.sql");
    for (const bucket of Object.values(SUPABASE_BUCKETS)) {
      expect(storageSql).toContain(`'${bucket}'`);
    }
    expect(storageSql).toMatch(/storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text/i);
    expect(storageSql).toMatch(/public\.is_admin\(\)/i);

    // Client path parser accepts only listing-photos public URLs and rejects traversal or private buckets
    expect(
      extractListingStoragePath(
        "https://project.supabase.co/storage/v1/object/public/listing-photos/user-1/L-1/photo.webp",
      ),
    ).toBe("user-1/L-1/photo.webp");
    expect(
      extractListingStoragePath(
        "https://project.supabase.co/storage/v1/object/public/listing-photos/../secret.jpg",
      ),
    ).toBeNull();
    expect(
      extractListingStoragePath(
        "https://project.supabase.co/storage/v1/object/public/documents/user-1/passport.pdf",
      ),
    ).toBeNull();
  });

  it("curates 7 geographically diverse Ukrainian demo listings in seed.ts and verifies migration 0013 cleanup, admin delete RPC, security_invoker view, and clean UI badges", () => {
    const seed = buildSeed();
    expect(seed.listings).toHaveLength(7);
    expect(seed.listings.every((l) => l.isDemo === true)).toBe(true);
    expect(seed.listings.every((l) => l.status === "published")).toBe(true);
    const uniqueRegions = new Set(seed.listings.map((l) => l.region));
    expect(uniqueRegions.size).toBe(7);

    // Historical seed migration 0005 remains intact for chronological Supabase history,
    // while migration 0013 safely prunes excess is_demo=true rows down to the 7 curated stays.
    const seedSql = readMigration("202604120005_seed_demo_listings.sql");
    expect(seedSql).toContain("'demo'");
    expect(seedSql).toContain("rovela-demo://");

    const cleanupSql = readMigration("202604130013_cleanup_demo_admin_delete_and_view_security.sql");
    expect(cleanupSql).toMatch(/create or replace function public\.admin_delete_listing_safe/i);
    expect(cleanupSql).toMatch(/if not public\.is_admin\(\)/i);
    expect(cleanupSql).toMatch(/with\s*\(\s*security_invoker\s*=\s*true\s*\)/i);
    expect(cleanupSql).toMatch(/create or replace function public\.get_public_host_profiles/i);
    expect(cleanupSql).toMatch(/where is_demo = true\s+and not \(id = any\(v_keep_ids\)\)/i);
    expect(existsSync(path.join(ROOT, "docs", "SUPABASE_CLEANUP_AUDIT.sql"))).toBe(true);

    // Verify user-facing UI shells no longer display technical "Supabase · тестові оплати" badges
    const dashboardShell = readFileSync(
      path.join(ROOT, "src", "modules", "shared", "ui", "dashboard-shell.tsx"),
      "utf8",
    );
    expect(dashboardShell).not.toContain("Supabase · тестові оплати");
    const accountPages = readFileSync(
      path.join(ROOT, "src", "modules", "travel", "pages", "AccountPages.tsx"),
      "utf8",
    );
    expect(accountPages).not.toContain("Supabase профіль");
    expect(accountPages).not.toContain("<DemoTag>Supabase Auth</DemoTag>");

    // Verify GitHub Pages redirect URLs are registered in supabase/config.toml
    const supabaseConfig = readFileSync(path.join(ROOT, "supabase", "config.toml"), "utf8");
    expect(supabaseConfig).toContain("https://klapchyk-crypto.github.io/rovvela-aistudio/**");
    expect(supabaseConfig).toContain("https://klapchyk-crypto.github.io/rovvela-aistudio/auth/callback");

    // Verify rovela-demo:// URLs resolve to real Vite asset URLs and HTTPS URLs pass through unchanged
    const resolvedDemo = resolveListingPhotoUrl("rovela-demo://villa1");
    expect(resolvedDemo).toBeTruthy();
    expect(resolvedDemo.startsWith("rovela-demo://")).toBe(false);
    expect(
      resolveListingPhotoUrl("https://demo.supabase.co/storage/v1/object/public/listing-photos/u1/p.jpg"),
    ).toBe("https://demo.supabase.co/storage/v1/object/public/listing-photos/u1/p.jpg");
  });

  it("removes all Firebase/Firestore dependencies and keeps SUPABASE_SERVICE_ROLE_KEY strictly out of browser code", () => {
    const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.["firebase"]).toBeUndefined();
    expect(pkg.dependencies?.["@firebase/eslint-plugin-security-rules"]).toBeUndefined();
    expect(pkg.dependencies?.["@supabase/supabase-js"]).toBeTruthy();

    // Deleted Firebase files must no longer exist
    for (const removed of [
      "firebase-applet-config.json",
      "firebase-blueprint.json",
      "firestore.rules",
      "storage.rules",
      "src/lib/firebase.ts",
      "src/lib/firestore-errors.ts",
      "src/modules/shared/firestore-service.ts",
      "src/server/firebase-auth-verify.ts",
    ]) {
      expect(existsSync(path.join(ROOT, removed)), `${removed} should be deleted`).toBe(false);
    }

    // Zero Firebase/Firestore references in production source code (excluding this verification test)
    const srcFiles = listAllSourceFiles(path.join(ROOT, "src")).filter(
      (f) => !f.endsWith("supabase-migration.test.ts"),
    );
    for (const file of srcFiles) {
      const content = readFileSync(file, "utf8");
      expect(content, `Unexpected Firebase/Firestore reference in ${file}`).not.toMatch(
        /firebase|firestore/i,
      );
      if (!file.includes(`${path.sep}server${path.sep}`) && !file.endsWith(".server.ts")) {
        expect(content, `Service role key must NEVER appear in client file ${file}`).not.toMatch(
          /SUPABASE_SERVICE_ROLE_KEY/,
        );
      }
    }
  });

  it("configures netlify.toml, .env.example, and setup documentation cleanly without hardcoded secrets", () => {
    const netlifyToml = readFileSync(path.join(ROOT, "netlify.toml"), "utf8");
    expect(netlifyToml).toContain('command = "npm run build"');
    expect(netlifyToml).toContain('publish = "dist"');
    expect(netlifyToml).toContain('NITRO_PRESET = "netlify"');
    expect(netlifyToml).toContain("X-Content-Type-Options");

    const envExample = readFileSync(path.join(ROOT, ".env.example"), "utf8");
    for (const key of [
      "VITE_SUPABASE_URL=",
      "VITE_SUPABASE_PUBLISHABLE_KEY=",
      "SUPABASE_URL=",
      "SUPABASE_SERVICE_ROLE_KEY=",
      "PAYMENT_PROVIDER=",
      "PAYMENT_MODE=test",
      "WAYFORPAY_MERCHANT_ACCOUNT=",
      "WAYFORPAY_SECRET_KEY=",
      "APP_URL=",
    ]) {
      expect(envExample).toContain(key);
    }
    // Ensure no real service role or secret key values leaked into .env.example
    expect(envExample).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY=.+/);
    expect(envExample).not.toMatch(/WAYFORPAY_SECRET_KEY=.+/);
    expect(envExample).not.toMatch(/RESEND_API_KEY=.+/);

    expect(existsSync(path.join(ROOT, "docs", "SUPABASE_SETUP.md"))).toBe(true);
    expect(existsSync(path.join(ROOT, "docs", "NETLIFY_DEPLOY.md"))).toBe(true);
  });

  it("handles missing Supabase env vars safely and formats Ukrainian auth errors clearly", () => {
    expect(isSupabaseConfigured()).toBe(false);
    expect(formatAuthError(new Error("Invalid login credentials"))).toContain("Невірна");
    expect(formatAuthError(new Error("Email not confirmed"))).toContain("підтверджено");
    expect(formatAuthError(new Error("User already registered"))).toContain("вже існує");
  });
});
