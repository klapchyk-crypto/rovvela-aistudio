import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const HostSettings = lazyRoute(() => import("@/modules/host/HostPages"), "HostSettings");
export const Route = createFileRoute("/host/settings")({
  head: () => ({ meta: [
    { title: "Налаштування — ROVVELA HOST" },
    { name: "description", content: "Налаштування у професійному кабінеті власника ROVVELA HOST." },
    { property: "og:title", content: "Налаштування — ROVVELA HOST" },
    { property: "og:description", content: "Кабінет власника ROVVELA: налаштування." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: HostSettings,
});
