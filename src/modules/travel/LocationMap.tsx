import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { OSM_CREDIT, OSM_URL } from "./ExploreMap";

interface Props {
  lat: number;
  lng: number;
  zoom?: number;
  /** when given, the marker can be dragged and the map clicked to move it */
  onChange?: (lat: number, lng: number) => void;
}

const DOT = () => L.divIcon({ className: "", iconSize: [0, 0], html: '<div class="rv-dot"></div>' });

export default function LocationMap({ lat, lng, zoom = 12, onChange }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const change = useRef(onChange);
  change.current = onChange;
  const editable = Boolean(onChange);

  useEffect(() => {
    const container = el.current;
    if (!container) return;
    let alive = true;
    const has = Boolean(lat && lng);
    const m = L.map(container, { zoomControl: true, scrollWheelZoom: editable, minZoom: 5, maxZoom: 18 }).setView(has ? [lat, lng] : [48.8, 31.2], has ? zoom : 6);
    L.tileLayer(OSM_URL, { attribution: OSM_CREDIT, className: "rv-map-tiles" }).addTo(m);
    const mk = L.marker(has ? [lat, lng] : [48.8, 31.2], { icon: DOT(), draggable: editable, opacity: has ? 1 : 0 }).addTo(m);
    if (editable) {
      mk.on("dragend", () => {
        const p = mk.getLatLng();
        change.current?.(p.lat, p.lng);
      });
      m.on("click", (e) => change.current?.(e.latlng.lat, e.latlng.lng));
    }
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        if (!alive || !container.isConnected || map.current !== m) return;
        const internal = m as unknown as { _mapPane?: HTMLElement; _animatingZoom?: boolean };
        if (!internal._mapPane || internal._animatingZoom) return;
        m.invalidateSize({ animate: false });
      });
      ro.observe(container);
    }
    map.current = m;
    marker.current = mk;
    return () => {
      alive = false;
      ro?.disconnect();
      map.current = null;
      marker.current = null;
      const internal = m as unknown as {
        _animatingZoom?: boolean;
        _zoomAnimated?: boolean;
        _onZoomTransitionEnd?: () => void;
      };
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
    // the map is created once; position updates are applied below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map.current || !marker.current || !lat || !lng || !el.current?.isConnected) return;
    marker.current.setLatLng([lat, lng]).setOpacity(1);
    const here = map.current.getCenter();
    if (Math.abs(here.lat - lat) > 0.02 || Math.abs(here.lng - lng) > 0.02) {
      map.current.flyTo([lat, lng], zoom, { duration: 0.8 });
    } else if (!map.current.getBounds().contains([lat, lng])) {
      map.current.panTo([lat, lng]);
    }
  }, [lat, lng, zoom]);

  return <div ref={el} className="size-full" role="application" aria-label="Розташування на карті" />;
}
