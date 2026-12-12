export interface MapSafeInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface SelectedPinScreenPosition {
  id: string;
  x: number;
  y: number;
  viewportWidth: number;
  viewportHeight: number;
}

export type PopupSide = "right" | "left" | "top" | "bottom" | "docked";

export interface PopupPlacementInput {
  pinX: number;
  pinY: number;
  viewportWidth: number;
  viewportHeight: number;
  insets: MapSafeInsets;
  cardWidth: number;
  cardHeight: number;
}

export interface PopupPlacementResult {
  left: number;
  top: number;
  width: number;
  side: PopupSide;
  /** Offset along the card edge (px) where the pointer caret connects to the clicked price marker */
  arrowOffset: number | null;
}

/** Geographic bounds of Ukraine: South-West (Crimea / Zakarpattia) to North-East (Chernihiv / Luhansk). */
export const UKRAINE_BOUNDS: [[number, number], [number, number]] = [
  [44.2, 22.0],
  [52.5, 40.4],
];

/** Geographic center of Ukraine. */
export const UKRAINE_CENTER: [number, number] = [48.35, 31.2];

/**
 * Generous pan bounds around Ukraine/Central-Eastern Europe.
 * Critically, at z=5..6 on tall portrait tablets (768x1024, 820x1180, 834x1112),
 * the Mercator height of these bounds is >1650px — larger than every tablet viewport —
 * so Leaflet's maxBounds clamping never pushes Ukraine vertically off-center.
 */
export const UKRAINE_MAX_BOUNDS: [[number, number], [number, number]] = [
  [30.0, 4.0],
  [64.0, 58.0],
];

export const DEFAULT_POPUP_WIDTH = 336;
export const DEFAULT_POPUP_HEIGHT = 172;
export const MOBILE_DOCK_BREAKPOINT = 540;

/**
 * Computes unobstructed map safe insets from real measured header/bottom-bar dimensions
 * with sensible responsive defaults before measurement completes.
 */
export function computeDefaultSafeInsets(
  viewportWidth: number,
  viewportHeight: number,
  measuredHeaderBottom?: number,
  measuredBottomClearance?: number,
): MapSafeInsets {
  const isMobile = viewportWidth < 640;
  const defaultTop = isMobile ? 196 : viewportWidth < 768 ? 192 : 152;
  const defaultBottom = isMobile ? 84 : 84;
  const topRaw =
    typeof measuredHeaderBottom === "number" && measuredHeaderBottom > 0
      ? Math.round(measuredHeaderBottom + 12)
      : defaultTop;
  const bottomRaw =
    typeof measuredBottomClearance === "number" && measuredBottomClearance > 0
      ? Math.round(measuredBottomClearance + 12)
      : defaultBottom;

  // Never allow top+bottom insets to consume more than 55% of viewport height
  const maxVerticalBudget = Math.max(80, Math.round(viewportHeight * 0.55));
  const totalVertical = topRaw + bottomRaw;
  const scale = totalVertical > maxVerticalBudget ? maxVerticalBudget / totalVertical : 1;

  const top = Math.max(48, Math.round(topRaw * scale));
  const bottom = Math.max(48, Math.round(bottomRaw * scale));
  const left = isMobile ? 12 : 20;
  // Reserve room on the right for the floating zoom / fit / locate buttons
  const right = isMobile ? 56 : 72;

  return { top, bottom, left, right };
}

/**
 * Identifies tablet viewports in both portrait (768x1024, 820x1180, 834x1112)
 * and landscape (1024x768, 1112x834, 1180x820) orientations without affecting
 * phones (<740px width or <680px height) or desktop monitors (>1220px width).
 */
export function isTabletViewport(viewportWidth: number, viewportHeight: number): boolean {
  return (
    viewportWidth >= 740 &&
    viewportWidth <= 1220 &&
    viewportHeight >= 680 &&
    viewportHeight <= 1366
  );
}

