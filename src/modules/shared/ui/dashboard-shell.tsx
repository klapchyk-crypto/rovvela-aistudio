import { Link, useHydrated, useLocation, type LinkProps } from "@tanstack/react-router";
import { ArrowUpRight, Database, FileText, KeyRound, Menu, ShieldAlert, ShieldCheck, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { verifyServerAdminAccess } from "@/lib/commercial-client";
import {
  fetchAuthProviderAvailability,
  type AuthProviderAvailability,
} from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { ROLE_LABELS } from "../catalog";
import { CURRENT_HOST_LEGAL_VERSION } from "../legal-defaults";
import {
  acceptHostLegalAgreement,
  currentUser,
  loginWithGoogle,
  seedDatabase,
  setRole,
  useApp,
  useAuthSession,
} from "../store";
import type { Role } from "../types";
import { DemoTag, Logo } from "./primitives";
import { EmailVerificationCard } from "./email-verification-card";
import { RoleMenu } from "./role-menu";

export interface NavItem {
  to: NonNullable<LinkProps["to"]>;
  label: string;
  icon: LucideIcon;
  badge?: number;
  group?: string;
}

interface Props {
  product: "HOST" | "CONTROL";
  home: "/host" | "/control";
  role: Role;
  nav: NavItem[];
  topbar?: ReactNode;
  children: ReactNode;
}

function NavList({ nav, home, pathname, onNavigate }: { nav: NavItem[]; home: string; pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-0.5">
      {nav.map((item, i) => {
        const active = item.to === home ? pathname === home || pathname === `${home}/` : pathname.startsWith(String(item.to));
        const Icon = item.icon;
        return (
          <div key={String(item.to)}>
            {item.group && <div className={cn("px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-muted/70", i > 0 && "pt-4")}>{item.group}</div>}
            <Link
              to={item.to}
              {...(onNavigate ? { onClick: onNavigate } : {})}
              className={cn(
                "group relative flex h-9 items-center gap-2.5 rounded-md px-3 text-sm transition-colors",
                active ? "bg-ink-foreground/10 font-medium text-ink-foreground" : "text-ink-muted hover:bg-ink-foreground/5 hover:text-ink-foreground",
              )}
            >
              {active && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-ember" />}
              <Icon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.badge ? <span className="tabular rounded-full bg-ember px-1.5 py-px text-[11px] font-semibold text-ember-foreground">{item.badge}</span> : null}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}

export function DashboardShell({ product, home, role, nav, topbar, children }: Props) {
  const hydrated = useHydrated();
  const app = useApp();
  const session = useAuthSession();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hostAgreed, setHostAgreed] = useState(false);
  const [providers, setProviders] = useState<AuthProviderAvailability | null>(null);
  const [serverAdminDenied, setServerAdminDenied] = useState(false);
  const [serverAdminReason, setServerAdminReason] = useState("");
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (session.uid || import.meta.env.MODE === "test") return;
    let active = true;
    void fetchAuthProviderAvailability().then((res) => {
      if (active) setProviders(res);
    });
    return () => {
      active = false;
    };
  }, [session.uid]);

  useEffect(() => {
    if (
      role !== "admin" ||
      !session.uid ||
      !session.emailVerified ||
      !session.isAdmin ||
      import.meta.env.MODE === "test"
    ) {
      setServerAdminDenied(false);
      setServerAdminReason("");
      return;
    }
    let active = true;
    void verifyServerAdminAccess().then((res) => {
      if (!active) return;
      if (res.verifiedByServer && !res.authorized) {
        setServerAdminDenied(true);
        setServerAdminReason(res.error ?? "Серверна перевірка прав адміністратора не пройдена.");
      } else {
        setServerAdminDenied(false);
        setServerAdminReason("");
      }
    });
    return () => {
      active = false;
    };
  }, [role, session.uid, session.emailVerified, session.isAdmin]);

  const me = currentUser(app);
  const canAutoEnterWorkspace =
    Boolean(session.authReady && session.uid && session.emailVerified) &&
    ((role === "admin" && session.isAdmin && !serverAdminDenied) ||
      (role === "host" &&
        Boolean(session.isAdmin || session.canHost || me?.role === "host" || me?.canHost)));

  useEffect(() => {
    if (canAutoEnterWorkspace && app.role !== role) {
      setRole(role);
    }
  }, [canAutoEnterWorkspace, app.role, role]);

  if (!hydrated || !session.authReady || (session.syncing && !session.accountRole)) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <div className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
      </div>
    );
  }

  if (!session.uid) {
    const googleEnabled = providers?.google === true;
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="w-full max-w-md animate-rise rounded-xl border bg-card p-6 shadow-(--shadow-float)">
          <Logo sub={product} />
          <h1 className="mt-6 text-xl font-semibold">Увійдіть для доступу до {product}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Авторизуйтеся за електронною поштою або доступним OAuth-провайдером (Supabase Auth), щоб керувати об'єктами, бронюваннями та налаштуваннями.
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <Button asChild className="w-full">
              <Link to="/login">Перейти до входу</Link>
            </Button>
            {googleEnabled && (
              <Button
                variant="outline"
                disabled={busy}
                className="w-full"
                onClick={() => {
                  setBusy(true);
                  void loginWithGoogle()
                    .then(() => setRole(role))
                    .catch((err) => toast.error(err instanceof Error ? err.message : "Помилка авторизації"))
                    .finally(() => setBusy(false));
                }}
              >
                Увійти через Google
              </Button>
            )}
            <Button variant="outline" asChild className="w-full">
              <Link to="/">До карти</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!session.emailVerified) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="w-full max-w-lg animate-rise">
          <div className="mb-3 flex justify-center">
            <Logo sub={product} />
          </div>
          <EmailVerificationCard />
        </div>
      </div>
    );
  }

  if (role === "admin" && (!session.isAdmin || serverAdminDenied)) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="w-full max-w-md animate-rise rounded-xl border bg-card p-6 shadow-(--shadow-float)">
          <Logo sub={product} />
          <div className="mt-6 flex items-center gap-2 text-destructive">
            <ShieldAlert className="size-5" />
            <h1 className="text-xl font-semibold">Доступ обмежено</h1>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {serverAdminReason ||
              `Панель ROVVELA CONTROL доступна лише обліковому запису адміністратора (${session.email}).`}
          </p>
          <div className="mt-5 flex gap-2">
            <Button asChild className="flex-1">
              <Link to="/">На головну карту</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/host">До кабінету власника</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const needsHostAgreement =
    role === "host" &&
    import.meta.env.MODE !== "test" &&
    !session.isAdmin &&
    me &&
    !me.hostTermsAcceptedAt &&
    !app.listings.some((l) => l.hostUid === (me.uid ?? me.id) || l.hostId === me.id);

  if (needsHostAgreement) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="w-full max-w-lg animate-rise rounded-xl border bg-card p-6 shadow-(--shadow-float)">
          <Logo sub={product} />
          <h1 className="mt-6 text-xl font-semibold">Угода власника об'єкта ROVVELA</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Перед початком розміщення об'єктів та приймання бронювань ознайомтеся з правилами для власників, комісією платформи та порядком виплат.
          </p>
          <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
            <input
              type="checkbox"
              checked={hostAgreed}
              onChange={(e) => setHostAgreed(e.target.checked)}
              className="mt-0.5 size-4 rounded border-input accent-primary"
            />
            <span>
              Я приймаю{" "}
              <Link
                to="/legal/$slug"
                params={{ slug: "host-terms" }}
                className="font-medium text-foreground underline"
              >
                Угоду для власників об'єктів
              </Link>
              ,{" "}
              <Link
                to="/legal/$slug"
                params={{ slug: "listing-rules" }}
                className="font-medium text-foreground underline"
              >
                Правила розміщення об'єктів
              </Link>{" "}
              та{" "}
              <Link
                to="/legal/$slug"
                params={{ slug: "commission-rules" }}
                className="font-medium text-foreground underline"
              >
                Умови комісії та виплат
              </Link>{" "}
              ROVVELA (версія {CURRENT_HOST_LEGAL_VERSION}).
            </span>
          </label>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <Button
              disabled={!hostAgreed}
              className="flex-1"
              onClick={() => {
                try {
                  acceptHostLegalAgreement(CURRENT_HOST_LEGAL_VERSION);
                  setRole("host");
                  toast.success("Угоду власника прийнято");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Не вдалося зберегти згоду");
                }
              }}
            >
              Прийняти та відкрити кабінет власника
            </Button>
            <Button variant="outline" asChild>
              <Link to="/">До карти</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (app.role !== role) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="w-full max-w-md animate-rise rounded-xl border bg-card p-6 shadow-(--shadow-float)">
          <Logo sub={product} />
          <h1 className="mt-6 text-xl font-semibold">Перемкнутися на роль «{ROLE_LABELS[role]}»</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Ви авторизовані як {session.email}. Оберіть робочий простір «{ROLE_LABELS[role]}», щоб продовжити.
          </p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <Button onClick={() => setRole(role)} className="flex-1">
              Перейти в {product}
            </Button>
            <Button variant="outline" asChild>
              <Link to="/">До карти</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const tone = product === "CONTROL" ? "bg-ink" : "bg-forest-deep";
  const sidebar = (onNavigate?: () => void) => (
    <div className={cn("flex h-full flex-col text-ink-foreground", tone)}>
      <div className="flex h-14 shrink-0 items-center px-4">
        <Logo sub={product} light to={home} />
      </div>
      <div className="no-scrollbar flex-1 overflow-y-auto px-2 py-3">
        <NavList nav={nav} home={home} pathname={pathname} {...(onNavigate ? { onNavigate } : {})} />
      </div>
      <div className="shrink-0 space-y-1 border-t border-ink-foreground/10 p-3">
        {product === "CONTROL" && (session.canHost || session.isAdmin) && (
          <Link
            to="/host"
            onClick={() => {
              setRole("host");
              onNavigate?.();
            }}
            className="flex h-9 items-center gap-2 rounded-md px-3 text-sm text-ember transition-colors hover:bg-ink-foreground/5 hover:text-ink-foreground"
          >
            <KeyRound className="size-4" />
            Кабінет власника (HOST)
          </Link>
        )}
        {product === "HOST" && session.isAdmin && (
          <Link
            to="/control"
            onClick={() => {
              setRole("admin");
              onNavigate?.();
            }}
            className="flex h-9 items-center gap-2 rounded-md px-3 text-sm text-ember transition-colors hover:bg-ink-foreground/5 hover:text-ink-foreground"
          >
            <ShieldCheck className="size-4" />
            Панель ROVVELA CONTROL
          </Link>
        )}
        <Link
          to="/legal"
          {...(onNavigate ? { onClick: onNavigate } : {})}
          className="flex h-9 items-center gap-2 rounded-md px-3 text-sm text-ink-muted transition-colors hover:bg-ink-foreground/5 hover:text-ink-foreground"
        >
          <FileText className="size-4" />
          Юридичні документи
        </Link>
        <Link to="/" className="flex h-9 items-center gap-2 rounded-md px-3 text-sm text-ink-muted transition-colors hover:bg-ink-foreground/5 hover:text-ink-foreground">
          <ArrowUpRight className="size-4" />
          Відкрити ROVVELA TRAVEL
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">{sidebar()}</aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 border-0 p-0 [&>button]:text-ink-foreground">
          <SheetTitle className="sr-only">Навігація</SheetTitle>
          {sidebar(() => setOpen(false))}
        </SheetContent>
      </Sheet>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur-xl sm:px-5">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Відкрити меню" onClick={() => setOpen(true)}>
            <Menu />
          </Button>
          <div className="flex min-w-0 flex-1 items-center gap-2">{topbar}</div>
          <DemoTag className="hidden sm:inline-flex">Supabase · тестові оплати</DemoTag>
          <RoleMenu compact />
        </header>
        <main className="mx-auto w-full max-w-[1400px] animate-fade px-3 py-5 sm:px-5 sm:py-6">
          {session.isAdmin && session.dbSeeded === false && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ember/50 bg-ember/10 p-4 text-sm">
              <div>
                <p className="font-semibold">База даних Supabase ще порожня</p>
                <p className="text-xs text-muted-foreground">
                  Зараз відображаються локальні демо-дані. Натисніть кнопку або запустіть SQL-міграцію, щоб перенести всі 42 об'єкти у Supabase PostgreSQL.
                </p>
              </div>
              <Button
                size="sm"
                disabled={busy || session.syncing}
                onClick={() => {
                  setBusy(true);
                  void seedDatabase()
                    .then(() => toast.success("Демо-дані перенесено у Supabase"))
                    .catch((err) => toast.error(err instanceof Error ? err.message : "Помилка імпорту"))
                    .finally(() => setBusy(false));
                }}
              >
                <Database /> {busy || session.syncing ? "Імпортуємо…" : "Імпортувати демо-дані в Supabase"}
              </Button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
