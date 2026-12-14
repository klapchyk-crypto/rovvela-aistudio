import { Link, useHydrated, useNavigate } from "@tanstack/react-router";
import {
  CalendarCheck,
  Compass,
  Database,
  FileText,
  Heart,
  KeyRound,
  LifeBuoy,
  LogIn,
  LogOut,
  Mail,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  Star,
  UserPlus,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  consumeUrlAuthFeedback,
  fetchAuthProviderAvailability,
  type AuthProviderAvailability,
  type SelfRegistrableRole,
} from "@/lib/supabase";
import {
  DIRECT_PAYMENT_METHOD_LABELS,
  HOST_PAYMENT_STATUS_LABELS,
  ROLE_LABELS,
} from "@/modules/shared/catalog";
import {
  fmtDate,
  fmtDateTime,
  guestsLabel,
  money,
  nightsLabel,
  toISODate,
} from "@/modules/shared/format";
import { CURRENT_LEGAL_VERSION } from "@/modules/shared/legal-defaults";
import {
  acceptHostLegalAgreement,
  acceptLegalDocuments,
  addReview,
  canUseTestMode,
  cancelBookingWithPolicyRefund,
  completePasswordReset,
  createTicket,
  currentUser,
  getCurrentHostAgreementVersion,
  isTravelerOfRecord,
  loginWithApple,
  loginWithEmailAccount,
  loginWithFacebook,
  loginWithGoogle,
  logoutAccount,
  openBookingDispute,
  registerWithEmailAccount,
  replyUserTicket,
  resetDemo,
  seedDatabase,
  sendResetPasswordEmail,
  sendTravelerMessage,
  setPasswordRecoveryMode,
  setRole,
  submitStayConfirmation,
  updateMarketingConsent,
  updateProfile,
  useApp,
  useAuthSession,
} from "@/modules/shared/store";
import type { Role } from "@/modules/shared/types";
import { isVisibleToTravelers } from "@/modules/shared/rules";
import { ConfirmDialog, type PendingAction } from "@/modules/shared/ui/confirm";
import { EmailVerificationCard } from "@/modules/shared/ui/email-verification-card";
import { NotificationsPanel } from "@/modules/shared/ui/notifications-panel";
import {
  Avatar,
  BookingStatusPill,
  DemoTag,
  Empty,
  Field,
  inputClass,
  PageHeader,
  Panel,
} from "@/modules/shared/ui/primitives";
import { ListingCard } from "../ListingCard";
import { TravelShell } from "../TravelShell";

function GoogleBrandIcon({ className = "size-4 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.77H1.4v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.39 14.32a7.2 7.2 0 0 1 0-4.64V6.59H1.4a12 12 0 0 0 0 10.82l3.99-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.4 6.59l3.99 3.09A7.16 7.16 0 0 1 12 4.77Z"
      />
    </svg>
  );
}

function AppleBrandIcon({ className = "size-4 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" className={className}>
      <path d="M16.36 12.69c-.02-2.09 1.71-3.1 1.79-3.15-.98-1.43-2.5-1.62-3.04-1.64-1.29-.13-2.53.76-3.19.76-.66 0-1.67-.74-2.75-.72-1.41.02-2.72.82-3.45 2.09-1.48 2.56-.38 6.35 1.06 8.43.7 1.02 1.54 2.16 2.64 2.12 1.06-.04 1.46-.68 2.74-.68 1.28 0 1.64.68 2.75.66 1.14-.02 1.86-1.03 2.55-2.05.81-1.18 1.14-2.32 1.16-2.38-.03-.01-2.24-.86-2.26-3.44ZM14.27 6.52c.59-.71.98-1.7.87-2.69-.85.03-1.88.57-2.48 1.28-.54.63-1.02 1.64-.89 2.61.95.07 1.91-.48 2.5-1.2Z" />
    </svg>
  );
}

function FacebookBrandIcon({ className = "size-4 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#1877F2"
        d="M24 12.07C24 5.41 18.63 0 12 0S0 5.41 0 12.07c0 6.02 4.39 11.01 10.13 11.93v-8.44H7.08v-3.49h3.05V9.41c0-3.03 1.79-4.7 4.54-4.7 1.31 0 2.69.24 2.69.24v2.97h-1.52c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.08 24 18.09 24 12.07Z"
      />
    </svg>
  );
}

function TravelerOnly({ children }: { children: ReactNode }) {
  const app = useApp();
  const session = useAuthSession();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState<AuthProviderAvailability | null>(null);

  useEffect(() => {
    if (session.uid || import.meta.env.MODE === "test") return;
    let active = true;
    void fetchAuthProviderAvailability().then((res) => {
      if (active) setProviders(res);
    });
    return () => {
      active = false;
    };
  }, [session.uid]);

  if (!hydrated || !session.authReady)
    return <div className="h-64 animate-pulse rounded-xl bg-secondary" />;
  if (!session.uid) {
    return (
      <Empty
        title="Увійдіть у профіль"
        text="Авторизуйтеся за електронною поштою або через Google, Apple чи Facebook (Supabase Auth), щоб керувати своїми бронюваннями, обраним і профілем."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to="/login">
                <Mail /> Увійти або зареєструватися
              </Link>
            </Button>
            {providers?.google && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void loginWithGoogle()
                    .catch((err) => {
                      toast.error(err instanceof Error ? err.message : "Не вдалося увійти");
                      setBusy(false);
                    });
                }}
              >
                <GoogleBrandIcon /> Увійти через Google
              </Button>
            )}
          </div>
        }
      />
    );
  }
  if (!session.emailVerified) {
    return <EmailVerificationCard />;
  }
  if (app.role !== "traveler") {
    return (
      <TravelerWorkspaceSync>
        <>{children}</>
      </TravelerWorkspaceSync>
    );
  }
  return <>{children}</>;
}