/**
 * Computes Leaflet fitBounds padding so Ukraine is framed and centered squarely
 * inside the visible unobstructed area (below the floating header, above the view switcher).
 * On tablets, balances vertical padding against the transparent floating header so
 * Ukraine sits lifted at the visual center instead of sagging into the lower half.
 */
export function computeSafeUkraineFitOptions(
  viewportWidth: number,
  viewportHeight: number,
  insets: MapSafeInsets,
): {
  paddingTopLeft: [number, number];
  paddingBottomRight: [number, number];
  maxZoom: number;
} {
  const w = Math.max(viewportWidth, 240);
  const h = Math.max(viewportHeight, 240);

  const padLeft = Math.min(insets.left + 8, Math.floor(w * 0.16));
  const padRight = Math.min(insets.right + 4, Math.floor(w * 0.2));

  if (isTabletViewport(w, h)) {
    const isPortrait = h > w;
    if (isPortrait) {
      // Portrait tablets (768x1024, 820x1180, 834x1112):
      // Lift Ukraine into the upper-middle optical center (~48% of screen height)
      // while keeping generous clearance below the transparent header and above the bottom switcher.
      const padTop = Math.min(Math.max(insets.top - 24, 112), Math.floor(h * 0.18));
      const padBottom = Math.min(
        Math.max(insets.bottom + 96, Math.round(h * 0.155)),
        Math.floor(h * 0.24),
      );
      return {
        paddingTopLeft: [padLeft, padTop],
        paddingBottomRight: [padRight, padBottom],
        maxZoom: 7.25,
      };
    }

    // Landscape tablets (1024x768, 1112x834, 1180x820):
    // Lift Ukraine ~32-38px upward so it sits cleanly centered (~50-51% of viewport height)
    // with balanced margins below the header and well clear of the bottom view switcher.
    const padTop = Math.min(Math.max(insets.top - 10, 128), Math.floor(h * 0.22));
    const padBottom = Math.min(
      Math.max(insets.bottom + 54, Math.round(h * 0.17)),
      Math.floor(h * 0.24),
    );
    return {
      paddingTopLeft: [padLeft, padTop],
      paddingBottomRight: [padRight, padBottom],
      maxZoom: 7.25,
    };
  }

  const padTop = Math.min(insets.top + 8, Math.floor(h * 0.36));
  const padBottom = Math.min(insets.bottom + 8, Math.floor(h * 0.24));

  return {
    paddingTopLeft: [padLeft, padTop],
    paddingBottomRight: [padRight, padBottom],
    maxZoom: 7.25,
  };
}

/**
 * Pixel shift between raw viewport center (W/2, H/2) and the visual center of the
 * unobstructed map area [left..W-right] x [top..H-bottom].
 * Positive dy means the visual center is lower than H/2 (because the header is taller than the bottom switcher).
 */
export function computeVisibleCenterOffset(insets: MapSafeInsets): { dx: number; dy: number } {
  return {
    dx: Math.round((insets.left - insets.right) / 2),
    dy: Math.round((insets.top - insets.bottom) / 2),
  };
}

/**
 * Checks whether a marker screen coordinate sits comfortably inside the unobstructed safe zone.
 */
