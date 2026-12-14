import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ControlLegalPage = lazyRoute(
  () => import("@/modules/shared/pages/LegalPages"),
  "ControlLegalPage",
);

export const Route = createFileRoute("/control/legal")({
  head: () => ({
    meta: [
      { title: "ROVVELA CONTROL — Юридичні документи" },
      {
        name: "description",
        content: "Редагування юридичних документів і правил платформи в ROVVELA CONTROL.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ControlLegalPage,
});
