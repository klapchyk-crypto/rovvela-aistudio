import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ControlLayout = lazyRoute(
  () => import("@/modules/control/ControlLayout"),
  "ControlLayout",
);

export const Route = createFileRoute("/control")({
  head: () => ({ meta: [
    { title: "ROVVELA CONTROL — панель керування" },
    { name: "description", content: "Панель керування ROVVELA CONTROL у демонстраційному прототипі." },
    { property: "og:title", content: "ROVVELA CONTROL — панель керування" },
    { property: "og:description", content: "Панель керування туристичною платформою ROVVELA." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: ControlLayout,
});
