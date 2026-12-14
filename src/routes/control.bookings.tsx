import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ControlBookings = lazyRoute(
  () => import("@/modules/control/ControlPages"),
  "ControlBookings",
);

export const Route = createFileRoute("/control/bookings")({
  head: () => ({meta:[{title:"ROVVELA CONTROL — Бронювання"},{name:"description",content:"Бронювання у демонстраційній панелі ROVVELA CONTROL."},{property:"og:title",content:"ROVVELA CONTROL — Бронювання"},{property:"og:description",content:"Бронювання туристичної платформи ROVVELA."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex"}]}),
  component: ControlBookings,
});
