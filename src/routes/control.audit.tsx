import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ControlAudit = lazyRoute(() => import("@/modules/control/ControlPages"), "ControlAudit");

export const Route = createFileRoute("/control/audit")({
  head: () => ({meta:[{title:"ROVVELA CONTROL — Журнал дій"},{name:"description",content:"Журнал дій у демонстраційній панелі ROVVELA CONTROL."},{property:"og:title",content:"ROVVELA CONTROL — Журнал дій"},{property:"og:description",content:"Журнал дій туристичної платформи ROVVELA."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex"}]}),
  component: ControlAudit,
});
