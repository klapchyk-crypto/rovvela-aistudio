import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, Minus, Plus, Maximize } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { groupDigits } from "@/modules/shared/format";
import type { Listing } from "@/modules/shared/types";
import {
  computeDefaultSafeInsets,
  computeSafeUkraineFitOptions,
  computeVisibleCenterOffset,
  isPointInSafeArea,
  UKRAINE_BOUNDS,
  UKRAINE_CENTER,
  UKRAINE_MAX_BOUNDS,
  type MapSafeInsets,
  type SelectedPinScreenPosition,
} from "./map-geometry";

export interface MapFocus {
  lat: number;
  lng: number;
  zoom: number;
  key: number;
}

export interface MapSelectedPlace {
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  radiusKm?: number;
}

interface Props {
  listings: Listing[];
  selectedId: string | null;
  favorites: string[];
  focus: MapFocus | null;
  selectedPlace?: MapSelectedPlace | null;
  safeInsets?: MapSafeInsets;
  onSelect: (id: string | null) => void;
  onSelectedPinPosition?: (pos: SelectedPinScreenPosition | null) => void;
}

export const OSM_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const OSM_CREDIT = "© OpenStreetMap contributors";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface MarkerEntry {
  marker: L.Marker;
  lat: number;
  lng: number;
  price: number;
  title: string;
}

interface LeafletInternalMap {
  _mapPane?: HTMLElement;
  _animatingZoom?: boolean;
  _zoomAnimated?: boolean;
  _onZoomTransitionEnd?: () => void;
}

function isMapInteractive(m: L.Map | null, container: HTMLDivElement | null): m is L.Map {
  if (!m || !container || !container.isConnected) return false;
  const internal = m as unknown as LeafletInternalMap;
  return Boolean(internal._mapPane && !internal._animatingZoom);
}

