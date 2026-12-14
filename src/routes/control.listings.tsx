import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ControlListings = lazyRoute(
  () => import("@/modules/control/ControlPages"),
  "ControlListings",
);

export const Route = createFileRoute("/control/listings")({
  head: () => ({meta:[{title:"ROVVELA CONTROL — Усі об’єкти"},{name:"description",content:"Усі об’єкти у демонстраційній панелі ROVVELA CONTROL."},{property:"og:title",content:"ROVVELA CONTROL — Усі об’єкти"},{property:"og:description",content:"Усі об’єкти туристичної платформи ROVVELA."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex"}]}),
  component: ControlListings,
});
