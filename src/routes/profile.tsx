import { createFileRoute } from "@tanstack/react-router";
import { ProfilePage } from "@/modules/travel/pages/AccountPages";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [
      { title: "Профіль мандрівника — ROVVELA" },
      { name: "description", content: "Особисті дані та налаштування мандрівника ROVVELA." },
      { property: "og:title", content: "Профіль мандрівника — ROVVELA" },
      { property: "og:description", content: "Особисті дані та налаштування мандрівника ROVVELA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProfilePage,
});
