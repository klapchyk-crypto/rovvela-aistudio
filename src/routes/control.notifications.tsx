import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ControlNotifications = lazyRoute(
  () => import("@/modules/control/ControlPages"),
  "ControlNotifications",
);

export const Route = createFileRoute("/control/notifications")({
  head: () => ({
    meta: [
      { title: "ROVVELA CONTROL — Сповіщення" },
      { name: "description", content: "Системні сповіщення та журнал доставки платформи ROVVELA." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ControlNotifications,
});
