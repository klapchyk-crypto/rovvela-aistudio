import { Link } from "@tanstack/react-router";
import { Bell, CalendarCheck, Heart, Map as MapIcon, User } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { fmtDateTime } from "@/modules/shared/format";
import {
  currentUser,
  markAppNotificationsRead,
  useApp,
  useAuthSession,
} from "@/modules/shared/store";
import { Logo } from "@/modules/shared/ui/primitives";
import { RoleMenu } from "@/modules/shared/ui/role-menu";

const LINKS = [
  { to: "/", label: "Карта", icon: MapIcon },
  { to: "/favorites", label: "Обране", icon: Heart },
  { to: "/trips", label: "Бронювання", icon: CalendarCheck },
  { to: "/profile", label: "Профіль", icon: User },
] as const;

function emailBadge(status: string) {
  if (status === "sent") return "Email надіслано";
  if (status === "queued_unconfigured") return "В кабінеті · Email не підключено";
  if (status === "failed") return "В кабінеті · Помилка email";
  return "В кабінеті";
}

export function TravelNavLinks() {
  return (
    <>
      {LINKS.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          activeOptions={{ exact: true }}
          className="flex h-9 items-center gap-1.5 rounded-full px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground data-[status=active]:bg-accent data-[status=active]:font-medium data-[status=active]:text-foreground sm:px-3"
        >
          <Icon className="size-4" />
          <span className="hidden md:inline">{label}</span>
          <span className="sr-only md:hidden">{label}</span>
        </Link>
      ))}
    </>
  );
}

export function TravelShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const app = useApp();
  const session = useAuthSession();
  const me = currentUser(app);
  const myNotifications =
    me && session.uid && session.emailVerified
      ? app.notifications.filter((n) => n.userUid === (me.uid ?? me.id) || n.userId === me.id)
      : [];
  const hasUnread = myNotifications.some((n) => !n.read);

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-1.5 px-2.5 sm:gap-2 sm:px-5">
          <Logo sub="TRAVEL" />
          <Link
            to="/about"
            className="ml-2 flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground data-[status=active]:bg-accent data-[status=active]:text-foreground sm:ml-4"
          >
            Про нас
          </Link>
          <nav className="ml-auto flex items-center gap-0.5">
            <TravelNavLinks />
          </nav>
          {me && session.uid && session.emailVerified && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative size-9 shrink-0 rounded-full"
                  aria-label="Сповіщення"
                >
                  <Bell className="size-4" />
                  {hasUnread && (
                    <span className="absolute right-2 top-2 size-1.5 rounded-full bg-ember" />
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(92vw,23rem)]">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Сповіщення</h3>
                  {hasUnread && (
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => markAppNotificationsRead(me.id)}
                    >
                      Прочитати всі
                    </Button>
                  )}
                </div>
                {myNotifications.length === 0 ? (
                  <p className="py-3 text-sm text-muted-foreground">Поки що сповіщень немає</p>
                ) : (
                  <div className="max-h-80 divide-y overflow-y-auto">
                    {myNotifications.slice(0, 10).map((n) => (
                      <div key={n.id} className="py-2.5 text-sm">
                        <p className={!n.read ? "font-medium" : "text-muted-foreground"}>
                          {n.title}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
                          <span>{fmtDateTime(n.createdAt)}</span>
                          <span className="rounded bg-muted px-1.5 py-0.5">
                            {emailBadge(n.emailStatus)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </PopoverContent>
            </Popover>
          )}
          <RoleMenu compact />
        </div>
      </header>
      <main
        className={`mx-auto w-full animate-fade px-3 py-6 sm:px-5 ${wide ? "max-w-7xl" : "max-w-5xl"}`}
      >
        {children}
      </main>
      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t px-3 pb-8 pt-5 text-xs text-muted-foreground sm:px-5">
        <span>© {new Date().getFullYear()} ROVVELA NEXT · Україна</span>
        <nav aria-label="Юридичні документи" className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <Link to="/legal/$slug" params={{ slug: "terms" }} className="hover:text-foreground">
            Угода користувача
          </Link>
          <Link
            to="/legal/$slug"
            params={{ slug: "public-offer" }}
            className="hover:text-foreground"
          >
            Публічна оферта
          </Link>
          <Link to="/legal/$slug" params={{ slug: "privacy" }} className="hover:text-foreground">
            Конфіденційність
          </Link>
          <Link to="/legal/$slug" params={{ slug: "cookies" }} className="hover:text-foreground">
            Cookies
          </Link>
          <Link
            to="/legal/$slug"
            params={{ slug: "booking-rules" }}
            className="hover:text-foreground"
          >
            Правила бронювання
          </Link>
          <Link
            to="/legal/$slug"
            params={{ slug: "cancellation-refund" }}
            className="hover:text-foreground"
          >
            Скасування і повернення
          </Link>
          <Link to="/legal" className="font-medium text-foreground hover:underline">
            Усі документи
          </Link>
        </nav>
      </footer>
    </div>
  );
}
