import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  computeDefaultSafeInsets,
  computePopupPlacement,
  computeSafeUkraineFitOptions,
  computeVisibleCenterOffset,
  DEFAULT_POPUP_HEIGHT,
  DEFAULT_POPUP_WIDTH,
  isTabletViewport,
  UKRAINE_BOUNDS,
  UKRAINE_MAX_BOUNDS,
} from "@/modules/travel/map-geometry";
import { routeTree } from "@/routeTree.gen";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const TABLET_VIEWPORTS: Array<{ label: string; width: number; height: number }> = [
  { label: "768x1024 (iPad portrait)", width: 768, height: 1024 },
  { label: "1024x768 (iPad landscape)", width: 1024, height: 768 },
  { label: "820x1180 (iPad Air portrait)", width: 820, height: 1180 },
  { label: "1180x820 (iPad Air landscape)", width: 1180, height: 820 },
  { label: "834x1112 (iPad Pro 10.5 portrait)", width: 834, height: 1112 },
  { label: "1112x834 (iPad Pro 10.5 landscape)", width: 1112, height: 834 },
];

function mercatorY(latDeg: number): number {
  const rad = (latDeg * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

function latToWorldPx(latDeg: number, z: number): number {
  return ((1 - mercatorY(latDeg) / Math.PI) / 2) * 256 * 2 ** z;
}

function ukraineFitZoom(visibleW: number, visibleH: number): number {
  const [sw, ne] = UKRAINE_BOUNDS;
  const lngFrac = (ne[1] - sw[1]) / 360;
  const latFrac = (mercatorY(ne[0]) - mercatorY(sw[0])) / (2 * Math.PI);
  const zoomW = Math.log2(visibleW / (256 * lngFrac));
  const zoomH = Math.log2(visibleH / (256 * latFrac));
  return Math.max(4.5, Math.floor(Math.min(zoomW, zoomH) * 4) / 4);
}

describe("Tablet map centering across all 6 tablet resolutions", () => {
  for (const vp of TABLET_VIEWPORTS) {
    it(`lifts and centers Ukraine vertically without clipping or maxBounds clamping at ${vp.label}`, () => {
      expect(isTabletViewport(vp.width, vp.height)).toBe(true);

      const headerBottom = 140;
      const bottomClearance = 64;
      const insets = computeDefaultSafeInsets(vp.width, vp.height, headerBottom, bottomClearance);
      const fit = computeSafeUkraineFitOptions(vp.width, vp.height, insets);

      const [padL, padT] = fit.paddingTopLeft;
      const [padR, padB] = fit.paddingBottomRight;
      const visibleW = vp.width - padL - padR;
      const visibleH = vp.height - padT - padB;
      expect(visibleW).toBeGreaterThan(450);
      expect(visibleH).toBeGreaterThan(400);

      // Compute the exact zoom and screen Y coordinates Leaflet produces for Ukraine
      const z = ukraineFitZoom(visibleW, visibleH);
      expect(z).toBeGreaterThanOrEqual(5.5);

      const ukrNorthPx = latToWorldPx(UKRAINE_BOUNDS[1][0], z);
      const ukrSouthPx = latToWorldPx(UKRAINE_BOUNDS[0][0], z);
      const ukrMidPx = (ukrNorthPx + ukrSouthPx) / 2;
      const centerWorldPxY = ukrMidPx + (padB - padT) / 2;

      const screenTop = vp.height / 2 + (ukrNorthPx - centerWorldPxY);
      const screenMid = vp.height / 2 + (ukrMidPx - centerWorldPxY);
      const screenBot = vp.height / 2 + (ukrSouthPx - centerWorldPxY);

      // Verify zero north/south clipping against header and bottom switcher
      expect(screenTop).toBeGreaterThan(headerBottom);
      expect(screenBot).toBeLessThan(vp.height - bottomClearance - 40);

      // Verify Ukraine is visually lifted instead of sagging into the lower half (53-55%)
      const isPortrait = vp.height > vp.width;
      if (isPortrait) {
        expect(screenMid / vp.height).toBeGreaterThanOrEqual(0.45);
        expect(screenMid / vp.height).toBeLessThanOrEqual(0.495);
      } else {
        expect(screenMid / vp.height).toBeGreaterThanOrEqual(0.47);
        expect(screenMid / vp.height).toBeLessThanOrEqual(0.515);
      }

      // Compare against legacy un-lifted formula to confirm genuine upward lift
      const legacyPadT = Math.min(insets.top + 8, Math.floor(vp.height * 0.36));
      const legacyPadB = Math.min(insets.bottom + 8, Math.floor(vp.height * 0.24));
      const legacyMid = vp.height / 2 - (legacyPadB - legacyPadT) / 2;
      expect(legacyMid - screenMid).toBeGreaterThanOrEqual(isPortrait ? 55 : 28);

      // Verify UKRAINE_MAX_BOUNDS is strictly taller than the tablet viewport at this zoom
      const [maxSw, maxNe] = UKRAINE_MAX_BOUNDS;
      const maxBoundsPixelHeight =
        ((mercatorY(maxNe[0]) - mercatorY(maxSw[0])) / (2 * Math.PI)) * 256 * 2 ** z;
      expect(maxBoundsPixelHeight).toBeGreaterThan(vp.height * 1.35);

      // Verify visible center offset used by search/focus stays strictly inside safe area
      const { dy } = computeVisibleCenterOffset(insets);
      const visualCenterY = vp.height / 2 + dy;
      expect(visualCenterY).toBeGreaterThan(insets.top + 100);
      expect(visualCenterY).toBeLessThan(vp.height - insets.bottom - 100);
    });
  }

  it("keeps mobile and desktop map framing strictly unchanged", () => {
    expect(isTabletViewport(375, 812)).toBe(false);
    expect(isTabletViewport(390, 844)).toBe(false);
    expect(isTabletViewport(1280, 800)).toBe(false);
    expect(isTabletViewport(1440, 900)).toBe(false);
    expect(isTabletViewport(1920, 1080)).toBe(false);

    const mobileInsets = computeDefaultSafeInsets(375, 812, 188, 64);
    const mobileFit = computeSafeUkraineFitOptions(375, 812, mobileInsets);
    expect(mobileFit.paddingTopLeft[1]).toBe(Math.min(mobileInsets.top + 8, Math.floor(812 * 0.36)));
    expect(mobileFit.paddingBottomRight[1]).toBe(
      Math.min(mobileInsets.bottom + 8, Math.floor(812 * 0.24)),
    );

    const desktopInsets = computeDefaultSafeInsets(1440, 900, 140, 64);
    const desktopFit = computeSafeUkraineFitOptions(1440, 900, desktopInsets);
    expect(desktopFit.paddingTopLeft[1]).toBe(desktopInsets.top + 8);
    expect(desktopFit.paddingBottomRight[1]).toBe(desktopInsets.bottom + 8);
  });
});

describe("Price marker popup card smart placement & viewport clamping", () => {
  for (const vp of TABLET_VIEWPORTS) {
    it(`keeps popup card completely inside safe bounds for center, left, right, top, and bottom markers at ${vp.label}`, () => {
      const insets = computeDefaultSafeInsets(vp.width, vp.height, 140, 68);
      const testPins = [
        { name: "center", x: vp.width / 2, y: vp.height / 2 },
        { name: "near-right-edge", x: vp.width - 90, y: vp.height / 2 },
        { name: "near-left-edge", x: 35, y: vp.height / 2 },
        { name: "near-top-header", x: vp.width / 2, y: insets.top + 8 },
        { name: "near-bottom-switcher", x: vp.width / 2, y: vp.height - insets.bottom - 6 },
        { name: "top-right-corner", x: vp.width - 80, y: insets.top + 10 },
      ];

      for (const pin of testPins) {
        const res = computePopupPlacement({
          pinX: pin.x,
          pinY: pin.y,
          viewportWidth: vp.width,
          viewportHeight: vp.height,
          insets,
          cardWidth: DEFAULT_POPUP_WIDTH,
          cardHeight: DEFAULT_POPUP_HEIGHT,
        });

        expect(res.left, `${pin.name} left`).toBeGreaterThanOrEqual(12);
        expect(res.left + res.width, `${pin.name} right`).toBeLessThanOrEqual(
          vp.width - insets.right + 1,
        );
        expect(res.top, `${pin.name} top`).toBeGreaterThanOrEqual(insets.top);
        expect(res.top + DEFAULT_POPUP_HEIGHT, `${pin.name} bottom`).toBeLessThanOrEqual(
          vp.height - insets.bottom + 1,
        );
      }
    });
  }

  it("auto-flips to left when clicked price marker is near the right edge, and right when near left edge", () => {
    const insets = computeDefaultSafeInsets(1024, 768, 140, 68);
    const rightEdge = computePopupPlacement({
      pinX: 910,
      pinY: 420,
      viewportWidth: 1024,
      viewportHeight: 768,
      insets,
      cardWidth: DEFAULT_POPUP_WIDTH,
      cardHeight: DEFAULT_POPUP_HEIGHT,
    });
    expect(rightEdge.side).toBe("left");
    expect(rightEdge.left + rightEdge.width).toBeLessThan(910);

    const leftEdge = computePopupPlacement({
      pinX: 90,
      pinY: 420,
      viewportWidth: 1024,
      viewportHeight: 768,
      insets,
      cardWidth: DEFAULT_POPUP_WIDTH,
      cardHeight: DEFAULT_POPUP_HEIGHT,
    });
    expect(leftEdge.side).toBe("right");
    expect(leftEdge.left).toBeGreaterThan(90);
  });

  it("docks cleanly full-width above the view switcher on 375x812 phones with zero clipping", () => {
    const insets = computeDefaultSafeInsets(375, 812, 188, 68);
    const mobile = computePopupPlacement({
      pinX: 310,
      pinY: 450,
      viewportWidth: 375,
      viewportHeight: 812,
      insets,
      cardWidth: DEFAULT_POPUP_WIDTH,
      cardHeight: DEFAULT_POPUP_HEIGHT,
    });
    expect(mobile.side).toBe("docked");
    expect(mobile.left).toBeGreaterThanOrEqual(12);
    expect(mobile.left + mobile.width).toBeLessThanOrEqual(363);
    expect(mobile.top + DEFAULT_POPUP_HEIGHT).toBeLessThanOrEqual(812 - insets.bottom + 1);
  });
});

describe("HomePage price marker click -> visible popup card flow", () => {
  it("opens visible popup card with photo, title, category type, price, switches on neighboring marker click, and closes cleanly", async () => {
    Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 768, configurable: true });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createRouter({
      routeTree,
      context: { queryClient },
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    await router.load();

    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    // Wait for lazy-loaded ExploreMap to mount price pins into the DOM
    const pins = await waitFor(
      () => {
        const found = Array.from(document.querySelectorAll<HTMLElement>("[data-pin]"));
        expect(found.length).toBeGreaterThanOrEqual(2);
        return found;
      },
      { timeout: 6000 },
    );

    const firstPin = pins[0]!;
    const secondPin = pins[1]!;
    const firstId = firstPin.getAttribute("data-pin");
    const secondId = secondPin.getAttribute("data-pin");
    expect(firstId).toBeTruthy();
    expect(secondId).toBeTruthy();
    expect(firstId).not.toBe(secondId);

    // Click first price marker
    fireEvent.click(firstPin);

    const card = await screen.findByTestId("map-card");
    expect(card).toBeTruthy();
    expect(card.className).toContain("z-[35]");
    expect(card.querySelector("img")).toBeTruthy();
    expect(card.textContent).toContain("₴");
    const firstTitle = card.querySelector("h2")?.textContent ?? "";
    expect(firstTitle.length).toBeGreaterThan(2);

    // Clicking a neighboring price marker immediately updates the popup card without collapsing it
    fireEvent.click(secondPin);

    await waitFor(() => {
      const updatedCard = screen.getByTestId("map-card");
      const secondTitle = updatedCard.querySelector("h2")?.textContent ?? "";
      expect(secondTitle.length).toBeGreaterThan(2);
      expect(secondTitle).not.toBe(firstTitle);
    });

    // Escape closes the popup card cleanly
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("map-card")).toBeNull();
    });
  });
});
