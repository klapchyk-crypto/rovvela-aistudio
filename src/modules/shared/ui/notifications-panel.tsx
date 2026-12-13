import { Link } from "@tanstack/react-router";
import { Bell, CheckCheck, ExternalLink, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fmtDateTime } from "../format";
import {
  currentUser,
  markAppNotificationsRead,
  markSingleNotificationRead,
  useApp,
} from "../store";
import type { AppNotification, Role } from "../types";
import { Panel } from "./primitives";

function emailBadgeText(status: AppNotification["emailStatus"]): string {
  if (status === "sent") return "Email надіслано";
  if (status === "queued_unconfigured") return "В кабінеті · Email не підключено";
  if (status === "failed") return "В кабінеті · Помилка email";
  return "В кабінеті";
}

export function NotificationsPanel({
  role,
  title = "Сповіщення",
  maxItems = 8,
  className,
}: {
  role?: Role;
  title?: string;
  maxItems?: number;
  className?: string;
}) {
  const app = useApp();
  const me = currentUser(app);

  const items = (app.notifications ?? [])
    .filter((n) => {
      if (!me) return false;
      const matchesUser =
        n.userId === me.id ||
        n.userUid === me.id ||
        (Boolean(me.uid) && (n.userUid === me.uid || n.userId === me.uid));
      if (!matchesUser) return false;
      if (role && n.role !== role) return false;
      return true;
    })
    .slice(0, maxItems);

  const unreadCount = items.filter((n) => !n.read).length;

  return (
    <Panel
      {...(className ? { className } : {})}
      title={
        <span className="inline-flex items-center gap-2">
          <Bell className="size-4 text-primary" />
          <span>{title}</span>
          {unreadCount > 0 && (
            <span className="rounded-full bg-ember px-2 py-0.5 text-[11px] font-semibold text-ember-foreground">
              {unreadCount} нових
            </span>
          )}
        </span>
      }
      action={
        me && unreadCount > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => markAppNotificationsRead(me.id)}
          >
            <CheckCheck className="size-3.5" />
            Прочитати всі
          </Button>
        ) : null
      }
    >
      {items.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">
          Нових сповіщень поки немає. Тут з'являтимуться всі заявки, підтвердження, відхилення та
          скасування бронювань.
        </p>
      ) : (
        <ul className="divide-y">
          {items.map((n) => (
            <li
              key={n.id}
              className={cn(
                "flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between",
                !n.read && "rounded-lg bg-primary/5 px-3 py-2.5",
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {!n.read && (
                    <span
                      className="size-2 shrink-0 rounded-full bg-ember"
                      aria-label="Непрочитане"
                    />
                  )}
                  <p className={cn("text-sm", !n.read ? "font-semibold" : "font-medium")}>
                    {n.title}
                  </p>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span>{fmtDateTime(n.createdAt)}</span>
                  <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5">
                    <Mail className="size-2.5" />
                    {emailBadgeText(n.emailStatus)}
                  </span>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {!n.read && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => markSingleNotificationRead(n.id)}
                  >
                    Прочитано
                  </Button>
                )}
                {n.link && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    asChild
                    onClick={() => markSingleNotificationRead(n.id)}
                  >
                    <Link to={n.link as "/"}>
                      Відкрити <ExternalLink className="size-3" />
                    </Link>
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
