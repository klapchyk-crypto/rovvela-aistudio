import { Outlet } from "@tanstack/react-router";
import {
  BarChart3,
  Bell,
  CalendarCheck,
  CalendarDays,
  Home,
  HousePlus,
  LayoutDashboard,
  MessageSquare,
  Settings,
  Star,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { fmtDate, fmtDateTime } from "../shared/format";
import {
  currentUser,
  isHostOfRecord,
  markAppNotificationsRead,
  markNoticesRead,
  useApp,
} from "../shared/store";
import { DashboardShell, type NavItem } from "../shared/ui/dashboard-shell";

function emailStatusLabel(status: string) {
  if (status === "sent") return "Email надіслано";
  if (status === "queued_unconfigured") return "В кабінеті · Email не підключено";
  if (status === "failed") return "Помилка email";
  return "В кабінеті";
}

export function HostLayout() {
  const app = useApp();
  const me = currentUser(app);
  const notices = app.notices.filter((n) => isHostOfRecord(n, me));
  const myNotifications = me
    ? app.notifications.filter((n) => n.userUid === (me.uid ?? me.id) || n.userId === me.id)
    : [];
  const hasUnread = notices.some((n) => !n.read) || myNotifications.some((n) => !n.read);
  const pendingCount = app.bookings.filter(
    (b) =>
      isHostOfRecord(b, me) &&
      (b.status === "pending" ||
        b.status === "awaiting_stay_confirmation" ||
        b.status === "needs_review"),
  ).length;
  const unreadThreads = app.threads.filter((t) => isHostOfRecord(t, me) && t.unread).length;

  const nav: NavItem[] = [
    { to: "/host", label: "Огляд", icon: LayoutDashboard, group: "Робочий простір" },
    { to: "/host/listings", label: "Мої об'єкти", icon: Home },
    { to: "/host/add", label: "Додати об'єкт", icon: HousePlus },
    { to: "/host/calendar", label: "Календар", icon: CalendarDays },
    { to: "/host/bookings", label: "Бронювання", icon: CalendarCheck, badge: pendingCount },
    { to: "/host/income", label: "Фінанси та комісія", icon: BarChart3, group: "Взаємодія" },
    { to: "/host/messages", label: "Повідомлення", icon: MessageSquare, badge: unreadThreads },
    { to: "/host/reviews", label: "Відгуки", icon: Star },
    { to: "/host/settings", label: "Налаштування", icon: Settings },
  ];

  const markAllRead = () => {
    if (!me) return;
    markNoticesRead(me.id);
    markAppNotificationsRead(me.id);
  };

  return (
    <DashboardShell
      product="HOST"
      home="/host"
      role="host"
      nav={nav}
      topbar={
        <>
          <span className="text-sm text-muted-foreground">Кабінет власника</span>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="relative ml-auto"
                aria-label="Сповіщення власника"
              >
                <Bell />
                {hasUnread && (
                  <span className="absolute right-2 top-2 size-1.5 rounded-full bg-ember" />
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(90vw,23rem)]">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Сповіщення</h3>
                <Button variant="link" size="sm" onClick={markAllRead}>
                  Прочитати всі
                </Button>
              </div>
              {myNotifications.length === 0 && notices.length === 0 ? (
                <p className="py-2 text-sm text-muted-foreground">Поки що сповіщень немає</p>
              ) : (
                <div className="max-h-80 divide-y overflow-y-auto">
                  {myNotifications.slice(0, 6).map((n) => (
                    <div key={n.id} className="py-2 text-sm">
                      <p className={!n.read ? "font-medium" : "text-muted-foreground"}>{n.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
                        <span>{fmtDateTime(n.createdAt)}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5">
                          {emailStatusLabel(n.emailStatus)}
                        </span>
                      </div>
                    </div>
                  ))}
                  {notices.slice(0, 5).map((n) => (
                    <div key={n.id} className="py-2 text-sm">
                      <p className={!n.read ? "font-medium" : "text-muted-foreground"}>{n.text}</p>
                      <span className="text-xs text-muted-foreground">{fmtDate(n.at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </PopoverContent>
          </Popover>
        </>
      }
    >
      <Outlet />
    </DashboardShell>
  );
}
