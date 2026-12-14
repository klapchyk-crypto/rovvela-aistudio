import { Link, useNavigate, useParams } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Lock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  checkPaymentStatusOnServer,
  createPaymentOrder,
  fetchPaymentStatus,
  submitSignedSandboxWebhook,
  type PaymentStatusResponse,
} from "@/lib/commercial-client";
import { fmtDate, money } from "@/modules/shared/format";
import {
  resolveEffectiveCommissionPct,
  resolveProviderFeePct,
} from "@/modules/shared/pricing";
import {
  attachBookingPaymentOrder,
  currentUser,
  recordBookingPaymentConfirmed,
  recordBookingPaymentFailed,
  useApp,
} from "@/modules/shared/store";
import { TravelShell } from "../TravelShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export function PaymentCheckoutPage() {
  const { orderId } = useParams({ from: "/pay/$orderId" });
  const app = useApp();
  const nav = useNavigate();

  const [statusData, setStatusData] = useState<PaymentStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [cardNumber, setCardNumber] = useState("4242 4242 4242 4242");
  const [cardExpiry, setCardExpiry] = useState("12/28");
  const [cardCvc, setCardCvc] = useState("123");

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchPaymentStatus(orderId).then((res) => {
      if (!active) return;
      setStatusData(res);
      if (res?.order) {
        attachBookingPaymentOrder(
          res.order.bookingId,
          res.order.orderId,
          res.order.provider,
          res.order.mode,
          {
            status: res.order.status,
            webhookVerified: res.order.webhookVerified,
            ...(res.order.transactionRef ? { transactionRef: res.order.transactionRef } : {}),
          },
        );
        if (res.order.status === "paid" && res.order.webhookVerified) {
          recordBookingPaymentConfirmed(
            res.order.bookingId,
            res.order.orderId,
            res.order.provider,
            res.order.mode,
            res.order.transactionRef || res.order.orderId,
          );
        } else if (res.order.status === "failed" && res.order.webhookVerified) {
          recordBookingPaymentFailed(res.order.bookingId, res.order.orderId);
        }
      }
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

  const [retrying, setRetrying] = useState(false);

  async function handleRetryPayment() {
    if (!booking || !listing) {
      void nav({ to: "/trips" });
      return;
    }
    setRetrying(true);
    try {
      const me = currentUser(app);
      const effectiveCommissionPct = resolveEffectiveCommissionPct(app.settings, listing);
      const providerFeePct = resolveProviderFeePct(app.settings);
      const resp = await createPaymentOrder({
        bookingId: booking.id,
        listingId: listing.id,
        listingTitle: listing.title,
        listingCategory: listing.category,
        hostId: listing.hostId,
        hostUid: listing.hostUid ?? listing.hostId,
        travelerName: me?.name ?? "Мандрівник",
        travelerEmail: me?.email ?? "",
        price: listing.price,
        seasonal: listing.seasonal,
        includedGuests: listing.includedGuests,
        extraGuestFee: listing.extraGuestFee,
        from: booking.from,
        to: booking.to,
        guests: booking.guests,
        commissionPct: effectiveCommissionPct,
        providerFeePct,
        currency: booking.currency ?? listing.currency,
        idempotencyKey: `retry:${booking.id}:${Date.now()}`,
        ...(booking.isTest || order?.isTest ? { isTest: true } : {}),
      });
      attachBookingPaymentOrder(
        booking.id,
        resp.order.orderId,
        resp.order.provider,
        resp.order.mode,
      );
      toast.success("Створено нову платіжну сесію");
      void nav({ to: "/pay/$orderId", params: { orderId: resp.order.orderId } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося повторити оплату");
    } finally {
      setRetrying(false);
    }
  }

  async function handleCheckStatus() {
    if (!order) return;
    setCheckingStatus(true);
    try {
      const checked = await checkPaymentStatusOnServer(order.orderId);
      if (!checked?.order) {
        toast.error("Не вдалося перевірити статус платежу на сервері");
        return;
      }
      setStatusData((prev) => ({ ...(prev ?? {}), order: checked.order }));
      attachBookingPaymentOrder(
        checked.order.bookingId,
        checked.order.orderId,
        checked.order.provider,
        checked.order.mode,
        {
          status: checked.order.status,
          webhookVerified: checked.order.webhookVerified,
          ...(checked.order.transactionRef ? { transactionRef: checked.order.transactionRef } : {}),
        },
      );
      if (checked.order.status === "paid" && checked.order.webhookVerified) {
        recordBookingPaymentConfirmed(
          checked.order.bookingId,
          checked.order.orderId,
          checked.order.provider,
          checked.order.mode,
          checked.order.transactionRef || checked.order.orderId,
        );
        toast.success("Сервер підтвердив оплату — бронювання автоматично підтверджено");
      } else if (checked.order.status === "failed") {
        recordBookingPaymentFailed(checked.order.bookingId, checked.order.orderId);
        toast.error("Платіж відхилено платіжним шлюзом");
      } else {
        toast.info(`Поточний статус замовлення: ${checked.providerStatus}`);
      }
    } finally {
      setCheckingStatus(false);
    }
  }

  async function handleSandboxPay() {
    if (!statusData?.sandboxWebhookPay || !order) {
      toast.error("Платіжна сесія застаріла. Поверніться до поїздок та повторіть оплату.");
      return;
    }
    const digits = cardNumber.replace(/\D/g, "");
    if (digits.length < 16 || cardCvc.trim().length < 3) {
      toast.error("Перевірте формат тестової картки (16 цифр та CVC)");
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitSignedSandboxWebhook(statusData.sandboxWebhookPay);
      recordBookingPaymentConfirmed(
        result.order.bookingId,
        result.order.orderId,
        result.order.provider,
        result.order.mode,
        result.order.transactionRef || `SBX-${result.order.orderId.slice(-6)}`,
      );
      setStatusData({ order: result.order });
      toast.success("Оплату підтверджено серверним HMAC-вебхуком (Тестовий режим)");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Помилка підтвердження оплати");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSandboxFail() {
    if (!statusData?.sandboxWebhookFail || !order) return;
    setSubmitting(true);
    try {
      const result = await submitSignedSandboxWebhook(statusData.sandboxWebhookFail);
      recordBookingPaymentFailed(result.order.bookingId, result.order.orderId);
      setStatusData({ order: result.order });
      toast.error("Платіж відхилено шлюзом (Тестовий сценарій)");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Помилка обробки відмови");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <TravelShell>
      <div className="mx-auto max-w-3xl px-4 py-8 md:px-6">
        <Link
          to="/trips"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-5"
        >
          <ArrowLeft className="h-4 w-4" /> Повернутися до моїх поїздок
        </Link>

        {loading ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">
            Перевірка платіжної сесії на сервері ROVVELA…
          </Card>
        ) : !order ? (
          <Card className="p-8 space-y-4 text-center">
            <AlertTriangle className="h-8 w-8 mx-auto text-amber-500" />
            <h1 className="text-xl font-semibold">Платіжну сесію не знайдено</h1>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Замовлення <span className="font-mono">{orderId}</span> не знайдено на сервері або його
              строк дії завершився. Відкрийте розділ «Мої поїздки» та створіть новий запит на оплату.
            </p>
            <div>
              <Button onClick={() => void nav({ to: "/trips" })}>Перейти до поїздок</Button>
            </div>
          </Card>
        ) : (
          <div className="space-y-5">
            {order.mode === "test" && (
              <div className="rounded-xl border border-amber-300/70 bg-amber-50/90 dark:bg-amber-950/30 p-4 text-sm text-amber-950 dark:text-amber-100 flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <p className="font-semibold">
                    {order.provider === "wayforpay"
                      ? "Тестовий режим WayForPay (PAYMENT_MODE=test)"
                      : "Тестовий режим оплати (ROVVELA Sandbox)"}
                  </p>
                  <p className="text-xs mt-1 leading-relaxed">
                    {order.provider === "wayforpay"
                      ? "Увімкнено реальний протокол WayForPay у тестовому режимі (PAYMENT_MODE=test). Форма підписана HMAC-MD5, а підтвердження оплати відбувається через перевірений serviceUrl-вебхук і CHECK_STATUS без бойових списань."
                      : "Комерційні ключі WayForPay / LiqPay не підключені у змінних сервера. Реальні кошти з картки не списуються. Підтвердження оплати проходить повну серверну перевірку криптографічного HMAC-SHA256 вебхука та зберігається у постійному сховищі."}
                  </p>
                </div>
              </div>
            )}

            <div className="grid gap-5 md:grid-cols-[1.2fr_1fr]">
              <Card className="p-6 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h1 className="text-lg font-semibold flex items-center gap-2">
                      <CreditCard className="h-5 w-5 text-primary" /> Оплата бронювання
                      {(order.isTest || booking?.isTest) && (
                        <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-300">
                          TEST
                        </Badge>
                      )}
                    </h1>
                    <p className="text-xs text-muted-foreground font-mono mt-0.5">{order.orderId}</p>
                  </div>
                  <Badge variant={order.status === "paid" ? "default" : "secondary"}>
                    {order.status === "paid"
                      ? "Оплачено"
                      : order.status === "failed"
                        ? "Відхилено"
                        : order.status === "partial_refund"
                          ? "Часткове повернення"
                          : order.status === "refunded"
                            ? "Повернено"
                            : "Очікує оплату"}
                  </Badge>
                </div>

                {order.status === "paid" ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 space-y-3">
                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
                      <CheckCircle2 className="h-5 w-5" /> Оплату підтверджено сервером
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Бронювання <span className="font-mono text-foreground">{order.bookingId}</span>{" "}
                      автоматично підтверджено, дати заблоковано, а власник отримав сповіщення.
                    </p>
                    {order.transactionRef && (
                      <p className="text-xs font-mono text-muted-foreground">
                        Код транзакції: {order.transactionRef}
                      </p>
                    )}
                    <div className="pt-1 flex flex-wrap gap-2">
                      <Button onClick={() => void nav({ to: "/trips" })}>Мої поїздки</Button>
                      <Button variant="outline" onClick={() => void nav({ to: "/" })}>
                        На карту України
                      </Button>
                    </div>
                  </div>
                ) : order.status === "failed" || order.status === "cancelled" ? (
                  <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-5 space-y-3">
                    <div className="flex items-center gap-2 text-destructive font-semibold">
                      <XCircle className="h-5 w-5" /> Оплату не проведено
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Платіжний шлюз відхилив операцію або сесію скасовано. Бронювання не підтверджено
                      та очікує повторну оплату.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button disabled={retrying} onClick={() => void handleRetryPayment()}>
                        <RefreshCw className="h-4 w-4 mr-1.5" />
                        {retrying ? "Створення…" : "Повторити оплату"}
                      </Button>
                      <Button variant="outline" onClick={() => void nav({ to: "/trips" })}>
                        До моїх поїздок
                      </Button>
                    </div>
                  </div>
                ) : order.providerPayload?.["gatewayUrl"] ? (
                  <div className="space-y-3">
                    {order.invoiceUrl && (
                      <a
                        href={order.invoiceUrl}
                        rel="noopener noreferrer"
                        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow hover:bg-primary/90"
                      >
                        <ExternalLink className="h-4 w-4" />
                        Оплатити через рахунок WayForPay {money(order.amount, order.currency)}
                      </a>
                    )}
                    <form
                      action={order.providerPayload["gatewayUrl"]}
                      method="POST"
                      className="space-y-4"
                    >
                      {Object.entries(order.providerPayload)
                        .filter(([k]) => k !== "gatewayUrl")
                        .map(([k, v]) => (
                          <input key={k} type="hidden" name={k} value={v} />
                        ))}
                      <p className="text-sm text-muted-foreground">
                        Перехід на захищену сторінку еквайрингу{" "}
                        <span className="font-semibold text-foreground uppercase">{order.provider}</span>
                        {order.mode === "test" ? " (тестовий режим)" : ""}.
                      </p>
                      <Button
                        type="submit"
                        variant={order.invoiceUrl ? "outline" : "default"}
                        className="w-full"
                        size="lg"
                      >
                        <Lock className="h-4 w-4 mr-1.5" />
                        Перейти до оплати {money(order.amount, order.currency)}
                      </Button>
                    </form>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      disabled={checkingStatus}
                      onClick={() => void handleCheckStatus()}
                    >
                      <RefreshCw className="h-4 w-4 mr-1.5" />
                      {checkingStatus ? "Перевірка статусу…" : "Перевірити статус оплати (CHECK_STATUS)"}
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      Якщо ви закриєте сторінку оплати до завершення, бронювання залишиться у статусі
                      «Очікує оплату», і ви зможете повторити спробу у «Мої поїздки». Підтвердження
                      відбувається виключно після серверної перевірки підпису WebFP (WayForPay).
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="sbx-card">Тестова картка (Sandbox)</Label>
                      <Input
                        id="sbx-card"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        placeholder="4242 4242 4242 4242"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="sbx-exp">Термін дії</Label>
                        <Input
                          id="sbx-exp"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="12/28"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="sbx-cvc">CVC</Label>
                        <Input
                          id="sbx-cvc"
                          value={cardCvc}
                          onChange={(e) => setCardCvc(e.target.value)}
                          placeholder="123"
                        />
                      </div>
                    </div>
                    <div className="flex flex-col gap-2 pt-2">
                      <Button
                        type="button"
                        size="lg"
                        disabled={submitting}
                        onClick={() => void handleSandboxPay()}
                      >
                        <Lock className="h-4 w-4 mr-1.5" />
                        {submitting
                          ? "Перевірка підпису…"
                          : `Оплатити ${money(order.amount, order.currency)} (Тест)`}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={submitting}
                        onClick={() => void handleSandboxFail()}
                      >
                        Імітувати помилку оплати
                      </Button>
                    </div>
                  </div>
                )}
              </Card>

              <Card className="p-6 space-y-4 h-fit">
                <h2 className="font-semibold text-sm uppercase tracking-wider text-muted-foreground">
                  Деталі замовлення
                </h2>
                <div>
                  <p className="font-semibold">{order.listingTitle}</p>
                  {listing && (
                    <p className="text-xs text-muted-foreground mt-0.5">{listing.city}</p>
                  )}
                  <p className="text-xs font-mono text-muted-foreground mt-1">
                    Бронювання: {order.bookingId}
                  </p>
                </div>
                {booking && (
                  <div className="text-sm space-y-1.5 border-t pt-3">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Дати</span>
                      <span>
                        {fmtDate(booking.from)} — {fmtDate(booking.to)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Ночей / Гостей</span>
                      <span>
                        {booking.nights} ноч. · {booking.guests} гост.
                      </span>
                    </div>
                  </div>
                )}
                <div className="text-sm space-y-1.5 border-t pt-3">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">До оплати (розрахунок сервера)</span>
                    <span className="font-semibold tabular-nums">
                      {money(order.amount, order.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>
                      У т.ч. сервісна комісія ROVVELA ({order.commissionPct ?? 10}%)
                    </span>
                    <span className="tabular-nums">
                      {money(order.commission, order.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Частка власника після проживання</span>
                    <span className="tabular-nums">
                      {money(order.hostAmount, order.currency)}
                    </span>
                  </div>
                </div>
                <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span>
                    Сума замовлення перевірена сервером. З умовами оплати та повернення можна
                    ознайомитися у розділі{" "}
                    <Link
                      to="/legal/$slug"
                      params={{ slug: "cancellation-refund" }}
                      className="underline text-foreground"
                    >
                      Правила скасування та повернення
                    </Link>
                    .
                  </span>
                </div>
              </Card>
            </div>
          </div>
        )}
      </div>
    </TravelShell>
  );
}
