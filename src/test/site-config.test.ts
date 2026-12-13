import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildCanonicalUrl,
  getAuthRedirectUrl,
  getCanonicalOrigin,
  isLocalOrigin,
  resolveAuthOrigin,
  SITE_BRAND,
  SITE_CANONICAL_ORIGIN,
  SITE_EMAILS,
  SITE_PRODUCTION_AUTH_ORIGIN,
  SITE_WWW_HOST,
} from "@/lib/site-config";
import { buildSeed } from "@/modules/shared/seed";

const ROOT = process.cwd();

describe("ROVVELA Domain (rovvela.com), Email & SEO Configuration", () => {
  it("exports canonical brand, domain, www host, and planned email addresses for rovvela.com", () => {
    expect(SITE_BRAND).toBe("ROVVELA");
    expect(SITE_CANONICAL_ORIGIN).toBe("https://rovvela.com");
    expect(SITE_PRODUCTION_AUTH_ORIGIN).toBe("https://rovvela-aistudio.netlify.app");
    expect(SITE_WWW_HOST).toBe("www.rovvela.com");
    expect(SITE_EMAILS.info).toBe("info@rovvela.com");
    expect(SITE_EMAILS.support).toBe("support@rovvela.com");
    expect(SITE_EMAILS.noreply).toBe("noreply@rovvela.com");
    expect(SITE_EMAILS.defaultFrom).toBe("ROVVELA <noreply@rovvela.com>");
  });

  it("builds canonical URLs on https://rovvela.com by default and resolves safe runtime auth redirect URLs", () => {
    const prevAppUrl = process.env["APP_URL"];
    try {
      delete process.env["APP_URL"];
      expect(getCanonicalOrigin()).toBe("https://rovvela.com");
      expect(buildCanonicalUrl("/")).toBe("https://rovvela.com/");
      expect(buildCanonicalUrl("/about")).toBe("https://rovvela.com/about");
      expect(buildCanonicalUrl("legal/terms")).toBe("https://rovvela.com/legal/terms");

      const authRedirect = getAuthRedirectUrl("/login");
      expect(authRedirect).toBeTruthy();
      expect(authRedirect.endsWith("/login")).toBe(true);
    } finally {
      if (prevAppUrl === undefined) {
        delete process.env["APP_URL"];
      } else {
        process.env["APP_URL"] = prevAppUrl;
      }
    }
  });

  it("never uses localhost in production auth redirects while keeping localhost working in local development", () => {
    expect(isLocalOrigin("http://localhost:3000")).toBe(true);
    expect(isLocalOrigin("http://127.0.0.1:3000")).toBe(true);
    expect(isLocalOrigin("https://rovvela-aistudio.netlify.app")).toBe(false);
    expect(isLocalOrigin("https://rovvela.com")).toBe(false);

    // Production on Netlify domain
    expect(
      resolveAuthOrigin({
        browserOrigin: "https://rovvela-aistudio.netlify.app",
        isProd: true,
      }),
    ).toBe("https://rovvela-aistudio.netlify.app");

    // Production fallback when browserOrigin/configuredOrigin accidentally points to localhost
    expect(
      resolveAuthOrigin({
        browserOrigin: "http://localhost:3000",
        configuredOrigin: "http://localhost:3000",
        isProd: true,
      }),
    ).toBe("https://rovvela-aistudio.netlify.app");

    // Production SSR/non-browser fallback with no configured origin
    expect(
      resolveAuthOrigin({
        browserOrigin: "",
        configuredOrigin: "",
        isProd: true,
      }),
    ).toBe("https://rovvela-aistudio.netlify.app");

    // Local development continues working on localhost
    expect(
      resolveAuthOrigin({
        browserOrigin: "http://localhost:3000",
        isProd: false,
      }),
    ).toBe("http://localhost:3000");
  });

  it("sets default platform settings to ROVVELA and support@rovvela.com", () => {
    const seed = buildSeed();
    expect(seed.settings.platformName).toBe("ROVVELA");
    expect(seed.settings.supportEmail).toBe("support@rovvela.com");
  });

  it("configures .env.example, netlify.toml, and supabase/config.toml properly", () => {
    const envExample = readFileSync(path.join(ROOT, ".env.example"), "utf8");
    expect(envExample).toContain("APP_URL=https://rovvela.com");
    expect(envExample).toContain("VITE_APP_URL=https://rovvela.com");
    expect(envExample).toContain("EMAIL_FROM=ROVVELA <noreply@rovvela.com>");
    expect(envExample).not.toMatch(/rovela\.ua/i);
    expect(envExample).not.toMatch(/rovvela\.ua/i);

    const netlifyToml = readFileSync(path.join(ROOT, "netlify.toml"), "utf8");
    expect(netlifyToml).toContain('from = "https://www.rovvela.com/*"');
    expect(netlifyToml).toContain('to = "https://rovvela.com/:splat"');
    expect(netlifyToml).toContain("status = 301");
    expect(netlifyToml).not.toMatch(/rovela\.ua/i);
    expect(netlifyToml).not.toMatch(/rovvela\.ua/i);

    const supabaseConfig = readFileSync(path.join(ROOT, "supabase/config.toml"), "utf8");
    expect(supabaseConfig).toContain('site_url = "https://rovvela-aistudio.netlify.app"');
    expect(supabaseConfig).toContain("https://rovvela-aistudio.netlify.app/**");
    expect(supabaseConfig).toContain("http://localhost:3000/**");
  });
});
