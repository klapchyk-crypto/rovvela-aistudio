import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ControlAnalytics = lazyRoute(
  () => import("@/modules/control/ControlAnalytics"),
  "ControlAnalytics",
);

export const Route = createFileRoute("/control/analytics")({
  head: () => ({meta:[{title:"ROVVELA CONTROL — Аналітика"},{name:"description",content:"Демонстраційна аналітика реєстрацій, публікацій, бронювань та обороту ROVVELA."},{property:"og:title",content:"ROVVELA CONTROL — Аналітика"},{property:"og:description",content:"Регіони, категорії та результати туристичної платформи ROVVELA."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex"}]}),
  component: ControlAnalytics,
});