export default function ExploreMap({
  listings,
  selectedId,
  favorites,
  focus,
  selectedPlace,
  safeInsets,
  onSelect,
  onSelectedPinPosition,
}: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const placeLayer = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, MarkerEntry>>(new Map());
  const me = useRef<L.Marker | null>(null);

  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const onPinPosRef = useRef(onSelectedPinPosition);
  onPinPosRef.current = onSelectedPinPosition;
  const listingsRef = useRef(listings);
  listingsRef.current = listings;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const favoritesRef = useRef(favorites);
  favoritesRef.current = favorites;
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const insetsRef = useRef<MapSafeInsets | undefined>(safeInsets);
  insetsRef.current = safeInsets;

  const userMovedRef = useRef(false);
  const programmaticMoveRef = useRef(false);
  const programmaticTimerRef = useRef<number | null>(null);
  const lastPinTapRef = useRef(0);
  const lastReportedPosRef = useRef<string>("");

  const markProgrammaticMove = useCallback((durationMs: number) => {
    programmaticMoveRef.current = true;
    if (programmaticTimerRef.current !== null) {
      window.clearTimeout(programmaticTimerRef.current);
    }
    programmaticTimerRef.current = window.setTimeout(() => {
      programmaticTimerRef.current = null;
      programmaticMoveRef.current = false;
    }, durationMs);
  }, []);

  const getInsets = useCallback((container: HTMLDivElement): MapSafeInsets => {
    const w = container.clientWidth || window.innerWidth || 1024;
    const h = container.clientHeight || window.innerHeight || 768;
    return insetsRef.current ?? computeDefaultSafeInsets(w, h);
  }, []);

  const emitSelectedPinPosition = useCallback(() => {
    const cb = onPinPosRef.current;
    if (!cb) return;
    const m = map.current;
    const container = el.current;
    const id = selectedIdRef.current;
    if (!id || !m || !container || !container.isConnected) {
      if (lastReportedPosRef.current !== "null") {
        lastReportedPosRef.current = "null";
        cb(null);
      }
      return;
    }
    const listing = listingsRef.current.find((x) => x.id === id);
    if (!listing) {
      if (lastReportedPosRef.current !== "null") {
        lastReportedPosRef.current = "null";
        cb(null);
      }
      return;
    }
    const internal = m as unknown as LeafletInternalMap;
    if (!internal._mapPane) return;

    const pt = m.latLngToContainerPoint([listing.lat, listing.lng]);
    const rect = container.getBoundingClientRect();
    const viewportWidth = window.innerWidth || container.clientWidth;
    const viewportHeight = window.innerHeight || container.clientHeight;
    const next: SelectedPinScreenPosition = {
      id: listing.id,
      x: Math.round(rect.left + pt.x),
      y: Math.round(rect.top + pt.y),
      viewportWidth,
      viewportHeight,
    };
    const key = `${next.id}:${next.x}:${next.y}:${next.viewportWidth}:${next.viewportHeight}`;
    if (key !== lastReportedPosRef.current) {
      lastReportedPosRef.current = key;
      cb(next);
    }
  }, []);

  const offsetTargetForVisibleArea = useCallback(
    (m: L.Map, container: HTMLDivElement, lat: number, lng: number, zoom: number): L.LatLng => {
      const insets = getInsets(container);
      const { dx, dy } = computeVisibleCenterOffset(insets);
      const projected = m.project([lat, lng], zoom);
      // Shift map center in the opposite direction so [lat, lng] renders at (W/2 + dx, H/2 + dy)
      return m.unproject(L.point(projected.x - dx, projected.y - dy), zoom);
    },
    [getInsets],
  );

  const fitUkraine = useCallback(
    (animate: boolean) => {
      const m = map.current;
      const container = el.current;
      if (!container || !isMapInteractive(m, container)) return;
      markProgrammaticMove(animate ? 980 : 120);
      m.invalidateSize({ animate: false, pan: false });
      const size = m.getSize();
      if (size.x < 160 || size.y < 160) return;

      const insets = getInsets(container);
      const fitOpts = computeSafeUkraineFitOptions(size.x, size.y, insets);

      if (animate) {
        m.flyToBounds(UKRAINE_BOUNDS, {
          paddingTopLeft: fitOpts.paddingTopLeft,
          paddingBottomRight: fitOpts.paddingBottomRight,
          maxZoom: fitOpts.maxZoom,
          duration: 0.9,
        });
      } else {
        m.fitBounds(UKRAINE_BOUNDS, {
          paddingTopLeft: fitOpts.paddingTopLeft,
          paddingBottomRight: fitOpts.paddingBottomRight,
          maxZoom: fitOpts.maxZoom,
          animate: false,
        });
      }
      emitSelectedPinPosition();
    },
    [emitSelectedPinPosition, getInsets, markProgrammaticMove],
  );

  useEffect(() => {
    const container = el.current;
    if (!container) return;
    let alive = true;
    let settleRaf = 0;
    let orientationTimer: number | null = null;
    let resizeTimer: number | null = null;

    const m = L.map(container, {
      zoomControl: false,
      minZoom: 4.5,
      maxZoom: 17,
      zoomSnap: 0.25,
      wheelPxPerZoomLevel: 110,
      maxBounds: UKRAINE_MAX_BOUNDS,
      maxBoundsViscosity: 0.65,
    });

    markProgrammaticMove(140);
    m.invalidateSize({ animate: false, pan: false });
    const mapSize = m.getSize();
    if (mapSize.x >= 160 && mapSize.y >= 160) {
      const initialFit = computeSafeUkraineFitOptions(
        mapSize.x,
        mapSize.y,
        getInsets(container),
      );
      m.fitBounds(UKRAINE_BOUNDS, {
        paddingTopLeft: initialFit.paddingTopLeft,
        paddingBottomRight: initialFit.paddingBottomRight,
        maxZoom: initialFit.maxZoom,
        animate: false,
      });
    } else {
      m.setView(UKRAINE_CENTER, 6, { animate: false });
    }

    L.tileLayer(OSM_URL, {
      attribution: OSM_CREDIT,
      className: "rv-map-tiles",
      maxZoom: 19,
    }).addTo(m);
    placeLayer.current = L.layerGroup().addTo(m);
    layer.current = L.layerGroup().addTo(m);

    m.on("dragstart", () => {
      if (!programmaticMoveRef.current) userMovedRef.current = true;
    });
    m.on("zoomstart", () => {
      if (!programmaticMoveRef.current) userMovedRef.current = true;
    });

    m.on("click", (e: L.LeafletMouseEvent) => {
      // Never dismiss the popup if this click originated from a price marker or the popup itself
      if (performance.now() - lastPinTapRef.current < 180) return;
      const target = e.originalEvent?.target as HTMLElement | null;
      if (target?.closest("[data-pin]") || target?.closest("[data-testid='map-card']")) return;
      selectRef.current(null);
    });

    const syncPinPosition = () => {
      if (!alive || map.current !== m) return;
      emitSelectedPinPosition();
    };
    m.on("move", syncPinPosition);
    m.on("zoom", syncPinPosition);
    m.on("moveend", syncPinPosition);
    m.on("zoomend", syncPinPosition);

    const handleContainerResize = (recenterOverview: boolean) => {
      if (!alive || !isMapInteractive(m, container) || map.current !== m) return;
      m.invalidateSize({ animate: false, pan: false });
      if (recenterOverview && !userMovedRef.current && !focusRef.current && !selectedIdRef.current) {
        fitUkraine(false);
      } else {
        emitSelectedPinPosition();
      }
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        if (!alive || !container.isConnected || map.current !== m) return;
        handleContainerResize(true);
        if (resizeTimer !== null) window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => {
          resizeTimer = null;
          handleContainerResize(true);
        }, 120);
      });
      ro.observe(container);
    }

    const onWindowResize = () => handleContainerResize(true);
    const onOrientationChange = () => {
      // Mobile/tablet browsers often finalize viewport dimensions 120-260ms after orientationchange
      if (orientationTimer !== null) window.clearTimeout(orientationTimer);
      orientationTimer = window.setTimeout(() => {
        orientationTimer = null;
        handleContainerResize(true);
      }, 220);
    };

    window.addEventListener("resize", onWindowResize, { passive: true });
    window.addEventListener("orientationchange", onOrientationChange);

    map.current = m;

    // Re-center once after initial paint so measured CSS layout & header height are honored
    settleRaf = window.requestAnimationFrame(() => {
      if (!alive || map.current !== m) return;
      if (!userMovedRef.current && !focusRef.current && !selectedIdRef.current) {
        fitUkraine(false);
      } else {
        m.invalidateSize({ animate: false, pan: false });
        emitSelectedPinPosition();
      }
    });

    return () => {
      alive = false;
      if (settleRaf) window.cancelAnimationFrame(settleRaf);
      if (orientationTimer !== null) window.clearTimeout(orientationTimer);
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = null;
      }
      programmaticMoveRef.current = false;
      ro?.disconnect();
      window.removeEventListener("resize", onWindowResize);
      window.removeEventListener("orientationchange", onOrientationChange);
      markersRef.current.clear();
      lastReportedPosRef.current = "";
      map.current = null;
      layer.current = null;
      placeLayer.current = null;
      me.current = null;
      const internal = m as unknown as LeafletInternalMap;
      internal._animatingZoom = false;
      internal._zoomAnimated = false;
      internal._onZoomTransitionEnd = () => {};
      try {
        m.stop();
        m.off();
        m.remove();
      } catch {
        // Ignore teardown errors if DOM node was already detached
      }
    };
  }, [emitSelectedPinPosition, fitUkraine, getInsets, markProgrammaticMove]);

  // Re-center Ukraine cleanly whenever measured header/footer safe insets change in overview mode
  const insetsKey = safeInsets
    ? `${safeInsets.top}:${safeInsets.bottom}:${safeInsets.left}:${safeInsets.right}`
    : "";
  useEffect(() => {
    if (!insetsKey || !map.current || !el.current) return;
    if (!userMovedRef.current && !focusRef.current && !selectedIdRef.current) {
      fitUkraine(false);
    } else {
      emitSelectedPinPosition();
    }
  }, [insetsKey, fitUkraine, emitSelectedPinPosition]);

  // Reconcile price markers persistently without tearing down DOM nodes on selection changes
  useEffect(() => {
    const group = layer.current;
    const m = map.current;
    if (!group || !m) return;

    const existing = markersRef.current;
    const nextIds = new Set(listings.map((l) => l.id));

    for (const [id, entry] of existing.entries()) {
      if (!nextIds.has(id)) {
        group.removeLayer(entry.marker);
        existing.delete(id);
      }
    }

    for (const l of listings) {
      const active = l.id === selectedIdRef.current;
      const isFav = favoritesRef.current.includes(l.id);
      const cls = `rv-pin${active ? " is-active" : ""}${isFav ? " is-fav" : ""}`;
      const current = existing.get(l.id);

      if (
        current &&
        current.lat === l.lat &&
        current.lng === l.lng &&
        current.price === l.price &&
        current.title === l.title
      ) {
        continue;
      }

      if (current) {
        group.removeLayer(current.marker);
        existing.delete(l.id);
      }

      const marker = L.marker([l.lat, l.lng], {
        icon: L.divIcon({
          className: "rv-pin-host",
          iconSize: [0, 0],
          iconAnchor: [0, 0],
          html: `<div class="${cls}" data-pin="${escapeHtml(l.id)}" role="button" aria-label="${escapeHtml(l.title)} — ${groupDigits(l.price)} ₴">${groupDigits(l.price)} ₴</div>`,
        }),
        zIndexOffset: active ? 1000 : 0,
        title: l.title,
        keyboard: true,
        riseOnHover: true,
        riseOffset: 500,
      });

      marker.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        lastPinTapRef.current = performance.now();
        selectRef.current(l.id);
      });

      marker.addTo(group);
      existing.set(l.id, {
        marker,
        lat: l.lat,
        lng: l.lng,
        price: l.price,
        title: l.title,
      });
    }

    emitSelectedPinPosition();
  }, [listings, emitSelectedPinPosition]);

  // Update active & favorite visual state in place (never recreates markers during a click/tap)
  useEffect(() => {
    for (const [id, entry] of markersRef.current.entries()) {
      const active = id === selectedId;
      const isFav = favorites.includes(id);
      entry.marker.setZIndexOffset(active ? 1000 : 0);
      const pinEl = entry.marker.getElement()?.querySelector<HTMLElement>(".rv-pin");
      if (pinEl) {
        pinEl.classList.toggle("is-active", active);
        pinEl.classList.toggle("is-fav", isFav);
      }
    }
  }, [selectedId, favorites, listings]);

  useEffect(() => {
    const group = placeLayer.current;
    if (!group || !map.current) return;
    group.clearLayers();
    if (!selectedPlace) return;

    if (selectedPlace.radiusKm && selectedPlace.radiusKm > 0) {
      L.circle([selectedPlace.lat, selectedPlace.lng], {
        radius: selectedPlace.radiusKm * 1000,
        color: "#225740",
        weight: 1.5,
        opacity: 0.55,
        fillColor: "#225740",
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(group);
    }

    const labelHtml = `<div style="transform:translate(-50%,-125%);white-space:nowrap;pointer-events:none;background:rgba(20,38,30,0.92);color:#fff;padding:3px 9px;border-radius:9999px;font-size:11px;font-weight:600;box-shadow:0 4px 12px rgba(0,0,0,0.22);border:1px solid rgba(255,255,255,0.2)">${escapeHtml(selectedPlace.name)}</div>`;
    L.marker([selectedPlace.lat, selectedPlace.lng], {
      icon: L.divIcon({ className: "", iconSize: [0, 0], html: '<div class="rv-dot"></div>' }),
      interactive: false,
      zIndexOffset: 400,
    }).addTo(group);
    L.marker([selectedPlace.lat, selectedPlace.lng], {
      icon: L.divIcon({ className: "", iconSize: [0, 0], html: labelHtml }),
      interactive: false,
      zIndexOffset: 410,
    }).addTo(group);
  }, [selectedPlace]);

  // On marker selection: immediately report pin coordinates and pan only if pin sits near edges/header
  useEffect(() => {
    const m = map.current;
    const container = el.current;
    if (!selectedId) {
      emitSelectedPinPosition();
      return;
    }
    const l = listingsRef.current.find((x) => x.id === selectedId);
    if (!l || !container || !isMapInteractive(m, container)) {
      emitSelectedPinPosition();
      return;
    }

    emitSelectedPinPosition();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const insets = getInsets(container);
    const pt = m.latLngToContainerPoint([l.lat, l.lng]);

    if (!isPointInSafeArea(pt.x, pt.y, w, h, insets, 44)) {
      const target = offsetTargetForVisibleArea(m, container, l.lat, l.lng, m.getZoom());
      markProgrammaticMove(500);
      m.panTo(target, { animate: true, duration: 0.45 });
      window.setTimeout(() => {
        emitSelectedPinPosition();
      }, 480);
    }
  }, [selectedId, emitSelectedPinPosition, getInsets, markProgrammaticMove, offsetTargetForVisibleArea]);

  // Fly to search destination centered inside the unobstructed visible map region
  useEffect(() => {
    const m = map.current;
    const container = el.current;
    if (focus && container && isMapInteractive(m, container)) {
      const target = offsetTargetForVisibleArea(m, container, focus.lat, focus.lng, focus.zoom);
      markProgrammaticMove(1080);
      m.flyTo(target, focus.zoom, { duration: 1.0 });
    }
  }, [focus, markProgrammaticMove, offsetTargetForVisibleArea]);

  const locate = () => {
    if (!("geolocation" in navigator)) {
      toast.error("Браузер не підтримує визначення положення");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const m = map.current;
        const container = el.current;
        if (!container || !isMapInteractive(m, container)) return;
        const at: L.LatLngExpression = [pos.coords.latitude, pos.coords.longitude];
        me.current?.remove();
        me.current = L.marker(at, {
          icon: L.divIcon({ className: "", iconSize: [0, 0], html: '<div class="rv-dot"></div>' }),
          interactive: false,
        }).addTo(m);
        userMovedRef.current = true;
        const target = offsetTargetForVisibleArea(
          m,
          container,
          pos.coords.latitude,
          pos.coords.longitude,
          11,
        );
        m.flyTo(target, 11, { duration: 1.1 });
      },
      () => toast.error("Не вдалося визначити ваше положення"),
      { timeout: 8000 },
    );
  };

  const resetUkraineView = () => {
    userMovedRef.current = false;
    fitUkraine(true);
  };

  const btn = "grid size-10 place-items-center transition-colors hover:bg-accent";
  return (
    <div className="absolute inset-0">
      <div ref={el} className="absolute inset-0 z-0" role="application" aria-label="Карта об'єктів" />
      <div className="absolute right-3 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-2 sm:bottom-8 sm:right-5 sm:top-auto sm:translate-y-0">
        <div className="glass flex flex-col divide-y overflow-hidden rounded-xl">
          <button type="button" className={btn} aria-label="Наблизити" onClick={() => map.current?.zoomIn()}>
            <Plus className="size-4" />
          </button>
          <button type="button" className={btn} aria-label="Віддалити" onClick={() => map.current?.zoomOut()}>
            <Minus className="size-4" />
          </button>
        </div>
        <button
          type="button"
          className={`glass rounded-xl ${btn}`}
          aria-label="Показати всю Україну"
          onClick={resetUkraineView}
        >
          <Maximize className="size-4" />
        </button>
        <button type="button" className={`glass rounded-xl ${btn}`} aria-label="Моє положення" onClick={locate}>
          <LocateFixed className="size-4" />
        </button>
      </div>
    </div>
  );
}
