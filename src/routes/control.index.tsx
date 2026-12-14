import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ControlOverview = lazyRoute(
  () => import("@/modules/control/ControlPages"),
  "ControlOverview",
);

export const Route = createFileRoute("/control/")({
  head: () => ({meta:[{title:"ROVVELA CONTROL — Огляд платформи"},{name:"description",content:"Огляд платформи у демонстраційній панелі ROVVELA CONTROL."},{property:"og:title",content:"ROVVELA CONTROL — Огляд платформи"},{property:"og:description",content:"Огляд платформи туристичної платформи ROVVELA."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex"}]}),
  component: ControlOverview,
});
