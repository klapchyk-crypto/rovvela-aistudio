import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Search } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sort?: (row: T) => string | number;
  className?: string;
  /** hidden below the md breakpoint */
  wide?: boolean;
}

export interface TableFilter<T> {
  key: string;
  label: string;
  options: { value: string; label: string }[];
  get: (row: T) => string;
}

interface Props<T> {
  rows: T[];
  columns: Column<T>[];
  getId: (row: T) => string;
  search?: (row: T) => string;
  searchPlaceholder?: string;
  filters?: TableFilter<T>[];
  initialQuery?: string;
  initialFilters?: Record<string, string>;
  pageSize?: number;
  onRowClick?: (row: T) => void;
  toolbar?: ReactNode;
  empty?: string;
}

export const selectClass =
  "h-9 max-w-full rounded-md border border-input bg-card px-2.5 text-sm outline-hidden focus:border-ring focus:ring-2 focus:ring-ring/25";

export function DataTable<T>({ rows, columns, getId, search, searchPlaceholder = "Пошук…", filters = [], initialQuery = "", initialFilters = {}, pageSize = 8, onRowClick, toolbar, empty = "Нічого не знайдено" }: Props<T>) {
  const [q, setQ] = useState(initialQuery);
  const [active, setActive] = useState<Record<string, string>>(initialFilters);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);

  useEffect(() => setQ(initialQuery), [initialQuery]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = rows.filter((r) => {
      if (needle && search && !search(r).toLowerCase().includes(needle)) return false;
      return filters.every((f) => {
        const v = active[f.key];
        return !v || f.get(r) === v;
      });
    });
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      const get = col?.sort;
      if (get) {
        out = [...out].sort((a, b) => {
          const x = get(a);
          const y = get(b);
          return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "uk")) * sort.dir;
        });
      }
    }
    return out;
  }, [rows, q, active, sort, search, filters, columns]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * pageSize, current * pageSize + pageSize);

  return (
    <div className="rounded-xl border bg-card shadow-(--shadow-card)">
      <div className="flex flex-col gap-2 border-b p-3 lg:flex-row lg:items-center">
        {search && (
          <div className="relative min-w-0 flex-1 lg:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="h-9 w-full rounded-md border border-input bg-card pl-8 pr-3 text-sm outline-hidden focus:border-ring focus:ring-2 focus:ring-ring/25"
            />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {filters.map((f) => (
            <select
              key={f.key}
              aria-label={f.label}
              value={active[f.key] ?? ""}
              onChange={(e) => {
                setActive((a) => ({ ...a, [f.key]: e.target.value }));
                setPage(0);
              }}
              className={selectClass}
            >
              <option value="">{f.label}: усі</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          ))}
        </div>
        {toolbar && <div className="flex flex-wrap items-center gap-2 lg:ml-auto">{toolbar}</div>}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-xs text-muted-foreground">
              {columns.map((c) => (
                <th key={c.key} className={cn("whitespace-nowrap px-3 py-2.5 font-medium", c.wide && "hidden md:table-cell", c.className)}>
                  {c.sort ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 hover:text-foreground"
                      onClick={() => setSort((s) => (s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 }))}
                    >
                      {c.header}
                      {sort?.key === c.key ? (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ChevronsUpDown className="size-3 opacity-50" />}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr
                key={getId(r)}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={cn("border-b last:border-0 transition-colors", onRowClick && "cursor-pointer hover:bg-accent/50")}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-3 py-2.5 align-middle", c.wide && "hidden md:table-cell", c.className)}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-3 py-10 text-center text-muted-foreground">{empty}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between gap-3 border-t px-3 py-2.5 text-xs text-muted-foreground">
        <span className="tabular">
          {filtered.length === 0 ? "0 записів" : `${current * pageSize + 1}–${Math.min(filtered.length, (current + 1) * pageSize)} із ${filtered.length}`}
        </span>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Попередня сторінка" disabled={current === 0} onClick={() => setPage(current - 1)} className="grid size-8 place-items-center rounded-md border hover:bg-accent disabled:opacity-40">
            <ChevronLeft className="size-4" />
          </button>
          <span className="tabular px-2">{current + 1} / {pages}</span>
          <button type="button" aria-label="Наступна сторінка" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="grid size-8 place-items-center rounded-md border hover:bg-accent disabled:opacity-40">
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
