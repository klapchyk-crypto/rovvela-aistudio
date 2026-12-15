import { writeFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

function normalizeBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? "/").trim();
  if (!trimmed || trimmed === "/") return "/";
  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

function resolvePagesBasePath(): string {
  const explicit = process.env["VITE_BASE_PATH"]?.trim();
  if (explicit) {
    return normalizeBasePath(explicit);
  }
  const ghRepo = process.env["GITHUB_REPOSITORY"]?.trim();
  if (ghRepo && ghRepo.includes("/")) {
    const repoName = ghRepo.split("/")[1]?.trim() ?? "";
    if (repoName && !repoName.toLowerCase().endsWith(".github.io")) {
      return normalizeBasePath(`/${repoName}/`);
    }
  }
  return "/";
}

function buildSpa404Html(basePath: string): string {
  const safeBaseJson = JSON.stringify(basePath);
  const iconHref = `${basePath}favicon.svg`;
  return `<!doctype html>
<html lang="uk">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ROVVELA</title>
    <link rel="icon" type="image/svg+xml" href="${iconHref}" />
    <link rel="shortcut icon" type="image/svg+xml" href="${iconHref}" />
    <script>
      (function () {
        var base = ${safeBaseJson};
        var loc = window.location;
        var fullPath = loc.pathname + loc.search + loc.hash;
        if (loc.pathname === base || loc.pathname === base + "index.html") {
          return;
        }
        if (/\\.(?:js|mjs|css|map|png|jpe?g|gif|svg|webp|ico|json|woff2?|ttf)$/i.test(loc.pathname)) {
          return;
        }
        var stored = false;
        try {
          window.sessionStorage.setItem("rovvela:gh-pages-redirect", fullPath);
          stored = true;
        } catch (_err) {
          stored = false;
        }
        if (stored) {
          loc.replace(base);
        } else {
          loc.replace(base + "?__ghp=" + encodeURIComponent(fullPath));
        }
      })();
    </script>
  </head>
  <body></body>
</html>
`;
}

function githubPagesSpaPlugin(basePath: string, outDir: string): Plugin {
  return {
    name: "rovvela-github-pages-spa",
    closeBundle() {
      const absOutDir = path.resolve(process.cwd(), outDir);
      writeFileSync(path.join(absOutDir, ".nojekyll"), "", "utf8");
      writeFileSync(path.join(absOutDir, "404.html"), buildSpa404Html(basePath), "utf8");
    },
  };
}

const basePath = resolvePagesBasePath();

export default defineConfig({
  base: basePath,
  plugins: [
    tsconfigPaths(),
    tailwindcss(),
    viteReact(),
    githubPagesSpaPlugin(basePath, "dist"),
  ],
  define: {
    "import.meta.env.VITE_STATIC_SPA": JSON.stringify("true"),
  },
  resolve: {
    alias: {
      "@": path.resolve(process.cwd(), "src"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("recharts") || id.includes("d3-") || id.includes("victory-vendor")) {
            return "vendor-charts";
          }
          if (id.includes("@supabase/")) {
            return "vendor-supabase";
          }
          if (id.includes("@tanstack/")) {
            return "vendor-tanstack";
          }
          if (id.includes("leaflet")) {
            return "vendor-map";
          }
          if (id.includes("react-dom") || id.includes("/react/") || id.includes("scheduler")) {
            return "vendor-react";
          }
          return undefined;
        },
      },
    },
  },
});
