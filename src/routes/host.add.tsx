import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ListingWizard = lazyRoute(() => import("@/modules/host/ListingWizard"), "ListingWizard");
export const Route = createFileRoute("/host/add")({
  head: () => ({ meta: [
    { title: "Додати об’єкт — ROVVELA HOST" },
    { name: "description", content: "Додати об’єкт у професійному кабінеті власника ROVVELA HOST." },
    { property: "og:title", content: "Додати об’єкт — ROVVELA HOST" },
    { property: "og:description", content: "Кабінет власника ROVVELA: додати об’єкт." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: ListingWizard,
});
