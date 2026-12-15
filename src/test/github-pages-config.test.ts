import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { getAppBasePath, resolvePublicAssetUrl } from "@/lib/site-config";
import { routeTree } from "@/routeTree.gen";

const ROOT = process.cwd();
const FORBIDDEN_SERVER_SECRET_KEY = ["SUPABASE", "SERVICE", "ROLE", "KEY"].join("_");

describe("GitHub Pages Static SPA Deployment Configuration", () => {
  it("normalizes Vite base paths and resolves public assets cleanly for root and subpath deployments", () => {
    expect(getAppBasePath("/")).toBe("");
    expect(getAppBasePath("")).toBe("");
    expect(getAppBasePath("/rovvela/")).toBe("/rovvela");
    expect(getAppBasePath("rovvela")).toBe("/rovvela");
    expect(getAppBasePath("/rovvela-next/")).toBe("/rovvela-next");

    expect(resolvePublicAssetUrl("data/ua-settlements.json", "/")).toBe("/data/ua-settlements.json");
    expect(resolvePublicAssetUrl("/data/ua-settlements.json", "/rovvela/")).toBe(
      "/rovvela/data/ua-settlements.json",
    );
    expect(resolvePublicAssetUrl("favicon.svg", "/rovvela/")).toBe("/rovvela/favicon.svg");
  });

  it("matches all key SPA routes cleanly and builds basepath-prefixed links under a GitHub Pages repository basepath", () => {
    const sampleInternalPaths = [
      "/",
      "/about",
      "/login",
      "/auth/callback",
      "/listing/l-1",
      "/host",
      "/host/bookings",
      "/host/income",
      "/control",
      "/control/payments",
      "/legal/host-terms",
    ];

    for (const internalPath of sampleInternalPaths) {
      const publicUrl = internalPath === "/" ? "/rovvela/" : `/rovvela${internalPath}`;
      const history = createMemoryHistory({ initialEntries: [publicUrl] });
      const router = createRouter({
        routeTree,
        basepath: "/rovvela",
        history,
        context: { queryClient: new QueryClient() },
      });

      const parsed = router.parseLocation(history.location);
      const matches = router.matchRoutes(parsed.pathname);
      expect(matches.length).toBeGreaterThan(0);
      expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);

      const built = router.buildLocation({ to: internalPath as "/" });
      expect(built.href.startsWith("/rovvela")).toBe(true);
    }
  });

  it("provides a valid HTML5 root index.html without secrets and with SPA redirect restoration", () => {
    const html = readFileSync(path.join(ROOT, "index.html"), "utf8");
    expect(html).toContain("<!doctype html>");
    expect(html).toContain('<meta charset="UTF-8"');
    expect(html).toContain('name="viewport"');
    expect(html).toContain("ROVVELA");
    expect(html).toContain('<div id="root"></div>');
    expect(html).toContain("/src/main.spa.tsx");
    expect(html).toContain("rovvela:gh-pages-redirect");
    expect(html).not.toContain(FORBIDDEN_SERVER_SECRET_KEY);
  });

  it("configures GitHub Actions deploy-pages workflow safely with Node 22, reproducible npm ci, and no server secrets", () => {
    const workflow = readFileSync(
      path.join(ROOT, ".github/workflows/deploy-pages.yml"),
      "utf8",
    );
    expect(workflow).toContain('node-version: "22"');
    expect(workflow).toContain('cache: "npm"');
    expect(workflow).toContain("npm ci --no-audit --no-fund");
    expect(workflow).toContain("actions/configure-pages@v5");
    expect(workflow).toContain("npm run build:pages");
    expect(workflow).toContain("actions/upload-pages-artifact@v3");
    expect(workflow).toContain("path: ./dist");
    expect(workflow).toContain("actions/deploy-pages@v4");
    expect(workflow).toContain("VITE_SUPABASE_URL");
    expect(workflow).toContain("VITE_SUPABASE_PUBLISHABLE_KEY");
    expect(workflow).not.toContain(FORBIDDEN_SERVER_SECRET_KEY);
    expect(workflow).not.toContain("SUPABASE_DB_URL");

    const npmrc = readFileSync(path.join(ROOT, ".npmrc"), "utf8");
    expect(npmrc).toContain("legacy-peer-deps=true");

    const lockfile = JSON.parse(
      readFileSync(path.join(ROOT, "package-lock.json"), "utf8"),
    ) as { lockfileVersion?: number; packages?: Record<string, unknown> };
    expect(lockfile.lockfileVersion).toBe(3);
    expect(Object.keys(lockfile.packages ?? {}).length).toBeGreaterThan(100);
  });
});