export function isPointInSafeArea(
  x: number,
  y: number,
  viewportWidth: number,
  viewportHeight: number,
  insets: MapSafeInsets,
  margin = 36,
): boolean {
  return (
    x >= insets.left + margin &&
    x <= viewportWidth - insets.right - margin &&
    y >= insets.top + margin &&
    y <= viewportHeight - insets.bottom - margin
  );
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

/**
 * Computes an always-visible, never-clipped position for the clicked price marker popup card.
 * - On phones (<540px): docks cleanly centered above the bottom view switcher.
 * - On tablets & desktop (>=540px): tries Right -> Left -> Above -> Below the price marker,
 *   automatically flipping when space is insufficient and strictly clamping inside the visible safe area.
 */
export function computePopupPlacement({
  pinX,
  pinY,
  viewportWidth,
  viewportHeight,
  insets,
  cardWidth,
  cardHeight,
}: PopupPlacementInput): PopupPlacementResult {
  const edgeMargin = 12;
  const maxWidth = Math.max(240, viewportWidth - edgeMargin * 2);
  const w = Math.min(cardWidth > 0 ? cardWidth : DEFAULT_POPUP_WIDTH, maxWidth);
  const h = Math.min(cardHeight > 0 ? cardHeight : DEFAULT_POPUP_HEIGHT, Math.max(120, viewportHeight - 32));

  const safeTop = clamp(insets.top, edgeMargin, Math.max(edgeMargin, viewportHeight - h - edgeMargin));
  const safeBottom = clamp(
    viewportHeight - insets.bottom,
    safeTop + h,
    viewportHeight - edgeMargin,
  );
  const safeLeft = edgeMargin;
  const safeRight = Math.max(safeLeft + w, viewportWidth - insets.right);

  // Mobile phones: always dock full-width cleanly above the bottom switcher so it never clips
  if (viewportWidth < MOBILE_DOCK_BREAKPOINT) {
    const mobileWidth = Math.min(viewportWidth - edgeMargin * 2, 420);
    const left = Math.round((viewportWidth - mobileWidth) / 2);
    const top = Math.round(clamp(safeBottom - h, safeTop, viewportHeight - h - edgeMargin));
    return {
      left,
      top,
      width: mobileWidth,
      side: "docked",
      arrowOffset: null,
    };
  }

  // Price pill (.rv-pin) is centered on pinX and rises ~30px above pinY via translate(-50%, -100%)
  const pinHalfW = 46;
  const pinHeight = 32;
  const pinCenterY = pinY - pinHeight / 2;
  const gap = 14;

  const pinRoughlyInView =
    pinX >= -40 &&
    pinX <= viewportWidth + 40 &&
    pinY >= safeTop - 40 &&
    pinY <= viewportHeight + 40;

  if (pinRoughlyInView) {
    // 1. Try right of the price marker
    const rightLeft = pinX + pinHalfW + gap;
    if (rightLeft + w <= safeRight) {
      const top = Math.round(clamp(pinCenterY - h / 2, safeTop, safeBottom - h));
      const arrowOffset = Math.round(clamp(pinCenterY - top, 24, h - 24));
      return {
        left: Math.round(rightLeft),
        top,
        width: w,
        side: "right",
        arrowOffset,
      };
    }

    // 2. Try left of the price marker
    const leftX = pinX - pinHalfW - gap - w;
    if (leftX >= safeLeft) {
      const top = Math.round(clamp(pinCenterY - h / 2, safeTop, safeBottom - h));
      const arrowOffset = Math.round(clamp(pinCenterY - top, 24, h - 24));
      return {
        left: Math.round(leftX),
        top,
        width: w,
        side: "left",
        arrowOffset,
      };
    }

    // 3. Try above the price marker
    const aboveTop = pinY - pinHeight - gap - h;
    if (aboveTop >= safeTop) {
      const left = Math.round(clamp(pinX - w / 2, safeLeft, safeRight - w));
      const arrowOffset = Math.round(clamp(pinX - left, 24, w - 24));
      return {
        left,
        top: Math.round(aboveTop),
        width: w,
        side: "top",
        arrowOffset,
      };
    }

    // 4. Try below the price marker
    const belowTop = pinY + gap;
    if (belowTop + h <= safeBottom) {
      const left = Math.round(clamp(pinX - w / 2, safeLeft, safeRight - w));
      const arrowOffset = Math.round(clamp(pinX - left, 24, w - 24));
      return {
        left,
        top: Math.round(belowTop),
        width: w,
        side: "bottom",
        arrowOffset,
      };
    }
  }

  // 5. Fallback: strictly clamped inside the visible safe area nearest to the marker
  const fallbackLeft = Math.round(clamp(pinX - w / 2, safeLeft, safeRight - w));
  const fallbackTop = Math.round(clamp(pinCenterY - h / 2, safeTop, safeBottom - h));
  return {
    left: fallbackLeft,
    top: fallbackTop,
    width: w,
    side: "docked",
    arrowOffset: null,
  };
}
