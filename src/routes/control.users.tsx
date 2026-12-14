import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ControlUsers = lazyRoute(() => import("@/modules/control/ControlPages"), "ControlUsers");

export const Route = createFileRoute("/control/users")({
  head: () => ({meta:[{title:"ROVVELA CONTROL — Користувачі"},{name:"description",content:"Користувачі у демонстраційній панелі ROVVELA CONTROL."},{property:"og:title",content:"ROVVELA CONTROL — Користувачі"},{property:"og:description",content:"Користувачі туристичної платформи ROVVELA."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex"}]}),
  component: ControlUsers,
});
