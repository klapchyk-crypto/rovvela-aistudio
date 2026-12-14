import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const HostOverview = lazyRoute(() => import("@/modules/host/HostPages"), "HostOverview");
export const Route = createFileRoute("/host/")({
  head: () => ({ meta: [
    { title: "Огляд — ROVVELA HOST" },
    { name: "description", content: "Огляд у професійному кабінеті власника ROVVELA HOST." },
    { property: "og:title", content: "Огляд — ROVVELA HOST" },
    { property: "og:description", content: "Кабінет власника ROVVELA: огляд." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: HostOverview,
});
