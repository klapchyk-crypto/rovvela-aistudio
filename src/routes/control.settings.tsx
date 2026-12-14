import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ControlSettings = lazyRoute(
  () => import("@/modules/control/ControlPages"),
  "ControlSettings",
);

export const Route = createFileRoute("/control/settings")({
  head: () => ({meta:[{title:"ROVVELA CONTROL — Налаштування платформи"},{name:"description",content:"Налаштування платформи у демонстраційній панелі ROVVELA CONTROL."},{property:"og:title",content:"ROVVELA CONTROL — Налаштування платформи"},{property:"og:description",content:"Налаштування платформи туристичної платформи ROVVELA."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex"}]}),
  component: ControlSettings,
});
