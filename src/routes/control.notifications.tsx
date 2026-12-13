import { createFileRoute } from "@tanstack/react-router";
import { ControlNotifications } from "@/modules/control/ControlPages";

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
