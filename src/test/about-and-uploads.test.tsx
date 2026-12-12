import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  detectImageMagicMime,
  isHeicFile,
  MAX_PHOTO_BYTES,
  PhotoUploadError,
  setHeicConverterForTests,
  uploadListingPhoto,
} from "@/lib/storage";
import { ABOUT_CATEGORIES } from "@/modules/travel/pages/AboutPage";
import { routeTree } from "@/routeTree.gen";

function makeBytesFile(bytes: number[], name: string, type: string): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

const VALID_JPEG_HEADER = [
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
];
const VALID_PNG_HEADER = [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
];
const VALID_WEBP_HEADER = [
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
];
// ISO BMFF header: 00 00 00 18 'f' 't' 'y' 'p' 'h' 'e' 'i' 'c' ...
const VALID_HEIC_HEADER = [
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0x00, 0x00, 0x00, 0x00,
];

afterEach(() => {
  cleanup();
  setHeicConverterForTests(null);
  vi.restoreAllMocks();
});

describe("HOST Photo Uploader — Format Validation, HEIC Conversion & Honest Storage Handling", () => {
  it("detects genuine JPEG, PNG, WebP, and HEIC/HEIF magic bytes and rejects SVG/HTML/scripts", () => {
    expect(detectImageMagicMime(new Uint8Array(VALID_JPEG_HEADER))).toBe("image/jpeg");
    expect(detectImageMagicMime(new Uint8Array(VALID_PNG_HEADER))).toBe("image/png");
    expect(detectImageMagicMime(new Uint8Array(VALID_WEBP_HEADER))).toBe("image/webp");
    expect(detectImageMagicMime(new Uint8Array(VALID_HEIC_HEADER))).toBe("image/heic");

    const svgBytes = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    const htmlBytes = new TextEncoder().encode("<!DOCTYPE html><html><script>alert(1)</script>");
    expect(detectImageMagicMime(svgBytes)).toBeNull();
    expect(detectImageMagicMime(htmlBytes)).toBeNull();

    expect(
      isHeicFile({ name: "IMG_1234.HEIC", type: "" }, new Uint8Array(VALID_HEIC_HEADER)),
    ).toBe(true);
    expect(isHeicFile({ name: "photo.jpg", type: "image/jpeg" }, new Uint8Array(VALID_JPEG_HEADER))).toBe(
      false,
    );
  });

  it("rejects SVG/HTML files and files larger than 10 MB before upload", async () => {
    const svgFile = new File(["<svg onload=alert(1)></svg>"], "evil.svg", {
      type: "image/svg+xml",
    });
    await expect(uploadListingPhoto(svgFile)).rejects.toMatchObject({
      name: "PhotoUploadError",
      code: "invalid_format",
    });

    const disguisedHtml = new File(["<html><script>alert(1)</script></html>"], "fake.jpg", {
      type: "image/jpeg",
    });
    await expect(uploadListingPhoto(disguisedHtml)).rejects.toMatchObject({
      name: "PhotoUploadError",
      code: "invalid_format",
    });

    const oversized = new File([new Uint8Array(MAX_PHOTO_BYTES + 1024)], "huge.jpg", {
      type: "image/jpeg",
    });
    await expect(uploadListingPhoto(oversized)).rejects.toMatchObject({
      name: "PhotoUploadError",
      code: "file_too_large",
    });
  });

  it("converts iPhone HEIC photos to JPEG automatically and NEVER fakes Supabase Storage success when unauthenticated/unconfigured", async () => {
    const stages: string[] = [];
    let converterCalled = false;

    setHeicConverterForTests(async () => {
      converterCalled = true;
      return new Blob([new Uint8Array(VALID_JPEG_HEADER)], { type: "image/jpeg" });
    });

    // Mock server validation OK so flow reaches honest Supabase auth/Storage check
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ valid: true, detectedMime: "image/jpeg" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const heicFile = makeBytesFile(VALID_HEIC_HEADER, "IMG_4821.HEIC", "image/heic");

    let caughtError: unknown = null;
    try {
      await uploadListingPhoto(heicFile, (evt) => {
        stages.push(evt.stage);
      });
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(PhotoUploadError);
    expect((caughtError as PhotoUploadError).code).toBe("auth_required");
    expect(converterCalled).toBe(true);
    expect(stages).toContain("validating");
    expect(stages).toContain("converting_heic");
    expect(stages).toContain("optimizing");
    expect(stages).toContain("error");
    expect(stages).not.toContain("done");
  });
});

describe("About Page (/about) & Header Navigation", () => {
  async function renderRoute(initialPath: string) {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const history = createMemoryHistory({ initialEntries: [initialPath] });
    const router = createRouter({
      routeTree,
      history,
      context: { queryClient },
    });
    await router.load();
    return render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  }

  it("renders all 7 Ukrainian sections, 8 unique category photos, and zero duplicate images across the entire /about page", async () => {
    const { container } = await renderRoute("/about");

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "ROVVELA — відкривай Україну по-новому" }),
      ).toBeTruthy();
    });

    // All 7 required Ukrainian headings
    expect(
      screen.getByRole("heading", { name: "Більше, ніж просто місце для ночівлі" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Кожен маршрут має свій формат відпочинку" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Відкривай Україну разом із ROVVELA" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", {
        name: "Маєш місце для відпочинку? Поділися ним зі світом",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", {
        name: "Більше місць. Більше вражень. Більше подорожей",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Твоя наступна подорож починається тут" }),
    ).toBeTruthy();

    // All 8 categories rendered with working category filter links
    expect(ABOUT_CATEGORIES).toHaveLength(8);
    for (const cat of ABOUT_CATEGORIES) {
      const card = screen.getByTestId(`about-category-${cat.catParam}`);
      expect(card.getAttribute("href")).toContain(`cat=${cat.catParam}`);
    }

    // Zero duplicate images anywhere on the page
    const images = Array.from(container.querySelectorAll("img"));
    expect(images.length).toBeGreaterThanOrEqual(16);
    const srcs = images.map((img) => img.getAttribute("src") ?? "");
    expect(new Set(srcs).size).toBe(srcs.length);

    // Key action buttons point to real existing routes
    const findStayLink = screen.getByRole("link", { name: /Знайти місце для відпочинку/i });
    expect(findStayLink.getAttribute("href")).toBe("/");
    const becomeHostLinks = screen.getAllByRole("link", { name: /Стати господарем/i });
    expect(becomeHostLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of becomeHostLinks) {
      expect(link.getAttribute("href")).toBe("/host");
    }
    expect(screen.getByRole("link", { name: /Дослідити Україну/i }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: /Почати подорож/i }).getAttribute("href")).toBe("/");
  });

  it("shows the 'Про нас' button in the top header of ROVVELA TRAVEL pointing to /about while keeping Logo pointing to /", async () => {
    await renderRoute("/?view=list");

    const aboutLink = await screen.findByTestId("nav-about-link");
    expect(aboutLink.textContent?.trim()).toBe("Про нас");
    expect(aboutLink.getAttribute("href")).toBe("/about");

    const logoLinks = screen.getAllByRole("link", { name: /ROVVELA/i });
    expect(logoLinks[0]?.getAttribute("href")).toBe("/");
  });
});
