import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const PaymentCheckoutPage = lazyRoute(
  () => import("@/modules/travel/pages/PaymentCheckoutPage"),
  "PaymentCheckoutPage",
);

export const Route = createFileRoute("/pay/$orderId")({
  head: () => ({
    meta: [
      { title: "Оплата бронювання — ROVVELA" },
      {
        name: "description",
        content: "Захищена оплата бронювання на платформі ROVVELA з серверною перевіркою статусу.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PaymentCheckoutPage,
});
