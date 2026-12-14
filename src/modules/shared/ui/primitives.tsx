import { Link } from "@tanstack/react-router";
import { Minus, Plus, FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { BOOKING_LABELS, COMMISSION_STATUS_LABELS, STATUS_LABELS } from "../catalog";
import type { BookingStatus, CommissionEntryStatus, ListingStatus } from "../types";

export function Logo({ sub, light = false, to = "/" }: { sub?: string; light?: boolean; to?: "/" | "/host" | "/control" }) {
  return (
    <Link to={to} className="flex items-center gap-2.5" aria-label="ROVVELA">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-forest-deep">
        <svg viewBox="0 0 64 64" className="size-6" aria-hidden>
          <path d="M12 46 26 22l9 14 5-7 12 17z" fill="none" stroke="var(--ink-foreground)" strokeWidth="4.5" strokeLinejoin="round" />
          <circle cx="46" cy="18" r="4.5" fill="var(--ember)" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className={cn("font-display text-[15px] font-semibold tracking-[0.22em]", light ? "text-ink-foreground" : "text-foreground")}>
          ROVVELA
        </span>
        {sub && <span className={cn("mt-1 text-[10px] font-medium tracking-[0.28em]", light ? "text-ember" : "text-muted-foreground")}>{sub}</span>}
      </span>
    </Link>
  );
}

export type Tone = "success" | "warning" | "info" | "danger" | "neutral" | "ember";

const TONE: Record<Tone, string> = {
  success: "bg-success/12 text-success border-success/25",
  warning: "bg-warning/15 text-ember-foreground border-warning/35",
  info: "bg-info/10 text-info border-info/25",
  danger: "bg-destructive/10 text-destructive border-destructive/25",
  neutral: "bg-muted text-muted-foreground border-border",
  ember: "bg-ember/20 text-ember-foreground border-ember/40",
};

export function Pill({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", TONE[tone], className)}>
      <span className="size-1.5 rounded-full bg-current opacity-70" />
      {children}
    </span>
  );
}

const LISTING_TONE: Record<ListingStatus, Tone> = {
  demo: "ember",
  draft: "neutral",
  pending: "warning",
  moderation: "warning",
  approved: "info",
  published: "success",
  needs_fixes: "ember",
  rejected: "danger",
  paused: "info",
  blocked: "danger",
  archived: "neutral",
  deleted: "danger",
};
const BOOKING_TONE: Record<BookingStatus, Tone> = {
  awaiting_payment: "neutral",
  pending: "warning",
  confirmed: "info",
  checked_in: "info",
  awaiting_stay_confirmation: "ember",
  completed: "success",
  needs_review: "danger",
  no_show: "danger",
  early_checkout: "warning",
  rejected: "danger",
  cancelled: "neutral",
};

const COMMISSION_TONE: Record<CommissionEntryStatus, Tone> = {
  unpaid: "warning",
  accrued: "warning",
  partial: "info",
  partially_paid: "info",
  paid: "success",
  overdue: "danger",
  waived: "neutral",
  adjusted: "ember",
  disputed: "danger",
  cancelled: "neutral",
};

export const ListingStatusPill = ({ status }: { status: ListingStatus }) => (
  <Pill tone={LISTING_TONE[status]}>{STATUS_LABELS[status]}</Pill>
);
export const BookingStatusPill = ({ status }: { status: BookingStatus }) => (
  <Pill tone={BOOKING_TONE[status]}>{BOOKING_LABELS[status]}</Pill>
);
export const CommissionStatusPill = ({ status }: { status: CommissionEntryStatus }) => (
  <Pill tone={COMMISSION_TONE[status]}>{COMMISSION_STATUS_LABELS[status]}</Pill>
);

export function DemoTag({ children = "Демо-дані", className }: { children?: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border border-ember/50 bg-ember/15 px-2 py-0.5 text-[11px] font-medium text-ember-foreground", className)}>
      <FlaskConical className="size-3" />
      {children}
    </span>
  );
}

export function Panel({ title, action, children, className, bodyClass }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn("rounded-xl border bg-card shadow-(--shadow-card)", className)}>
      {(title || action) && (
        <header className="flex min-h-12 items-center justify-between gap-3 border-b px-4 py-2.5">
          <h2 className="min-w-0 truncate font-sans text-sm font-semibold tracking-normal">{title}</h2>
          <div className="shrink-0">{action}</div>
        </header>
      )}
      <div className={cn("p-4", bodyClass)}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, icon, tone = "neutral" }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: "neutral" | "accent" | "dark" }) {
  return (
    <div
      className={cn(
        "animate-rise rounded-xl border p-4 shadow-(--shadow-card)",
        tone === "dark" ? "border-forest-deep bg-forest-deep text-ink-foreground" : tone === "accent" ? "border-ember/40 bg-ember/12" : "bg-card",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={cn("truncate text-xs font-medium", tone === "dark" ? "text-ink-muted" : "text-muted-foreground")}>{label}</span>
        {icon && <span className={cn("shrink-0 [&_svg]:size-4", tone === "dark" ? "text-ember" : "text-muted-foreground")}>{icon}</span>}
      </div>
      <div className="tabular mt-2 font-display text-2xl font-semibold tracking-tight">{value}</div>
      {hint && <div className={cn("mt-1 text-xs", tone === "dark" ? "text-ink-muted" : "text-muted-foreground")}>{hint}</div>}
    </div>
  );
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string | undefined; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-destructive">{error}</span> : hint ? <span className="mt-1 block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export const inputClass =
  "h-10 w-full rounded-md border border-input bg-card px-3 text-sm outline-hidden transition-colors placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/25";

export function Stepper({ label, value, onChange, min = 0, max = 50 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2.5">
      <span className="min-w-0 text-sm font-medium">{label}</span>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" aria-label={`Зменшити: ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} className="grid size-8 place-items-center rounded-full border transition-colors hover:bg-accent disabled:opacity-40">
          <Minus className="size-3.5" />
        </button>
        <span className="tabular w-7 text-center text-sm font-semibold">{value}</span>
        <button type="button" aria-label={`Збільшити: ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} className="grid size-8 place-items-center rounded-full border transition-colors hover:bg-accent disabled:opacity-40">
          <Plus className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name.split(" ").map((p) => p[0] ?? "").join("").slice(0, 2);
  return (
    <span className={cn("grid size-8 shrink-0 place-items-center rounded-full bg-sand text-xs font-semibold text-forest-deep", className)}>
      {initials}
    </span>
  );
}

export function KV({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{k}</span>
      <span className="min-w-0 break-words font-medium">{children}</span>
    </div>
  );
}
