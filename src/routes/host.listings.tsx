import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const HostListings = lazyRoute(() => import("@/modules/host/HostPages"), "HostListings");
export const Route = createFileRoute("/host/listings")({
  head: () => ({ meta: [
    { title: "Мої об’єкти — ROVVELA HOST" },
    { name: "description", content: "Мої об’єкти у професійному кабінеті власника ROVVELA HOST." },
    { property: "og:title", content: "Мої об’єкти — ROVVELA HOST" },
    { property: "og:description", content: "Кабінет власника ROVVELA: мої об’єкти." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: HostListings,
});
