import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const HostReviews = lazyRoute(() => import("@/modules/host/HostPages"), "HostReviews");
export const Route = createFileRoute("/host/reviews")({
  head: () => ({ meta: [
    { title: "Відгуки — ROVVELA HOST" },
    { name: "description", content: "Відгуки у професійному кабінеті власника ROVVELA HOST." },
    { property: "og:title", content: "Відгуки — ROVVELA HOST" },
    { property: "og:description", content: "Кабінет власника ROVVELA: відгуки." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: HostReviews,
});
