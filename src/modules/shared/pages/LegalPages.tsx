import { Link, useParams } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  History,
  Scale,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TravelShell } from "@/modules/travel/TravelShell";
import { fmtDateTime } from "../format";
import { getLegalDocList, interpolateOperatorRequisites } from "../legal-defaults";
import { getCurrentHostAgreementVersion, updateLegalDocument, useApp } from "../store";
import type { LegalConsentType, LegalDocSlug, LegalDocument } from "../types";
import { Empty, Field, inputClass, PageHeader, Panel } from "../ui/primitives";

const CATEGORY_TITLES: Record<LegalDocument["category"], string> = {
  general: "Загальні умови платформи та правила спільноти",
  privacy: "Конфіденційність, персональні дані, Cookies та GDPR",
  bookings: "Бронювання, скасування та повернення коштів",
  finance: "Комісія, угода власника, спори та відповідальність",
};

const AUDIENCE_LABELS: Record<NonNullable<LegalDocument["audience"]>, string> = {
  all: "Усі користувачі",
  traveler: "Мандрівники",
  host: "Власники об'єктів",
};

const CONSENT_TYPE_LABELS: Record<LegalConsentType, string> = {
  mandatory_registration: "Реєстрація (обов'язкова)",
  mandatory_host: "Угода власника (обов'язкова)",
  mandatory_update: "Оновлення умов (обов'язкова)",
  optional_marketing: "Маркетинг (опціональна)",
};

