import { createFileRoute } from "@tanstack/react-router";
import { HostNotifications } from "@/modules/host/HostPages";

export const Route = createFileRoute("/host/notifications")({
  head: () => ({
    meta: [
      { title: "Сповіщення — ROVVELA HOST" },
      { name: "description", content: "Сповіщення кабінету власника ROVVELA HOST." },
      { property: "og:title", content: "Сповіщення — ROVVELA HOST" },
      { property: "og:description", content: "Кабінет власника ROVVELA: сповіщення." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: HostNotifications,
});
