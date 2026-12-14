import { createFileRoute } from "@tanstack/react-router";
import { HostOverview } from "@/modules/host/HostPages";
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
