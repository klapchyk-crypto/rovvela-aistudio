import { createFileRoute } from "@tanstack/react-router";
import { TripsPage } from "@/modules/travel/pages/AccountPages";

export const Route = createFileRoute("/trips")({
  head: () => ({
    meta: [
      { title: "Мої бронювання — ROVVELA" },
      { name: "description", content: "Список бронювань мандрівника на ROVVELA." },
      { property: "og:title", content: "Мої бронювання — ROVVELA" },
      { property: "og:description", content: "Список бронювань мандрівника на ROVVELA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TripsPage,
});
