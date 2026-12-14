import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const HostIncome = lazyRoute(() => import("@/modules/host/HostPages"), "HostIncome");
export const Route = createFileRoute("/host/income")({
  head: () => ({ meta: [
    { title: "Доходи — ROVVELA HOST" },
    { name: "description", content: "Доходи у професійному кабінеті власника ROVVELA HOST." },
    { property: "og:title", content: "Доходи — ROVVELA HOST" },
    { property: "og:description", content: "Кабінет власника ROVVELA: доходи." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: HostIncome,
});
