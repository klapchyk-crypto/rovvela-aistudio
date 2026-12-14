import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const HostCalendar = lazyRoute(() => import("@/modules/host/HostPages"), "HostCalendar");
export const Route = createFileRoute("/host/calendar")({
  head: () => ({ meta: [
    { title: "Календар — ROVVELA HOST" },
    { name: "description", content: "Календар у професійному кабінеті власника ROVVELA HOST." },
    { property: "og:title", content: "Календар — ROVVELA HOST" },
    { property: "og:description", content: "Кабінет власника ROVVELA: календар." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: HostCalendar,
});