function TravelerWorkspaceSync({ children }: { children: ReactNode }) {
  useEffect(() => {
    setRole("traveler");
  }, []);
  return <>{children}</>;
}

export function FavoritesPage() {
  const app = useApp();
  const session = useAuthSession();
  const items = app.listings.filter(
    (l) =>
      app.favorites.includes(l.id) &&
      isVisibleToTravelers(
        l,
        app.disabledCategories,
        app.regions.filter((r) => !r.enabled).map((r) => r.id),
        app.settings.showDemoListings !== false,
        canUseTestMode(app, session),
      ),
  );
  return (
    <TravelShell wide>
      <PageHeader
        title="Обране"
        description={
          session.uid
            ? "Об'єкти, які ви зберегли у своєму обліковому записі Supabase."
            : "Об'єкти, які ви зберегли в цьому браузері."
        }
      />
      {items.length === 0 ? (
        <Empty
          title="Тут поки порожньо"
          text="Натисніть на серце на картці об'єкта, щоб зберегти його."
          action={
            <Button asChild>
              <Link to="/">Відкрити карту</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((l, i) => (
            <ListingCard key={l.id} listing={l} eager={i < 4} />
          ))}
        </div>
      )}
    </TravelShell>
  );
}

export function TripsPage() {
  const app = useApp();
  const [action, setAction] = useState<PendingAction | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{ listingId: string; title: string } | null>(
    null,
  );
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState("");
  const [threadId, setThreadId] = useState("");
  const [replyText, setReplyText] = useState("");
  const me = currentUser(app);
  const today = toISODate(new Date());
  const mine = app.bookings.filter((b) => isTravelerOfRecord(b, me));
  const myThreads = app.threads.filter((t) => isTravelerOfRecord(t, me));
  const activeThread = myThreads.find((t) => t.id === threadId) ?? myThreads[0];

  return (
    <TravelShell>
      <PageHeader
        title="Мої бронювання"
        description="Відстежуйте підтверджені бронювання, оплату безпосередньо власнику при заселенні, підтвердження проживання та повідомлення."
      />
      <TravelerOnly>
        <NotificationsPanel
          role="traveler"
          title="Сповіщення про бронювання"
          maxItems={6}
          className="mb-5"
        />
        {mine.length === 0 ? (
          <Empty
            title="Бронювань ще немає"
            action={
              <Button asChild>
                <Link to="/">Знайти житло</Link>
              </Button>
            }
          />
        ) : (
          <ul className="space-y-3">
            {mine.map((b) => {
              const l = app.listings.find((x) => x.id === b.listingId);
              const alreadyReviewed = app.reviews.some(
                (r) =>
                  r.listingId === b.listingId &&
                  me &&
                  (r.authorId === me.id || (me.uid && r.authorUid === me.uid)),
              );
              const directMethod = b.paymentMethod ?? "cash";
              const directStatus = b.hostPaymentStatus ?? "awaiting_onsite";
              const canConfirmStay =
                (b.status === "checked_in" ||
                  b.status === "awaiting_stay_confirmation" ||
                  (b.status === "confirmed" && b.to <= today)) &&
                (!b.travelerStayConfirmation || b.travelerStayConfirmation === "pending");
              const canOpenDispute =
                b.status === "confirmed" ||
                b.status === "checked_in" ||
                b.status === "awaiting_stay_confirmation" ||
                b.status === "completed";

              return (
                <li
                  key={b.id}
                  data-testid="trip"
                  className="grid animate-rise grid-cols-[6rem_minmax(0,1fr)] gap-3 rounded-xl border bg-card p-3 shadow-(--shadow-card) sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:items-center"
                >
                  <img
                    src={l?.photos[0]}
                    alt=""
                    loading="lazy"
                    width={1400}
                    height={933}
                    className="aspect-[4/3] w-full rounded-lg object-cover"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <BookingStatusPill status={b.status} />
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          directStatus === "owner_confirmed"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : directStatus === "disputed"
                              ? "bg-destructive/15 text-destructive"
                              : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {HOST_PAYMENT_STATUS_LABELS[directStatus]}
                      </span>
                      <span className="tabular text-xs text-muted-foreground">{b.id}</span>
                    </div>
                    {l ? (
                      <Link
                        to="/listing/$id"
                        params={{ id: l.id }}
                        className="mt-1.5 block truncate font-semibold hover:underline"
                      >
                        {l.title}
                      </Link>
                    ) : (
                      <p className="mt-1.5 font-semibold">Об'єкт видалено</p>
                    )}
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {fmtDate(b.from, false)} – {fmtDate(b.to)} · {nightsLabel(b.nights)} ·{" "}
                      {guestsLabel(b.guests)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Оплата безпосередньо власнику при заселенні ·{" "}
                      {DIRECT_PAYMENT_METHOD_LABELS[directMethod]}
                    </p>
                    {directStatus === "owner_confirmed" && (
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Відмітка власника, не є банківським підтвердженням переказу
                      </p>
                    )}
                    {b.travelerStayConfirmation && b.travelerStayConfirmation !== "pending" && (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Ваша відмітка проживання:{" "}
                        {
                          {
                            confirmed: "Проживання підтверджено",
                            no_show: "Заїзд не відбувся",
                            early_checkout: "Достроковий виїзд",
                            issue: "Повідомлено про проблему",
                          }[b.travelerStayConfirmation]
                        }
                      </p>
                    )}
                    {b.disputeReason && (
                      <p className="mt-0.5 text-xs text-destructive">
                        Спір / перевірка: {b.disputeReason}
                      </p>
                    )}
                    {(b.rejectionReason || b.refundReason) &&
                      (b.status === "rejected" || b.status === "cancelled") && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Причина: {b.rejectionReason ?? b.refundReason}
                        </p>
                      )}
                  </div>
                  <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-1 sm:flex-col sm:items-end">
                    <span className="tabular font-display text-lg font-semibold">
                      {money(b.total, b.currency)}
                    </span>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {canConfirmStay && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => {
                              try {
                                submitStayConfirmation(b.id, "traveler", "confirmed");
                                toast.success("Проживання підтверджено");
                              } catch (err) {
                                toast.error(
                                  err instanceof Error ? err.message : "Помилка підтвердження",
                                );
                              }
                            }}
                          >
                            Підтвердити проживання
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setAction({
                                title: "Повідомити про проблему з проживанням?",
                                description: `Бронювання ${b.id} буде переведено у статус «Потребує перевірки» адміністратором.`,
                                confirmLabel: "Надіслати",
                                reasonLabel: "Опишіть проблему",
                                onConfirm: (reason) => {
                                  submitStayConfirmation(b.id, "traveler", "issue", { note: reason });
                                  toast.success("Звернення зафіксовано для перевірки");
                                },
                              })
                            }
                          >
                            Повідомити про проблему
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setAction({
                                title: "Позначити, що заїзд не відбувся?",
                                description: `Бронювання ${b.id} буде перевірено платформою перед фінальним закриттям.`,
                                confirmLabel: "Підтвердити",
                                reasonLabel: "Коментар (необов'язково)",
                                onConfirm: (reason) => {
                                  submitStayConfirmation(b.id, "traveler", "no_show", {
                                    note: reason,
                                  });
                                  toast.success("Інформацію про незаїзд передано");
                                },
                              })
                            }
                          >
                            Незаїзд
                          </Button>
                        </>
                      )}
                      {canOpenDispute && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setAction({
                              title: "Відкрити спір щодо бронювання?",
                              description: `Бронювання ${b.id} буде передано адміністратору ROVVELA для розгляду.`,
                              confirmLabel: "Відкрити спір",
                              reasonLabel: "Опис ситуації (обов'язково)",
                              onConfirm: (reason) => {
                                openBookingDispute(b.id, "stay", reason);
                                toast.success("Спір відкрито та передано на перевірку");
                              },
                            })
                          }
                        >
                          Відкрити спір
                        </Button>
                      )}
                      {(b.status === "awaiting_payment" ||
                        b.status === "pending" ||
                        b.status === "confirmed") && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setAction({
                              title: "Скасувати бронювання?",
                              description: `Бронювання ${b.id} буде скасовано, зайняті дати у календарі звільнено, а комісія за невідбуте проживання не нараховується.`,
                              confirmLabel: "Скасувати бронювання",
                              destructive: true,
                              onConfirm: () => {
                                void cancelBookingWithPolicyRefund(b.id, "traveler")
                                  .then(() => {
                                    toast.success("Бронювання скасовано, дати звільнено");
                                  })
                                  .catch((err) =>
                                    toast.error(
                                      err instanceof Error ? err.message : "Помилка скасування",
                                    ),
                                  );
                              },
                            });
                          }}
                        >
                          Скасувати
                        </Button>
                      )}
                    </div>
                    {b.status === "completed" &&
                      l &&
                      (alreadyReviewed ? (
                        <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-muted-foreground">
                          Відгук залишено
                        </span>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setReviewTarget({ listingId: b.listingId, title: l.title });
                            setReviewRating(5);
                            setReviewText("");
                          }}
                        >
                          <Star className="size-3.5" /> Залишити відгук
                        </Button>
                      ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {myThreads.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <MessageSquare className="size-4 text-primary" /> Повідомлення з власниками
            </h2>
            <div className="grid overflow-hidden rounded-xl border bg-card md:grid-cols-[15rem_minmax(0,1fr)]">
              <div className="border-r">
                {myThreads.map((item) => {
                  const hostName =
                    app.users.find(
                      (u) => u.id === item.hostId || (item.hostUid && u.uid === item.hostUid),
                    )?.name ?? "Власник";
                  const listingTitle =
                    app.listings.find((l) => l.id === item.listingId)?.title ?? item.listingId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setThreadId(item.id)}
                      className={`w-full border-b p-3.5 text-left transition-colors ${activeThread?.id === item.id ? "bg-accent" : "hover:bg-muted"}`}
                    >
                      <p className="text-sm font-medium">{hostName}</p>
                      <p className="truncate text-xs text-muted-foreground">{listingTitle}</p>
                    </button>
                  );
                })}
              </div>
              <div className="p-4">
                {activeThread && (
                  <>
                    <div className="max-h-72 space-y-2.5 overflow-y-auto pb-3">
                      {activeThread.messages.map((m, idx) => (
                        <div
                          key={idx}
                          className={`max-w-[85%] rounded-lg p-3 text-sm ${m.from === "guest" ? "ml-auto bg-primary text-primary-foreground" : "bg-muted"}`}
                        >
                          <p>{m.text}</p>
                          <p className="mt-1 text-[10px] opacity-60">
                            {fmtDate(m.at)} · {m.at.slice(11, 16)}
                          </p>
                        </div>
                      ))}
                    </div>
                    <form
                      className="mt-2 flex gap-2 border-t pt-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!replyText.trim()) return;
                        try {
                          sendTravelerMessage(activeThread.listingId, replyText);
                          setReplyText("");
                          toast.success("Повідомлення надіслано");
                        } catch (err) {
                          toast.error(
                            err instanceof Error
                              ? err.message
                              : "Не вдалося надіслати повідомлення",
                          );
                        }
                      }}
                    >
                      <input
                        aria-label="Повідомлення власнику"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Напишіть власнику…"
                        className={inputClass}
                      />
                      <Button type="submit" disabled={!replyText.trim()}>
                        Надіслати
                      </Button>
                    </form>
                  </>
                )}
              </div>
            </div>
          </section>
        )}
      </TravelerOnly>

      <Dialog open={!!reviewTarget} onOpenChange={(o) => !o && setReviewTarget(null)}>
        <DialogContent>
          <DialogTitle>Залишити відгук</DialogTitle>
          <DialogDescription>{reviewTarget?.title}</DialogDescription>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!reviewTarget) return;
              try {
                addReview(reviewTarget.listingId, reviewRating, reviewText);
                setReviewTarget(null);
                toast.success("Дякуємо! Відгук опубліковано");
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Не вдалося зберегти відгук");
              }
            }}
          >
            <div>
              <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Оцінка</span>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`Оцінка ${star}`}
                    onClick={() => setReviewRating(star)}
                    className="rounded-md p-1 hover:bg-accent"
                  >
                    <Star
                      className={`size-6 ${star <= reviewRating ? "fill-ember text-ember" : "text-muted-foreground"}`}
                    />
                  </button>
                ))}
              </div>
            </div>
            <Field label="Ваш враження від проживання">
              <textarea
                required
                minLength={3}
                rows={4}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                placeholder="Розкажіть про чистоту, розташування та спілкування з власником…"
                className={`${inputClass} h-auto py-2`}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setReviewTarget(null)}>
                Скасувати
              </Button>
              <Button type="submit" disabled={reviewText.trim().length < 3}>
                Опублікувати відгук
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog action={action} onClose={() => setAction(null)} />
    </TravelShell>
  );
}

