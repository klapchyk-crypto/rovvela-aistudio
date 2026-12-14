import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { ArrowLeft, Info, ShieldCheck, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchPaymentStatus, type PaymentStatusResponse } from "@/lib/commercial-client";
import { DIRECT_PAYMENT_METHOD_LABELS } from "@/modules/shared/catalog";
import { fmtDate, money } from "@/modules/shared/format";
import { useApp } from "@/modules/shared/store";
import { TravelShell } from "../TravelShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export function PaymentCheckoutPage() {
  const { orderId } = useParams({ from: "/pay/$orderId" });
  const app = useApp();
  const nav = useNavigate();

  const [statusData, setStatusData] = useState<PaymentStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchPaymentStatus(orderId).then((res) => {
      if (!active) return;
      setStatusData(res);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [orderId]);

  const order = statusData?.order;
  const booking = app.bookings.find(
    (b) => b.paymentOrderId === orderId || (order && b.id === order.bookingId),
  );
  const listing = booking ? app.listings.find((l) => l.id === booking.listingId) : undefined;

  return (
    <TravelShell>
      <div className="mx-auto max-w-2xl px-4 py-8 md:px-6">
        <Link
          to="/trips"
          className="mb-5 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Повернутися до моїх бронювань
        </Link>

        <Card className="space-y-5 p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <Wallet className="mt-0.5 size-6 shrink-0 text-primary" />
            <div className="space-y-1">
              <h1 className="text-xl font-semibold">
                Оплата проживання безпосередньо власнику при заселенні
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                ROVVELA не приймає онлайн-оплату за проживання та не зберігає кошти мандрівників.
                Розрахунок за проживання здійснюється напряму власнику при заселенні або в іншому
                погодженому сторонами порядку.
              </p>
            </div>
          </div>

          {!loading && order && (
            <div className="space-y-2 rounded-xl border bg-muted/40 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">Архівний запис замовлення</p>
                <Badge variant="secondary">{order.status}</Badge>
              </div>
              <p className="font-mono text-xs text-muted-foreground">Order ID: {order.orderId}</p>
              <p className="text-xs text-muted-foreground">
                {order.listingTitle} · {money(order.amount, order.currency)}
              </p>
            </div>
          )}

          {booking && (
            <div className="space-y-1.5 rounded-xl border p-4 text-sm">
              <p className="font-medium">
                Бронювання <span className="font-mono">{booking.id}</span>
                {listing ? ` · ${listing.title}` : ""}
              </p>
              <p className="text-xs text-muted-foreground">
                {fmtDate(booking.from, false)} – {fmtDate(booking.to)} · {booking.nights} ноч. ·{" "}
                {money(booking.total, booking.currency)}
              </p>
              <p className="text-xs text-muted-foreground">
                Спосіб оплати власнику:{" "}
                {DIRECT_PAYMENT_METHOD_LABELS[booking.paymentMethod ?? "cash"]}
              </p>
            </div>
          )}

          <div className="flex items-start gap-2 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              Деталі бронювання, підтвердження проживання та правила скасування доступні у розділі
              «Мої бронювання» та у{" "}
              <Link
                to="/legal/$slug"
                params={{ slug: "booking-rules" }}
                className="text-foreground underline"
              >
                Правилах бронювання ROVVELA
              </Link>
              .
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void nav({ to: "/trips" })}>Перейти до моїх бронювань</Button>
            <Button variant="outline" onClick={() => void nav({ to: "/" })}>
              <ShieldCheck className="mr-1.5 size-4" /> На карту України
            </Button>
          </div>
        </Card>
      </div>
    </TravelShell>
  );
}
