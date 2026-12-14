import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const HostMessages = lazyRoute(() => import("@/modules/host/HostPages"), "HostMessages");
export const Route = createFileRoute("/host/messages")({
  head: () => ({ meta: [
    { title: "Повідомлення — ROVVELA HOST" },
    { name: "description", content: "Повідомлення у професійному кабінеті власника ROVVELA HOST." },
    { property: "og:title", content: "Повідомлення — ROVVELA HOST" },
    { property: "og:description", content: "Кабінет власника ROVVELA: повідомлення." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: HostMessages,
});
