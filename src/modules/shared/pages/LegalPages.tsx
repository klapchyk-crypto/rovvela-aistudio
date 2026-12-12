import { Link, useParams } from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft, CheckCircle2, FileText, Scale, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TravelShell } from "@/modules/travel/TravelShell";
import { fmtDateTime } from "../format";
import { getLegalDocList, LEGAL_REVIEW_DISCLAIMER } from "../legal-defaults";
import { updateLegalDocument, useApp } from "../store";
import type { LegalDocSlug, LegalDocument } from "../types";
import { Field, inputClass, PageHeader, Panel } from "../ui/primitives";

const CATEGORY_TITLES: Record<LegalDocument["category"], string> = {
  general: "Загальні умови платформи",
  privacy: "Конфіденційність, персональні дані та GDPR",
  bookings: "Бронювання, скасування та повернення",
  finance: "Комісія та вирішення спорів",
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
          description="Повний пакет правил і політик платформи для України з урахуванням стандартів ЄС (GDPR)."
        />

        <div className="rounded-xl border border-amber-300/70 bg-amber-50/90 dark:bg-amber-950/30 p-4 text-sm text-amber-950 dark:text-amber-100 flex items-start gap-3">
          <AlertTriangle className="size-5 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <p className="font-semibold">Статус документів: Базові шаблони (потребують перевірки юристом)</p>
            <p className="mt-1 text-xs leading-relaxed">{LEGAL_REVIEW_DISCLAIMER}</p>
          </div>
        </div>

        <div className="space-y-6">
          {categories.map((cat) => {
            const items = docs.filter((d) => d.category === cat);
            return (
              <section key={cat} className="space-y-3">
                <h2 className="text-base font-semibold flex items-center gap-2">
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
                        <h3 className="font-medium group-hover:text-primary flex items-center gap-2">
                          <FileText className="size-4 shrink-0 text-muted-foreground" />
                          {docItem.title}
                        </h3>
                        <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-mono">
                          v{docItem.version}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                        {docItem.summary}
                      </p>
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        Оновлено: {fmtDateTime(docItem.updatedAt)}
                      </p>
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

  return (
    <TravelShell wide>
      <div className="space-y-5">
        <Link
          to="/legal"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Усі юридичні документи ({docs.length})
        </Link>

        <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <aside className="space-y-1">
            <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Документи платформи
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
            <Card className="p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                <div>
                  <h1 className="text-2xl font-semibold">{current.title}</h1>
                  <p className="mt-1 text-sm text-muted-foreground">{current.summary}</p>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <p className="font-mono font-medium text-foreground">Версія {current.version}</p>
                  <p className="mt-0.5">Оновлено: {fmtDateTime(current.updatedAt)}</p>
                </div>
              </div>

              {current.requiresLawyerReview ? (
                <div className="rounded-lg border border-amber-300/70 bg-amber-50/90 dark:bg-amber-950/30 p-3.5 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2.5">
                  <AlertTriangle className="size-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>{LEGAL_REVIEW_DISCLAIMER}</span>
                </div>
              ) : (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                  <ShieldCheck className="size-4 shrink-0" />
                  <span>Документ затверджено адміністрацією ({current.updatedBy}).</span>
                </div>
              )}

              <div className="whitespace-pre-line text-sm leading-7 text-foreground/90">
                {current.content}
              </div>
            </Card>
          )}
        </div>
      </div>
    </TravelShell>
  );
}

export function ControlLegalPage() {
  const app = useApp();
  const docs = getLegalDocList(app.legalDocs);
  const [selectedSlug, setSelectedSlug] = useState<LegalDocSlug>(docs[0]?.slug ?? "terms");
  const selected = docs.find((d) => d.slug === selectedSlug) ?? docs[0];

  const [title, setTitle] = useState(selected?.title ?? "");
  const [summary, setSummary] = useState(selected?.summary ?? "");
  const [version, setVersion] = useState(selected?.version ?? "1.0-draft");
  const [requiresLawyerReview, setRequiresLawyerReview] = useState(
    selected?.requiresLawyerReview ?? true,
  );
  const [content, setContent] = useState(selected?.content ?? "");

  useEffect(() => {
    if (!selected) return;
    setTitle(selected.title);
    setSummary(selected.summary);
    setVersion(selected.version);
    setRequiresLawyerReview(selected.requiresLawyerReview);
    setContent(selected.content);
  }, [selected?.slug, selected?.updatedAt]);

  return (
    <>
      <PageHeader
        title="Юридичні документи"
        description="Редагуйте 10 обов'язкових правил і політик ROVVELA. Зміни зберігаються у Supabase PostgreSQL та фіксуються в журналі дій."
        actions={
          <Button variant="outline" asChild>
            <Link to="/legal">Публічна сторінка</Link>
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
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
                    : "hover:bg-muted text-muted-foreground"
                }`}
              >
                <p className="truncate">{d.title}</p>
                <p className="mt-0.5 font-mono text-[10px] opacity-75">
                  v{d.version} · {d.requiresLawyerReview ? "Шаблон" : "Затверджено"}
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
                    requiresLawyerReview,
                    content,
                  });
                  toast.success(`Документ «${title}» (v${version}) збережено у Supabase`);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Не вдалося зберегти документ");
                }
              }}
            >
              <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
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
                    placeholder="1.1"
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
              <Field label="Текст документа">
                <textarea
                  required
                  rows={14}
                  className={`${inputClass} h-auto py-3 font-sans leading-relaxed`}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                />
              </Field>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={requiresLawyerReview}
                  onChange={(e) => setRequiresLawyerReview(e.target.checked)}
                  className="size-4 accent-primary"
                />
                <span>Показувати попередження «Потребує фінальної перевірки юристом»</span>
              </label>
              <div className="flex items-center justify-between gap-2 pt-2">
                <p className="text-xs text-muted-foreground">
                  Останнє оновлення: {fmtDateTime(selected.updatedAt)} ({selected.updatedBy})
                </p>
                <Button type="submit">
                  <CheckCircle2 className="size-4" /> Зберегти документ
                </Button>
              </div>
            </form>
          </Panel>
        )}
      </div>
    </>
  );
}
