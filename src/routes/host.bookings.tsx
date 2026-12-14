import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const HostBookings = lazyRoute(() => import("@/modules/host/HostPages"), "HostBookings");
export const Route = createFileRoute("/host/bookings")({
  head: () => ({ meta: [
    { title: "Бронювання — ROVVELA HOST" },
    { name: "description", content: "Бронювання у професійному кабінеті власника ROVVELA HOST." },
    { property: "og:title", content: "Бронювання — ROVVELA HOST" },
    { property: "og:description", content: "Кабінет власника ROVVELA: бронювання." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: HostBookings,
});
