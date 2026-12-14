import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const ControlCategories = lazyRoute(
  () => import("@/modules/control/ControlPages"),
  "ControlCategories",
);

export const Route = createFileRoute("/control/categories")({
  head: () => ({meta:[{title:"ROVVELA CONTROL — Категорії"},{name:"description",content:"Категорії у демонстраційній панелі ROVVELA CONTROL."},{property:"og:title",content:"ROVVELA CONTROL — Категорії"},{property:"og:description",content:"Категорії туристичної платформи ROVVELA."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex"}]}),
  component: ControlCategories,
});
