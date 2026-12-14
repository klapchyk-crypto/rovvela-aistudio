import { createFileRoute } from "@tanstack/react-router";
import { ControlLegalPage } from "@/modules/shared/pages/LegalPages";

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
