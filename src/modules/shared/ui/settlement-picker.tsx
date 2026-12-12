import { Loader2, MapPin, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  getLoadedUkraineGeo,
  loadUkraineGeoCatalog,
  searchUkraineLocations,
  settlementShortType,
  type GeoSearchItem,
  type GeoSettlement,
  type UkraineGeoIndex,
} from "../ukraine-geo";
import { inputClass } from "./primitives";

/**
 * Lazily loads the full ~29,711-settlement Ukraine catalog once and caches it in memory.
 */
export function useUkraineGeo(): {
  index: UkraineGeoIndex | null;
  loading: boolean;
  error: string | null;
} {
  const [index, setIndex] = useState<UkraineGeoIndex | null>(() => getLoadedUkraineGeo());
  const [loading, setLoading] = useState(() => !getLoadedUkraineGeo());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (index) return;
    let active = true;
    setLoading(true);
    void loadUkraineGeoCatalog()
      .then((loaded) => {
        if (!active) return;
        setIndex(loaded);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Помилка завантаження бази");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [index]);

  return { index, loading, error };
}

interface SettlementPickerProps {
  value: string;
  regionId?: string;
  placeholder?: string;
  onChangeText: (text: string) => void;
  onSelect: (settlement: GeoSettlement) => void;
  ariaLabel?: string;
}

/**
 * Autocomplete input connected to the full Ukraine settlements catalog (KATOTTG + OSM + GeoNames).
 * Used in HOST ListingWizard so any city, town, village, or resort can be selected with exact coordinates.
 */
export function SettlementPicker({
  value,
  regionId,
  placeholder = "Почніть вводити місто, селище або село (напр. Космач)",
  onChangeText,
  onSelect,
  ariaLabel = "Населений пункт",
}: SettlementPickerProps) {
  const { index, loading } = useUkraineGeo();
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const items: GeoSearchItem[] = useMemo(() => {
    if (!index) return [];
    const primary = searchUkraineLocations(index, value, {
      regionId: regionId || undefined,
      includeRegions: false,
      limit: 10,
    });
    // If host typed a village name from another oblast while an oblast is already selected,
    // also search nationwide so they are never stuck!
    if (primary.length === 0 && regionId && value.trim().length >= 2) {
      return searchUkraineLocations(index, value, {
        includeRegions: false,
        limit: 10,
      });
    }
    return primary;
  }, [index, value, regionId]);

  useEffect(() => {
    setActiveIdx(0);
  }, [value, regionId]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const pick = (item: GeoSearchItem) => {
    if (item.settlement) {
      onSelect(item.settlement);
    } else {
      onChangeText(item.name);
    }
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          value={value}
          placeholder={placeholder}
          className={cn(inputClass, "pr-8")}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChangeText(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!open || items.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIdx((i) => (i + 1) % items.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIdx((i) => (i - 1 + items.length) % items.length);
            } else if (e.key === "Enter") {
              const target = items[activeIdx];
              if (target) {
                e.preventDefault();
                pick(target);
              }
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
        {loading ? (
          <Loader2 className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        ) : value ? (
          <button
            type="button"
            aria-label="Очистити населений пункт"
            onClick={() => {
              onChangeText("");
              setOpen(true);
            }}
            className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-40 mt-1 max-h-64 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg"
        >
          {loading && !index ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">
              Завантажуємо довідник населених пунктів України…
            </div>
          ) : items.length === 0 ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">
              Населений пункт не знайдено. Перевірте написання або спробуйте ввести назву українською, російською чи латиницею.
            </div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(item)}
                className={cn(
                  "flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors",
                  idx === activeIdx ? "bg-accent text-accent-foreground" : "hover:bg-accent/60",
                )}
              >
                <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {item.type ? `${settlementShortType(item.type)} ` : ""}
                    {item.name}
                  </span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {item.subtitle}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