export function LegalIndexPage() {
  const app = useApp();
  const docs = getLegalDocList(app.legalDocs);
  const categories: LegalDocument["category"][] = ["general", "privacy", "bookings", "finance"];

  return (
    <TravelShell>
      <div className="space-y-6">
        <PageHeader
          title="Юридичні документи ROVVELA"
          description={`Повний пакет із ${docs.length} правил і політик платформи для України (українська мова · GDPR-сумісна структура, готова до локалізації).`}
        />

        <div className="space-y-6">
          {categories.map((cat) => {
            const items = docs.filter((d) => d.category === cat);
            return (
              <section key={cat} className="space-y-3">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Scale className="size-4 text-primary" /> {CATEGORY_TITLES[cat]}
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {items.map((docItem) => (
                    <Link
                      key={docItem.slug}
                      to="/legal/$slug"
                      params={{ slug: docItem.slug }}
                      className="group rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent/40"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="flex items-center gap-2 font-medium group-hover:text-primary">
                          <FileText className="size-4 shrink-0 text-muted-foreground" />
                          {docItem.title}
                        </h3>
                        <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 font-mono text-[11px]">
                          v{docItem.version}
                        </span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                        {docItem.summary}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
                        <span>
                          Оновлено: {fmtDateTime(docItem.updatedAt)}
                          {docItem.effectiveDate ? ` · Чинний з ${docItem.effectiveDate}` : ""}
                        </span>
                        <span>{AUDIENCE_LABELS[docItem.audience ?? "all"]}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </TravelShell>
  );
}

export function LegalDocPage() {
  const { slug } = useParams({ from: "/legal/$slug" });
  const app = useApp();
  const docs = getLegalDocList(app.legalDocs);
  const current = docs.find((d) => d.slug === slug) ?? docs[0];
  const renderedContent = current
    ? interpolateOperatorRequisites(current.content, app.settings)
    : "";

  return (
    <TravelShell wide>
      <div className="space-y-5">
        <Link
          to="/legal"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Усі юридичні документи ({docs.length})
        </Link>

        <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <aside className="space-y-1">
            <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Документи платформи ({docs.length})
            </p>
            {docs.map((item) => (
              <Link
                key={item.slug}
                to="/legal/$slug"
                params={{ slug: item.slug }}
                className={`block rounded-lg px-3 py-2 text-sm transition-colors ${
                  item.slug === current?.slug
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {item.title}
              </Link>
            ))}
          </aside>

          {current && (
            <Card className="space-y-5 p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                <div>
                  <h1 className="text-2xl font-semibold">{current.title}</h1>
                  <p className="mt-1 text-sm text-muted-foreground">{current.summary}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                    <span className="rounded bg-secondary px-2 py-0.5">
                      Мова: Українська (UK)
                    </span>
                    <span className="rounded bg-secondary px-2 py-0.5">
                      Аудиторія: {AUDIENCE_LABELS[current.audience ?? "all"]}
                    </span>
                    {current.effectiveDate && (
                      <span className="rounded bg-secondary px-2 py-0.5">
                        Дата набуття чинності: {current.effectiveDate}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <p className="font-mono font-medium text-foreground">Версія {current.version}</p>
                  <p className="mt-0.5">Оновлено: {fmtDateTime(current.updatedAt)}</p>
                </div>
              </div>

              <div className="whitespace-pre-line text-sm leading-7 text-foreground/90">
                {renderedContent}
              </div>
            </Card>
          )}
        </div>
      </div>
    </TravelShell>
  );
}

type ControlLegalTab = "editor" | "history" | "consents";

export function ControlLegalPage() {
  const app = useApp();
  const docs = getLegalDocList(app.legalDocs);
  const [tab, setTab] = useState<ControlLegalTab>("editor");
  const [selectedSlug, setSelectedSlug] = useState<LegalDocSlug>(docs[0]?.slug ?? "terms");
  const selected = docs.find((d) => d.slug === selectedSlug) ?? docs[0];

  const [title, setTitle] = useState(selected?.title ?? "");
  const [summary, setSummary] = useState(selected?.summary ?? "");
  const [version, setVersion] = useState(selected?.version ?? "2.0");
  const [effectiveDate, setEffectiveDate] = useState(
    selected?.effectiveDate ?? new Date().toISOString().slice(0, 10),
  );
  const [isMandatory, setIsMandatory] = useState(selected?.isMandatory !== false);
  const [notifyUsersOnUpdate, setNotifyUsersOnUpdate] = useState(false);
  const [content, setContent] = useState(selected?.content ?? "");

  useEffect(() => {
    if (!selected) return;
    setTitle(selected.title);
    setSummary(selected.summary);
    setVersion(selected.version);
    setEffectiveDate(selected.effectiveDate ?? new Date().toISOString().slice(0, 10));
    setIsMandatory(selected.isMandatory !== false);
    setNotifyUsersOnUpdate(false);
    setContent(selected.content);
  }, [selected]);

  const versions = app.legalDocVersions ?? [];
  const consents = app.legalConsents ?? [];

  return (
    <>
      <PageHeader
        title="Юридичні документи та згоди"
        description={`Управління ${docs.length} документами ROVVELA, історією редакцій і журналом прийнятих користувачами згод.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to="/control/settings">Реквізити оператора</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/legal">Публічна сторінка</Link>
            </Button>
          </div>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={tab === "editor" ? "default" : "outline"}
          onClick={() => setTab("editor")}
        >
          <FileText className="size-4" /> Редактор ({docs.length})
        </Button>
        <Button
          size="sm"
          variant={tab === "history" ? "default" : "outline"}
          onClick={() => setTab("history")}
        >
          <History className="size-4" /> Історія редакцій ({versions.length})
        </Button>
        <Button
          size="sm"
          variant={tab === "consents" ? "default" : "outline"}
          onClick={() => setTab("consents")}
        >
          <ClipboardCheck className="size-4" /> Згоди користувачів ({consents.length})
        </Button>
      </div>

      {tab === "editor" && (
        <div className="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <Panel title={`Документи (${docs.length})`}>
            <div className="space-y-1">
              {docs.map((d) => (
                <button
                  key={d.slug}
                  type="button"
                  onClick={() => setSelectedSlug(d.slug)}
                  className={`w-full rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                    d.slug === selectedSlug
                      ? "bg-primary/10 font-semibold text-primary"
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                >
                  <p className="truncate">{d.title}</p>
                  <p className="mt-0.5 font-mono text-[10px] opacity-75">
                    v{d.version} · {d.isMandatory !== false ? "Обов'язковий" : "Додатковий"}
                  </p>
                </button>
              ))}
            </div>
          </Panel>

          {selected && (
            <Panel
              title={selected.title}
              action={
                <Link
                  to="/legal/$slug"
                  params={{ slug: selected.slug }}
                  className="text-xs text-primary underline"
                >
                  Відкрити як користувач
                </Link>
              }
            >
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    updateLegalDocument(selected.slug, {
                      title,
                      summary,
                      version,
                      effectiveDate,
                      isMandatory,
                      requiresLawyerReview: false,
                      notifyUsersOnUpdate,
                      content,
                    });
                    setNotifyUsersOnUpdate(false);
                    toast.success(`Документ «${title}» (v${version}) збережено та зафіксовано в історії`);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Не вдалося зберегти документ");
                  }
                }}
              >
                <div className="grid gap-3 sm:grid-cols-[1fr_9rem_10rem]">
                  <Field label="Назва документа">
                    <input
                      required
                      className={inputClass}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </Field>
                  <Field label="Версія">
                    <input
                      required
                      className={inputClass}
                      value={version}
                      onChange={(e) => setVersion(e.target.value)}
                      placeholder="2.1"
                    />
                  </Field>
                  <Field label="Дата чинності">
                    <input
                      type="date"
                      required
                      className={inputClass}
                      value={effectiveDate}
                      onChange={(e) => setEffectiveDate(e.target.value)}
                    />
                  </Field>
                </div>
                <Field label="Короткий опис">
                  <input
                    required
                    className={inputClass}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                  />
                </Field>
                <Field label="Текст документа (підтримуються автопідстановки реквізитів оператора з Налаштувань)">
                  <textarea
                    required
                    rows={14}
                    className={`${inputClass} h-auto py-3 font-sans leading-relaxed`}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                  />
                </Field>
                <div className="space-y-2">
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={isMandatory}
                      onChange={(e) => setIsMandatory(e.target.checked)}
                      className="size-4 accent-primary"
                    />
                    <span>Обов'язковий документ платформи</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={notifyUsersOnUpdate}
                      onChange={(e) => setNotifyUsersOnUpdate(e.target.checked)}
                      className="size-4 accent-primary"
                    />
                    <span>Надіслати сповіщення активним користувачам про оновлення цієї редакції</span>
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <p className="text-xs text-muted-foreground">
                    Останнє оновлення: {fmtDateTime(selected.updatedAt)} ({selected.updatedBy})
                  </p>
                  <Button type="submit">
                    <CheckCircle2 className="size-4" /> Зберегти нову редакцію
                  </Button>
                </div>
              </form>
            </Panel>
          )}
        </div>
      )}

      {tab === "history" && (
        <Panel title={`Історія опублікованих редакцій (${versions.length})`}>
          {versions.length === 0 ? (
            <Empty
              title="Історія редакцій порожня"
              text="Після збереження будь-якого документа в редакторі тут автоматично з'явиться незмінний знімок версії."
            />
          ) : (
            <div className="divide-y text-sm">
              {versions.map((v) => (
                <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="font-medium">
                      {v.title}{" "}
                      <span className="ml-1 rounded bg-secondary px-1.5 py-0.5 font-mono text-xs">
                        v{v.version}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Чинний з {v.effectiveDate} · Опублікував(ла): {v.publishedBy}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {fmtDateTime(v.publishedAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      {tab === "consents" && (
        <div className="space-y-5">
          <Panel
            title={`Прийняті «Умови співпраці власника з ROVVELA» (актуальна версія v${getCurrentHostAgreementVersion(app)})`}
          >
            {(() => {
              const currentHostVer = getCurrentHostAgreementVersion(app);
              const hostUsers = app.users.filter(
                (u) =>
                  u.role === "host" ||
                  Boolean(u.hostTermsVersion) ||
                  app.listings.some((l) => l.hostId === u.id || (u.uid && l.hostUid === u.uid)),
              );
              if (hostUsers.length === 0) {
                return (
                  <p className="text-sm text-muted-foreground">Власників поки не зареєстровано.</p>
                );
              }
              return (
                <div className="divide-y text-sm">
                  {hostUsers.map((h) => {
                    const isCurrent = h.hostTermsVersion === currentHostVer;
                    return (
                      <div
                        key={h.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <div>
                          <p className="font-medium">
                            {h.name}{" "}
                            <span className="text-xs font-normal text-muted-foreground">
                              ({h.email})
                            </span>
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {h.hostTermsVersion
                              ? `Прийнято версію v${h.hostTermsVersion}${h.hostTermsAcceptedAt ? ` · ${fmtDateTime(h.hostTermsAcceptedAt)}` : ""}`
                              : "Угоду співпраці власника ще не прийнято"}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            isCurrent
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                          }`}
                        >
                          {isCurrent
                            ? `Актуальна (v${currentHostVer})`
                            : h.hostTermsVersion
                              ? "Потребує повторного прийняття"
                              : "Не прийнято"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </Panel>

          <Panel title={`Журнал згод користувачів (${consents.length})`}>
            {consents.length === 0 ? (
              <Empty
                title="Записів згод ще немає"
                text="Згоди фіксуються автоматично під час реєстрації, прийняття угоди власника та зміни маркетингових налаштувань."
              />
            ) : (
              <div className="divide-y text-sm">
                {consents.map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <p className="font-medium">
                        {c.userName || c.userEmail || c.userId}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          ({c.userEmail || c.userId})
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {c.documentTitle} · v{c.documentVersion} ·{" "}
                        {CONSENT_TYPE_LABELS[c.consentType]} ·{" "}
                        <span className={c.accepted ? "text-emerald-600" : "text-muted-foreground"}>
                          {c.accepted ? "Прийнято" : "Відкликано / Ні"}
                        </span>
                      </p>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {fmtDateTime(c.acceptedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