export function ProfilePage() {
  const app = useApp();
  const session = useAuthSession();
  const user = currentUser(app);
  const [form, setForm] = useState({ name: "", email: "", phone: "", city: "", about: "" });
  const [action, setAction] = useState<PendingAction | null>(null);
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketMessage, setTicketMessage] = useState("");
  const [ticketReply, setTicketReply] = useState<Record<string, string>>({});

  useEffect(() => {
    if (user)
      setForm({
        name: user.name,
        email: user.email,
        phone: user.phone,
        city: user.city,
        about: user.about,
      });
  }, [user]);
  const trips = app.bookings.filter((b) => isTravelerOfRecord(b, user));
  const myTickets = app.tickets.filter(
    (t) => user && (t.userId === user.id || (user.uid && t.userUid === user.uid)),
  );

  return (
    <TravelShell>
      <PageHeader title="Профіль мандрівника" />
      <TravelerOnly>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="space-y-5">
            <NotificationsPanel
              role="traveler"
              title="Останні сповіщення"
              maxItems={5}
            />
            <Panel title="Особисті дані" action={<DemoTag>Supabase профіль</DemoTag>}>
              <form
                className="grid gap-4 sm:grid-cols-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!user) return;
                  if (form.name.trim().length < 2) return toast.error("Вкажіть ім'я");
                  updateProfile(user.id, form);
                  return toast.success("Профіль збережено");
                }}
              >
                <Field label="Ім'я та прізвище">
                  <input
                    className={inputClass}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </Field>
                <Field label="Місто">
                  <input
                    className={inputClass}
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                  />
                </Field>
                <Field label="Ел. пошта">
                  <input
                    type="email"
                    disabled={Boolean(session.uid)}
                    className={inputClass}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </Field>
                <Field label="Телефон">
                  <input
                    className={inputClass}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </Field>
                <Field label="Про себе" className="sm:col-span-2">
                  <textarea
                    rows={3}
                    className={`${inputClass} h-auto py-2`}
                    value={form.about}
                    onChange={(e) => setForm({ ...form, about: e.target.value })}
                    placeholder="Кілька слів для власників житла"
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Button type="submit">Зберегти</Button>
                </div>
              </form>
            </Panel>

            <Panel
              title="Звернення в підтримку"
              action={<LifeBuoy className="size-4 text-primary" />}
            >
              <form
                className="grid gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    const id = createTicket("traveler", ticketSubject, ticketMessage);
                    setTicketSubject("");
                    setTicketMessage("");
                    toast.success(`Звернення ${id} створено`);
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : "Не вдалося створити звернення",
                    );
                  }
                }}
              >
                <Field label="Тема звернення">
                  <input
                    required
                    minLength={3}
                    className={inputClass}
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    placeholder="Наприклад, питання щодо скасування бронювання"
                  />
                </Field>
                <Field label="Повідомлення">
                  <textarea
                    required
                    minLength={5}
                    rows={2}
                    className={`${inputClass} h-auto py-2`}
                    value={ticketMessage}
                    onChange={(e) => setTicketMessage(e.target.value)}
                    placeholder="Опишіть вашу ситуацію…"
                  />
                </Field>
                <div>
                  <Button type="submit" size="sm">
                    Надіслати звернення
                  </Button>
                </div>
              </form>

              {myTickets.length > 0 && (
                <div className="mt-5 space-y-3 border-t pt-4">
                  {myTickets.map((t) => (
                    <div key={t.id} className="rounded-lg border p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium">{t.subject}</p>
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">
                          {
                            { open: "Відкрито", in_progress: "В роботі", resolved: "Вирішено" }[
                              t.status
                            ]
                          }
                        </span>
                      </div>
                      <div className="mt-2 space-y-2">
                        {t.messages.map((m, idx) => (
                          <div
                            key={idx}
                            className={`rounded-md px-3 py-2 text-xs ${m.from === "support" ? "bg-accent" : "bg-muted"}`}
                          >
                            <p className="font-semibold">
                              {m.from === "support" ? "Підтримка" : "Ви"} · {fmtDateTime(m.at)}
                            </p>
                            <p className="mt-0.5 whitespace-pre-wrap">{m.text}</p>
                          </div>
                        ))}
                      </div>
                      {t.status !== "resolved" && (
                        <form
                          className="mt-2 flex gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const text = (ticketReply[t.id] ?? "").trim();
                            if (!text) return;
                            replyUserTicket(t.id, text);
                            setTicketReply((prev) => ({ ...prev, [t.id]: "" }));
                            toast.success("Повідомлення додано");
                          }}
                        >
                          <input
                            aria-label={`Відповідь у тікет ${t.id}`}
                            className={inputClass}
                            value={ticketReply[t.id] ?? ""}
                            onChange={(e) =>
                              setTicketReply((prev) => ({ ...prev, [t.id]: e.target.value }))
                            }
                            placeholder="Додати уточнення…"
                          />
                          <Button
                            type="submit"
                            size="sm"
                            variant="outline"
                            disabled={!(ticketReply[t.id] ?? "").trim()}
                          >
                            Відповісти
                          </Button>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl border bg-card p-4">
              <Avatar name={user?.name ?? "Гість"} className="size-12 text-sm" />
              <div className="min-w-0">
                <p className="truncate font-semibold">{user?.name}</p>
                <p className="text-xs text-muted-foreground">з {fmtDate(user?.joinedAt ?? "")}</p>
              </div>
            </div>
            <Link
              to="/trips"
              className="flex items-center gap-3 rounded-xl border bg-card p-4 transition-colors hover:bg-accent/50"
            >
              <CalendarCheck className="size-5 text-primary" />
              <span className="flex-1 text-sm font-medium">Бронювання</span>
              <span className="tabular font-display text-lg font-semibold">{trips.length}</span>
            </Link>
            <Link
              to="/favorites"
              className="flex items-center gap-3 rounded-xl border bg-card p-4 transition-colors hover:bg-accent/50"
            >
              <Heart className="size-5 text-primary" />
              <span className="flex-1 text-sm font-medium">Обране</span>
              <span className="tabular font-display text-lg font-semibold">
                {app.favorites.length}
              </span>
            </Link>
            <div className="space-y-3 rounded-xl border bg-card p-4 text-sm">
              <div className="flex items-center gap-2 font-semibold">
                <FileText className="size-4 text-primary" />
                <span>Юридичні документи та згоди</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {user?.legalAcceptedAt
                  ? `Умови прийнято (v${user.legalVersion ?? CURRENT_LEGAL_VERSION}) · ${fmtDateTime(user.legalAcceptedAt)}`
                  : "Ознайомтеся з правилами платформи ROVVELA та політиками конфіденційності."}
              </p>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={Boolean(user?.marketingConsent)}
                  onChange={(e) => {
                    try {
                      updateMarketingConsent(e.target.checked);
                      toast.success(
                        e.target.checked
                          ? "Підписку на новини та пропозиції ROVVELA увімкнено"
                          : "Підписку на маркетингові розсилки вимкнено",
                      );
                    } catch (err) {
                      toast.error(
                        err instanceof Error ? err.message : "Не вдалося оновити налаштування",
                      );
                    }
                  }}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>Отримувати новини та акційні пропозиції ROVVELA (необов'язково)</span>
              </label>
              <div className="flex flex-col gap-2">
                <Button variant="outline" size="sm" asChild className="w-full">
                  <Link to="/legal">Відкрити юридичні документи</Link>
                </Button>
                <Button
                  size="sm"
                  asChild
                  className="w-full"
                >
                  <Link to="/host">
                    <KeyRound className="size-3.5" />{" "}
                    {session.isAdmin || session.canHost || user?.role === "host"
                      ? "Кабінет власника"
                      : "Стати власником об'єкта"}
                  </Link>
                </Button>
                {session.isAdmin && (
                  <Button variant="outline" size="sm" asChild className="w-full">
                    <Link to="/control">
                      <ShieldCheck className="size-3.5" /> Панель адміністратора
                    </Link>
                  </Button>
                )}
              </div>
            </div>
            {session.dbSeeded === false && (
              <Button
                variant="outline"
                className="w-full"
                onClick={() =>
                  setAction({
                    title: "Скинути локальний кеш?",
                    description:
                      "Локальні зміни в цьому браузері буде повернуто до початкових демо-даних.",
                    confirmLabel: "Скинути",
                    destructive: true,
                    onConfirm: () => {
                      resetDemo();
                      toast.success("Локальні дані відновлено");
                    },
                  })
                }
              >
                <RotateCcw /> Скинути локальні дані
              </Button>
            )}
          </div>
        </div>
      </TravelerOnly>
      <ConfirmDialog action={action} onClose={() => setAction(null)} />
    </TravelShell>
  );
}

const ROLE_CARDS: {
  role: Role;
  to: "/" | "/host" | "/control";
  icon: typeof Compass;
  product: string;
  text: string;
}[] = [
  {
    role: "traveler",
    to: "/",
    icon: Compass,
    product: "ROVVELA TRAVEL",
    text: "Карта, пошук, обране, бронювання та профіль.",
  },
  {
    role: "host",
    to: "/host",
    icon: KeyRound,
    product: "ROVVELA HOST",
    text: "Кабінет власника: об'єкти, календар, доходи, додавання житла.",
  },
  {
    role: "admin",
    to: "/control",
    icon: ShieldCheck,
    product: "ROVVELA CONTROL",
    text: "Панель керування: модерація, користувачі, платежі, аналітика.",
  },
];

type AuthMode = "login" | "register" | "reset";

export function LoginPage() {
  const app = useApp();
  const session = useAuthSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [registerRole, setRegisterRole] = useState<SelfRegistrableRole>("traveler");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [legalAgreed, setLegalAgreed] = useState(false);
  const [hostCoopAgreed, setHostCoopAgreed] = useState(false);
  const [marketingAgreed, setMarketingAgreed] = useState(false);
  const [resetSentTo, setResetSentTo] = useState("");
  const [justSignedIn, setJustSignedIn] = useState(false);
  const [providers, setProviders] = useState<AuthProviderAvailability | null>(null);
  const hostAgreementVersion = getCurrentHostAgreementVersion(app);

  const visibleCards = ROLE_CARDS.filter((c) => (c.role === "admin" ? session.isAdmin : true));

  useEffect(() => {
    const feedback = consumeUrlAuthFeedback();
    if (feedback.errorMessage) {
      toast.error(feedback.errorMessage);
    }
    if (feedback.isRecovery) {
      setPasswordRecoveryMode(true);
    }
    if (import.meta.env.MODE === "test") return;
    let active = true;
    void fetchAuthProviderAvailability().then((res) => {
      if (active) setProviders(res);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!session.authReady || !session.uid || !session.emailVerified || session.passwordRecovery) {
      return;
    }
    // Admins must ALWAYS land directly in ROVVELA CONTROL, never on a Traveler/Host role-picker
    if (session.isAdmin) {
      if (justSignedIn) setJustSignedIn(false);
      setRole("admin");
      void navigate({ to: "/control", replace: true });
      return;
    }
    if (!justSignedIn) return;
    setJustSignedIn(false);
    if (session.accountRole === "host") {
      setRole("host");
      void navigate({ to: "/host", replace: true });
    } else {
      setRole("traveler");
      void navigate({ to: "/profile", replace: true });
    }
  }, [
    justSignedIn,
    session.authReady,
    session.uid,
    session.emailVerified,
    session.isAdmin,
    session.accountRole,
    session.passwordRecovery,
    navigate,
  ]);

  const handleOAuthLogin = (provider: "google" | "apple" | "facebook") => {
    setBusy(true);
    const roleOpts = mode === "register" ? { requestedRole: registerRole } : undefined;
    const label = provider === "google" ? "Google" : provider === "apple" ? "Apple" : "Facebook";
    const action =
      provider === "google"
        ? loginWithGoogle(roleOpts)
        : provider === "apple"
          ? loginWithApple(roleOpts)
          : loginWithFacebook(roleOpts);

    void action
      .then(() => {
        try {
          acceptLegalDocuments(CURRENT_LEGAL_VERSION);
        } catch {
          /* ignore if unverified or redirect in progress */
        }
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : `Не вдалося увійти через ${label}`);
        setBusy(false);
      });
  };

  const handleGoogleLogin = () => handleOAuthLogin("google");
  const handleAppleLogin = () => handleOAuthLogin("apple");
  const handleFacebookLogin = () => handleOAuthLogin("facebook");

  const handleEmailLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    void loginWithEmailAccount(email, password)
      .then(() => {
        setPassword("");
        setJustSignedIn(true);
        toast.success("Вхід виконано успішно");
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Не вдалося увійти"))
      .finally(() => setBusy(false));
  };

  const handleEmailRegister = (e: React.FormEvent) => {
    e.preventDefault();
    if (!legalAgreed) {
      toast.error("Погодьтеся з обов'язковими умовами ROVVELA перед реєстрацією");
      return;
    }
    if (registerRole === "host" && !hostCoopAgreed) {
      toast.error(
        `Для реєстрації власника необхідно прийняти «Умови співпраці власника з ROVVELA» (v${hostAgreementVersion})`,
      );
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Паролі не співпадають");
      return;
    }
    setBusy(true);
    void registerWithEmailAccount(name, email, password, {
      marketingConsent: marketingAgreed,
      requestedRole: registerRole,
    })
      .then(({ verificationSent }) => {
        if (registerRole === "host") {
          try {
            acceptHostLegalAgreement(hostAgreementVersion);
          } catch {
            // Will be persisted upon email verification / first listing publish
          }
        }
        setPassword("");
        setConfirmPassword("");
        setJustSignedIn(true);
        toast.success(
          verificationSent
            ? "Акаунт створено! Перевірте пошту для підтвердження."
            : "Акаунт створено та активовано!",
        );
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Помилка реєстрації"))
      .finally(() => setBusy(false));
  };

  const handlePasswordReset = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    void sendResetPasswordEmail(email)
      .then(() => {
        setResetSentTo(email.trim());
        toast.success("Інструкцію для скидання пароля надіслано на пошту");
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Помилка відновлення"))
      .finally(() => setBusy(false));
  };

  const handleCompleteRecovery = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Пароль має містити щонайменше 8 символів");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.error("Паролі не співпадають");
      return;
    }
    setBusy(true);
    void completePasswordReset(newPassword)
      .then(() => {
        setNewPassword("");
        setConfirmNewPassword("");
        toast.success("Новий пароль успішно збережено");
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Не вдалося оновити пароль"))
      .finally(() => setBusy(false));
  };

  const googleAvailable = providers?.google === true;
  const appleAvailable = providers?.apple === true;
  const facebookAvailable = providers?.facebook === true;

  return (
    <TravelShell>
      <div className="mx-auto max-w-3xl py-4">
        <DemoTag>Supabase Auth</DemoTag>
        <h1 className="mt-3 text-3xl font-semibold">
          {session.passwordRecovery
            ? "Встановлення нового пароля"
            : session.uid
              ? session.emailVerified
                ? "Робочий простір ROVVELA"
                : "Підтвердження електронної пошти"
              : mode === "register"
                ? "Реєстрація в ROVVELA NEXT"
                : mode === "reset"
                  ? "Відновлення пароля"
                  : "Увійдіть у ROVVELA NEXT"}
        </h1>
        <p className="mt-2 max-w-xl text-muted-foreground">
          {session.passwordRecovery
            ? "Введіть новий пароль для завершення відновлення доступу до вашого облікового запису."
            : session.uid
              ? session.emailVerified
                ? `Ви авторизовані як ${session.displayName ?? session.email}. Оберіть інтерфейс для роботи.`
                : `Акаунт ${session.email} створено. Завершіть підтвердження пошти для доступу до бронювань та кабінету.`
              : "Увійдіть за електронною поштою або доступним OAuth-провайдером. Після підтвердження ви зможете бронювати житло або керувати власними об'єктами."}
        </p>

        {session.passwordRecovery ? (
          <div className="mt-6 rounded-xl border bg-card p-5 shadow-(--shadow-card) sm:p-6">
            <form className="space-y-4" onSubmit={handleCompleteRecovery}>
              <Field label="Новий пароль (мін. 8 символів)">
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Введіть новий пароль"
                  className={inputClass}
                />
              </Field>
              <Field label="Підтвердження нового пароля">
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Повторіть новий пароль"
                  className={inputClass}
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy}>
                  <KeyRound /> {busy ? "Зберігаємо…" : "Зберегти новий пароль"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPasswordRecoveryMode(false)}
                >
                  Скасувати
                </Button>
              </div>
            </form>
          </div>
        ) : !session.uid ? (
          <div className="mt-6 rounded-xl border bg-card p-5 shadow-(--shadow-card) sm:p-6">
            <div className="mb-5 flex flex-wrap gap-2 border-b pb-4">
              <Button
                type="button"
                size="sm"
                variant={mode === "login" ? "default" : "outline"}
                onClick={() => {
                  setMode("login");
                  setResetSentTo("");
                }}
              >
                <LogIn /> Вхід
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === "register" ? "default" : "outline"}
                onClick={() => {
                  setMode("register");
                  setResetSentTo("");
                }}
              >
                <UserPlus /> Реєстрація
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === "reset" ? "default" : "outline"}
                onClick={() => {
                  setMode("reset");
                  setResetSentTo("");
                }}
              >
                <KeyRound /> Відновити пароль
              </Button>
            </div>

            {mode === "login" && (
              <form className="space-y-4" onSubmit={handleEmailLogin}>
                <Field label="Електронна пошта">
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className={inputClass}
                  />
                </Field>
                <Field label="Пароль">
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Ваш пароль"
                    className={inputClass}
                  />
                </Field>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button type="submit" disabled={busy}>
                    <Mail /> {busy ? "Входимо…" : "Увійти за email"}
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("reset");
                      setResetSentTo("");
                    }}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    Забули пароль?
                  </button>
                </div>
              </form>
            )}

            {mode === "register" && (
              <form className="space-y-4" onSubmit={handleEmailRegister}>
                <Field label="Тип облікового запису">
                  <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Тип облікового запису">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={registerRole === "traveler"}
                      onClick={() => setRegisterRole("traveler")}
                      className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
                        registerRole === "traveler"
                          ? "border-primary bg-primary/5"
                          : "bg-background hover:bg-accent/50"
                      }`}
                    >
                      <Compass className="mt-0.5 size-4 shrink-0 text-primary" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-foreground">Мандрівник</span>
                        <span className="block text-xs text-muted-foreground">
                          Пошук і бронювання житла в Україні
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={registerRole === "host"}
                      onClick={() => setRegisterRole("host")}
                      className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
                        registerRole === "host"
                          ? "border-primary bg-primary/5"
                          : "bg-background hover:bg-accent/50"
                      }`}
                    >
                      <KeyRound className="mt-0.5 size-4 shrink-0 text-primary" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-foreground">Власник</span>
                        <span className="block text-xs text-muted-foreground">
                          Публікація об'єктів, календар і бронювання
                        </span>
                      </span>
                    </button>
                  </div>
                </Field>
                <Field label="Ім'я та прізвище">
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Олена Коваленко"
                    className={inputClass}
                  />
                </Field>
                <Field label="Електронна пошта">
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className={inputClass}
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Пароль (мін. 8 символів)">
                    <input
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Щонайменше 8 символів"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Підтвердження пароля">
                    <input
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Повторіть пароль"
                      className={inputClass}
                    />
                  </Field>
                </div>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={legalAgreed}
                    onChange={(e) => setLegalAgreed(e.target.checked)}
                    className="mt-0.5 size-4 rounded border-input accent-primary"
                  />
                  <span>
                    <strong className="text-foreground">Обов'язково:</strong> я погоджуюся з{" "}
                    <Link
                      to="/legal/$slug"
                      params={{ slug: "terms" }}
                      className="font-medium text-foreground underline"
                    >
                      Угодою користувача
                    </Link>
                    ,{" "}
                    <Link
                      to="/legal/$slug"
                      params={{ slug: "public-offer" }}
                      className="font-medium text-foreground underline"
                    >
                      Публічною офертою
                    </Link>
                    ,{" "}
                    <Link
                      to="/legal/$slug"
                      params={{ slug: "privacy" }}
                      className="font-medium text-foreground underline"
                    >
                      Політикою конфіденційності
                    </Link>{" "}
                    та{" "}
                    <Link
                      to="/legal/$slug"
                      params={{ slug: "personal-data" }}
                      className="font-medium text-foreground underline"
                    >
                      Політикою обробки персональних даних
                    </Link>
                    {registerRole === "host" && (
                      <>
                        , а також{" "}
                        <Link
                          to="/legal/$slug"
                          params={{ slug: "host-terms" }}
                          className="font-medium text-foreground underline"
                        >
                          Угодою для власників об'єктів
                        </Link>{" "}
                        та{" "}
                        <Link
                          to="/legal/$slug"
                          params={{ slug: "listing-rules" }}
                          className="font-medium text-foreground underline"
                        >
                          Правилами розміщення об'єктів
                        </Link>
                      </>
                    )}{" "}
                    ROVVELA.
                  </span>
                </label>
                {registerRole === "host" && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs leading-relaxed text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={hostCoopAgreed}
                      onChange={(e) => setHostCoopAgreed(e.target.checked)}
                      className="mt-0.5 size-4 rounded border-input accent-primary"
                    />
                    <span>
                      <strong className="text-foreground">
                        Обов&apos;язково для власників (v{hostAgreementVersion}):
                      </strong>{" "}
                      я приймаю{" "}
                      <Link
                        to="/legal/$slug"
                        params={{ slug: "host-terms" }}
                        className="font-medium text-foreground underline"
                      >
                        Умови співпраці власника з ROVVELA
                      </Link>
                      , включаючи порядок розрахунків напряму з гостями, нарахування та сплати
                      комісії ROVVELA за фактично завершені проживання, перевірку статусу проживання
                      та правила обмеження нових бронювань при тривалій прострочці. Електронне
                      прийняття фіксується в обліковому записі (не є КЕП).
                    </span>
                  </label>
                )}
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border bg-muted/20 p-3 text-xs leading-relaxed text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={marketingAgreed}
                    onChange={(e) => setMarketingAgreed(e.target.checked)}
                    className="mt-0.5 size-4 rounded border-input accent-primary"
                  />
                  <span>
                    <strong>Необов'язково:</strong> я погоджуюся отримувати новини, оновлення та акційні пропозиції ROVVELA електронною поштою (згоду можна відкликати в профілі у будь-який момент).
                  </span>
                </label>
                <Button type="submit" disabled={busy}>
                  <UserPlus />{" "}
                  {busy
                    ? "Створюємо акаунт…"
                    : registerRole === "host"
                      ? "Зареєструватися як власник"
                      : "Зареєструватися як мандрівник"}
                </Button>
              </form>
            )}

            {mode === "reset" && (
              <form className="space-y-4" onSubmit={handlePasswordReset}>
                <Field label="Електронна пошта облікового запису">
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className={inputClass}
                  />
                </Field>
                {resetSentTo && (
                  <p className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm">
                    Лист для скидання пароля надіслано на{" "}
                    <span className="font-medium">{resetSentTo}</span>. Перевірте поштову скриньку.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={busy}>
                    <KeyRound /> {busy ? "Надсилаємо…" : "Надіслати лист для скидання"}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setMode("login")}>
                    Повернутися до входу
                  </Button>
                </div>
              </form>
            )}

            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-border" />
              <span className="text-xs uppercase tracking-widest text-muted-foreground">
                швидкий вхід через OAuth
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={busy}
                className="h-auto min-h-10 w-full whitespace-normal px-3.5 py-2.5 text-center"
                onClick={handleGoogleLogin}
              >
                <GoogleBrandIcon /> {busy ? "Авторизація…" : "Увійти через Google"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={busy}
                className="h-auto min-h-10 w-full whitespace-normal px-3.5 py-2.5 text-center"
                onClick={handleAppleLogin}
              >
                <AppleBrandIcon /> {busy ? "Авторизація…" : "Увійти через Apple"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={busy}
                className="h-auto min-h-10 w-full whitespace-normal px-3.5 py-2.5 text-center"
                onClick={handleFacebookLogin}
              >
                <FacebookBrandIcon /> {busy ? "Авторизація…" : "Увійти через Facebook"}
              </Button>
            </div>
            {providers?.loaded && (!googleAvailable || !appleAvailable || !facebookAvailable) && (
              <p className="mt-2.5 text-xs text-muted-foreground">
                Поточний стан Supabase Auth:{" "}
                {[
                  googleAvailable ? "Google — активний" : null,
                  appleAvailable ? "Apple — активний" : null,
                  facebookAvailable ? "Facebook — активний" : null,
                ]
                  .filter(Boolean)
                  .join(", ") || "активний вхід за Email + пароль"}
                .
              </p>
            )}
          </div>
        ) : !session.emailVerified ? (
          <EmailVerificationCard />
        ) : (
          <>
            {session.isAdmin && session.dbSeeded === false && (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ember/50 bg-ember/10 p-4 text-sm">
                <div>
                  <p className="font-semibold">Первинне наповнення бази даних</p>
                  <p className="text-xs text-muted-foreground">
                    Перенесіть 42 демонстраційні об'єкти у Supabase PostgreSQL.
                  </p>
                </div>
                <Button
                  size="sm"
                  disabled={busy || session.syncing}
                  onClick={() => {
                    setBusy(true);
                    void seedDatabase()
                      .then(() => toast.success("Демо-дані імпортовано у Supabase"))
                      .catch((err) =>
                        toast.error(err instanceof Error ? err.message : "Помилка імпорту"),
                      )
                      .finally(() => setBusy(false));
                  }}
                >
                  <Database />{" "}
                  {busy || session.syncing ? "Імпортуємо…" : "Імпортувати демо-дані в Supabase"}
                </Button>
              </div>
            )}

            <div
              className={`mt-6 grid gap-3 ${visibleCards.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
            >
              {visibleCards.map(({ role, to, icon: Icon, product, text }) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => {
                    setRole(role);
                    void navigate({ to });
                  }}
                  className={`group animate-rise rounded-xl border bg-card p-5 text-left shadow-(--shadow-card) transition-all hover:-translate-y-0.5 hover:shadow-(--shadow-float) ${app.role === role ? "border-primary" : ""}`}
                >
                  <span className="grid size-10 place-items-center rounded-lg bg-forest-deep text-ember">
                    <Icon className="size-5" />
                  </span>
                  <p className="mt-4 text-[10px] font-semibold tracking-[0.2em] text-muted-foreground">
                    {product}
                  </p>
                  <p className="mt-1 font-display text-lg font-semibold">{ROLE_LABELS[role]}</p>
                  <p className="mt-1.5 text-sm text-muted-foreground">{text}</p>
                  <span className="mt-4 inline-block text-sm font-medium text-primary group-hover:underline">
                    Відкрити →
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-5">
              <Button
                variant="outline"
                onClick={() =>
                  void logoutAccount().then(() => {
                    toast.success("Ви вийшли з акаунта");
                  })
                }
              >
                <LogOut /> Вийти з акаунта
              </Button>
            </div>
          </>
        )}
      </div>
    </TravelShell>
  );
}
