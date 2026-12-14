import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  GripVertical,
  ImagePlus,
  Loader2,
  Save,
  Star,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { type DragEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  deleteListingPhoto,
  PHOTO_ACCEPT_ATTR,
  PhotoUploadError,
  probeSupabaseStorageStatus,
  uploadListingPhoto,
  type SupabaseStorageStatus,
  type UploadStage,
} from "@/lib/storage";
import { cn } from "@/lib/utils";
import {
  AMENITY_LABELS,
  CATEGORIES,
  CATEGORY_MAP,
  CANCELLATION,
  DIRECT_PAYMENT_METHODS,
  DIRECT_PAYMENT_METHOD_LABELS,
} from "../shared/catalog";
import { money } from "../shared/format";
import { galleryFor } from "../shared/photos";
import { validateForm } from "../shared/rules";
import {
  acceptHostLegalAgreement,
  clearDraft,
  currentUser,
  emptyForm,
  getCurrentHostAgreementVersion,
  getState,
  hasAcceptedCurrentHostAgreement,
  saveDraft,
  submitDraft,
  useApp,
} from "../shared/store";
import type { CategoryId, Currency, DirectPaymentMethod, ListingForm } from "../shared/types";
import {
  formatSettlementSubtitle,
  settlementShortType,
  type GeoSettlement,
} from "../shared/ukraine-geo";
import { CategoryIcon } from "../shared/ui/category-icon";
import { DateGrid } from "../shared/ui/date-grid";
import { Field, inputClass, PageHeader, Panel, Stepper } from "../shared/ui/primitives";
import { SettlementPicker } from "../shared/ui/settlement-picker";
import { LocationMap } from "../travel/maps";

const STEPS = [
  "Тип об'єкта",
  "Основна інформація",
  "Розташування",
  "Фотографії",
  "Зручності",
  "Ціна та умови",
  "Календар",
  "Перевірка й публікація",
];

interface UploadQueueItem {
  id: string;
  name: string;
  stage: UploadStage;
  percent: number;
  label: string;
  error?: string;
}

export function ListingWizard() {
  const app = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState<ListingForm>(() => app.draft?.form ?? emptyForm());
  const [step, setStep] = useState(app.draft?.step ?? 1);
  const [agreed, setAgreed] = useState(app.draft?.agreed ?? false);
  const [listingId, setListingId] = useState(app.draft?.listingId ?? "");
  const [showErrors, setShowErrors] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [dragPhotoIndex, setDragPhotoIndex] = useState<number | null>(null);
  const [dragOverPhotoIndex, setDragOverPhotoIndex] = useState<number | null>(null);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [storageStatus, setStorageStatus] = useState<SupabaseStorageStatus | null>(null);
  const [selectedSettlement, setSelectedSettlement] = useState<GeoSettlement | null>(null);
  const initialized = useRef(false);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      if (app.draft) {
        setForm(app.draft.form);
        setStep(app.draft.step);
        setAgreed(app.draft.agreed);
        setListingId(app.draft.listingId ?? "");
      }
    }
  }, [app.draft]);

  // Probe Supabase Storage status honestly when opening Step 4 (Photos)
  useEffect(() => {
    if (step !== 4) return;
    let cancelled = false;
    void probeSupabaseStorageStatus().then((status) => {
      if (!cancelled) setStorageStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, [step]);

  // Every change is saved as a draft. Reading browser state happens only after hydration in the shell.
  useEffect(() => {
    saveDraft({ listingId, form, step, agreed, savedAt: "" });
  }, [form, step, agreed, listingId]);

  const patch = (p: Partial<ListingForm>) => setForm((f) => ({ ...f, ...p }));
  const def = form.category ? CATEGORY_MAP[form.category] : null;
  const issues = validateForm(form, app.settings);
  const currentIssues = issues.filter((i) => i.step === step);

  const next = () => {
    if (currentIssues.length) {
      setShowErrors(true);
      toast.error("Заповніть обов'язкові поля цього кроку");
      return;
    }
    setShowErrors(false);
    setStep((s) => Math.min(8, s + 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const choose = (category: CategoryId) => {
    const d = CATEGORY_MAP[category];
    patch({
      category,
      amenities: form.amenities.filter((a) => d.amenities.includes(a)),
      features: [],
      bedrooms: d.fields.includes("bedrooms") ? Math.max(1, form.bedrooms) : 0,
      beds: d.fields.includes("beds") ? Math.max(1, form.beds) : 0,
      bathrooms: d.fields.includes("bathrooms") ? Math.max(1, form.bathrooms) : 0,
    });
  };

  const upload = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const remaining = app.settings.maxPhotos - form.photos.length;
    if (remaining <= 0) {
      toast.error(`Досягнуто ліміт: максимум ${app.settings.maxPhotos} фото`);
      return;
    }

    const selectedFiles = Array.from(files).slice(0, remaining);
    if (files.length > remaining) {
      toast.warning(`Можна додати ще лише ${remaining} фото (максимум ${app.settings.maxPhotos})`);
    }

    const initialQueue: UploadQueueItem[] = selectedFiles.map((f, idx) => ({
      id: `${Date.now()}-${idx}-${f.name}`,
      name: f.name,
      stage: "validating",
      percent: 5,
      label: "Підготовка файлу…",
    }));
    setUploadQueue(initialQueue);
    setUploading(true);

    const addedUrls: string[] = [];
    let heicCount = 0;
    let storageNotActivatedError: string | null = null;
    let otherErrorsCount = 0;

    try {
      for (let i = 0; i < selectedFiles.length; i += 1) {
        const file = selectedFiles[i]!;
        const qId = initialQueue[i]!.id;
        try {
          const uploaded = await uploadListingPhoto(file, (evt) => {
            setUploadQueue((prev) =>
              prev.map((item) =>
                item.id === qId
                  ? { ...item, stage: evt.stage, percent: evt.percent, label: evt.label }
                  : item,
              ),
            );
          });
          addedUrls.push(uploaded.url);
          if (uploaded.convertedFromHeic) heicCount += 1;
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Помилка завантаження файлу";
          setUploadQueue((prev) =>
            prev.map((item) =>
              item.id === qId
                ? { ...item, stage: "error", percent: 0, label: "Не завантажено", error: msg }
                : item,
            ),
          );
          if (err instanceof PhotoUploadError && err.code === "storage_not_activated") {
            storageNotActivatedError = msg;
            setStorageStatus((prev) => ({
              available: false,
              bucket: prev?.bucket ?? "",
              reason: msg,
            }));
          } else {
            otherErrorsCount += 1;
          }
        }
      }

      if (addedUrls.length > 0) {
        setForm((f) => ({
          ...f,
          photos: [...f.photos, ...addedUrls].slice(0, app.settings.maxPhotos),
        }));
        toast.success(
          heicCount > 0
            ? `Завантажено ${addedUrls.length} фото у Supabase Storage (${heicCount} конвертовано з HEIC)`
            : `Завантажено ${addedUrls.length} фото у Supabase Storage`,
        );
      }

      if (storageNotActivatedError) {
        toast.error("Supabase Storage не налаштовано", {
          description: storageNotActivatedError,
        });
      } else if (otherErrorsCount > 0 && addedUrls.length === 0) {
        toast.error("Не вдалося завантажити фото — перевірте деталі під формою завантаження");
      }
    } finally {
      setUploading(false);
      if (galleryInputRef.current) galleryInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  const handleDropZoneDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (uploading) return;
    if (e.dataTransfer?.files?.length) {
      void upload(e.dataTransfer.files);
    }
  };

  const move = (i: number, d: number) => {
    const photos = [...form.photos];
    const a = photos[i];
    const b = photos[i + d];
    if (!a || !b) return;
    photos[i] = b;
    photos[i + d] = a;
    patch({ photos });
  };

  const reorderPhoto = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    const photos = [...form.photos];
    const [moved] = photos.splice(fromIndex, 1);
    if (!moved) return;
    photos.splice(toIndex, 0, moved);
    patch({ photos });
  };

  const toggle = (key: "amenities" | "features", v: string) =>
    patch({
      [key]: form[key].includes(v) ? form[key].filter((a) => a !== v) : [...form[key], v],
    });

  const me = currentUser(app);
  const activeHostVersion = getCurrentHostAgreementVersion(app);
  const hostAgreementAccepted = hasAcceptedCurrentHostAgreement(me, app.legalDocs);

  const togglePaymentMethod = (method: DirectPaymentMethod) => {
    const current = form.acceptedPaymentMethods?.length
      ? form.acceptedPaymentMethods
      : (["cash", "card_to_owner"] as DirectPaymentMethod[]);
    if (current.includes(method)) {
      if (current.length <= 1) {
        toast.info("Залиште щонайменше один спосіб оплати при заселенні");
        return;
      }
      patch({ acceptedPaymentMethods: current.filter((m) => m !== method) });
    } else {
      patch({ acceptedPaymentMethods: [...current, method] });
    }
  };

  const send = () => {
    if (issues.length || !agreed) {
      setShowErrors(true);
      toast.error(
        issues.length
          ? "Перевірте незаповнені поля"
          : `Погодьтеся з «Умовами співпраці власника з ROVVELA» (v${activeHostVersion}) та правилами платформи`,
      );
      return;
    }
    saveDraft({ listingId, form, step, agreed, savedAt: "" });
    let submittedId = "";
    try {
      if (!hostAgreementAccepted) {
        acceptHostLegalAgreement(activeHostVersion);
      }
      submittedId = submitDraft();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не вдалося опублікувати об’єкт");
      return;
    }
    const created = getState().listings.find((l) => l.id === submittedId);
    if (created?.status === "published") {
      toast.success(listingId ? "Зміни збережено та опубліковано!" : "Об'єкт опубліковано!", {
        description: "Він вже доступний мандрівникам у каталозі, пошуку та на карті.",
      });
    } else {
      toast.warning("Об'єкт направлено на перевірку безпеки", {
        description:
          created?.moderationNote ||
          "Адміністратор перегляне оголошення найближчим часом.",
      });
    }
    void navigate({ to: "/host/listings" });
  };

  return (
    <>
      <PageHeader
        title={listingId ? "Редагування об'єкта" : "Додати об'єкт"}
        description="Крок за кроком — до нового оголошення."
        actions={
          <>
            {(listingId || form.category || form.title) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  clearDraft();
                  setListingId("");
                  setForm(emptyForm());
                  setStep(1);
                  setAgreed(false);
                  setShowErrors(false);
                  setUploadQueue([]);
                  toast.success("Чернетку очищено");
                }}
              >
                Скинути
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => {
                saveDraft({ listingId, form, step, agreed, savedAt: "" });
                toast.success("Чернетку збережено — можна продовжити пізніше");
              }}
            >
              <Save />
              Зберегти чернетку
            </Button>
          </>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[13rem_minmax(0,1fr)]">
        <aside className="no-scrollbar flex gap-2 overflow-x-auto xl:block xl:space-y-1">
          {STEPS.map((title, i) => (
            <Button
              key={title}
              variant="ghost"
              className={cn(
                "h-auto shrink-0 justify-start gap-2 rounded-lg p-2.5 text-left xl:w-full",
                step === i + 1 && "bg-primary/10 text-primary",
              )}
              onClick={() => {
                setStep(i + 1);
                setShowErrors(false);
              }}
            >
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full border text-xs",
                  step === i + 1
                    ? "border-primary bg-primary text-primary-foreground"
                    : i + 1 < step
                      ? "border-success/30 bg-success/10 text-success"
                      : "border-border text-muted-foreground",
                )}
              >
                {i + 1 < step ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className="max-w-32 whitespace-normal text-xs">{title}</span>
            </Button>
          ))}
        </aside>
        <div className="min-w-0">
          <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-border">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${(step / 8) * 100}%` }}
            />
          </div>
          <Panel
            title={
              <span>
                Крок {step} з 8 · {STEPS[step - 1]}
              </span>
            }
            action={
              app.draft?.savedAt ? (
                <span className="hidden text-[10px] text-muted-foreground sm:inline">
                  Автозбережено {app.draft.savedAt.slice(11, 16)}
                </span>
              ) : null
            }
          >
            {step === 1 && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {CATEGORIES.map((c) => (
                  <Button
                    key={c.id}
                    variant="outline"
                    className={cn(
                      "h-auto items-start justify-start gap-3 whitespace-normal p-4 text-left",
                      form.category === c.id && "border-primary bg-primary/5 ring-1 ring-primary",
                    )}
                    onClick={() => choose(c.id)}
                  >
                    <CategoryIcon id={c.id} className="mt-0.5 size-5 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{c.label}</span>
                      <span className="mt-1 block text-xs font-normal text-muted-foreground">
                        {c.hint}
                      </span>
                    </span>
                  </Button>
                ))}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <Field label="Назва об'єкта *" hint="5–80 символів">
                  <input
                    maxLength={80}
                    value={form.title}
                    onChange={(e) => patch({ title: e.target.value })}
                    className={inputClass}
                    placeholder="Наприклад, котедж над полониною"
                  />
                </Field>
                <Field
                  label="Опис *"
                  hint={`${form.description.length} символів · мінімум ${app.settings.minDescription}`}
                >
                  <textarea
                    rows={5}
                    value={form.description}
                    onChange={(e) => patch({ description: e.target.value })}
                    className={`${inputClass} h-auto py-3`}
                    placeholder="Розкажіть про житло, територію та що робить це місце особливим"
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Stepper
                    label="Максимум гостей"
                    value={form.guests}
                    min={1}
                    max={40}
                    onChange={(guests) => patch({ guests })}
                  />
                  {def?.fields.includes("sleeps") && (
                    <Stepper
                      label={def.sleepsLabel}
                      value={form.sleeps}
                      min={1}
                      max={100}
                      onChange={(sleeps) => patch({ sleeps })}
                    />
                  )}
                  {def?.fields.includes("bedrooms") && (
                    <Stepper
                      label="Спальні"
                      value={form.bedrooms}
                      min={1}
                      onChange={(bedrooms) => patch({ bedrooms })}
                    />
                  )}
                  {def?.fields.includes("beds") && (
                    <Stepper
                      label="Ліжка"
                      value={form.beds}
                      min={1}
                      onChange={(beds) => patch({ beds })}
                    />
                  )}
                  {def?.fields.includes("bathrooms") && (
                    <Stepper
                      label="Санвузли"
                      value={form.bathrooms}
                      min={0}
                      onChange={(bathrooms) => patch({ bathrooms })}
                    />
                  )}
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium">Особливості об'єкта</p>
                  <div className="flex flex-wrap gap-2">
                    {def?.features.map((f) => (
                      <Button
                        key={f}
                        variant={form.features.includes(f) ? "default" : "outline"}
                        size="sm"
                        onClick={() => toggle("features", f)}
                      >
                        {f}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Країна">
                    <select
                      value={form.country}
                      onChange={(e) => patch({ country: e.target.value })}
                      className={inputClass}
                    >
                      <option>Україна</option>
                    </select>
                  </Field>
                  <Field label="Область *">
                    <select
                      value={form.region}
                      onChange={(e) => {
                        setSelectedSettlement(null);
                        patch({ region: e.target.value, city: "" });
                      }}
                      className={inputClass}
                    >
                      <option value="">Оберіть область</option>
                      {app.regions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label="Населений пункт *"
                    hint={
                      selectedSettlement
                        ? `${settlementShortType(selectedSettlement.type)} ${selectedSettlement.name} · ${formatSettlementSubtitle(selectedSettlement)}`
                        : "Повний довідник України: міста, селища, села та курорти"
                    }
                  >
                    <SettlementPicker
                      value={form.city}
                      regionId={form.region}
                      onChangeText={(city) => {
                        setSelectedSettlement(null);
                        patch({ city });
                      }}
                      onSelect={(s) => {
                        setSelectedSettlement(s);
                        patch({ region: s.regionId, city: s.name, lat: s.lat, lng: s.lng });
                      }}
                    />
                  </Field>
                  <Field label="Адреса *">
                    <input
                      value={form.address}
                      onChange={(e) => patch({ address: e.target.value })}
                      className={inputClass}
                      placeholder="Вулиця, будинок"
                    />
                  </Field>
                </div>
                <p className="text-xs text-muted-foreground">
                  Натисніть на карту або перетягніть золотистий маркер, щоб уточнити розташування.
                </p>
                <div className="relative z-0 h-80 overflow-hidden rounded-lg border">
                  <LocationMap
                    lat={form.lat}
                    lng={form.lng}
                    zoom={13}
                    onChange={(lat, lng) =>
                      patch({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) })
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Широта">
                    <input
                      type="number"
                      step="0.000001"
                      value={form.lat || ""}
                      onChange={(e) => patch({ lat: Number(e.target.value) })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Довгота">
                    <input
                      type="number"
                      step="0.000001"
                      value={form.lng || ""}
                      onChange={(e) => patch({ lng: Number(e.target.value) })}
                      className={inputClass}
                    />
                  </Field>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                {storageStatus && !storageStatus.available && (
                  <div
                    role="status"
                    data-testid="storage-activation-notice"
                    className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3.5 text-sm"
                  >
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                    <div className="space-y-1">
                      <p className="font-semibold text-foreground">
                        Supabase Storage ще не підключено
                      </p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {storageStatus.reason ||
                          "Хмарне сховище фотографій ще не налаштовано для цього середовища. Ви можете перевірити формат/розмір фото, проте реальне збереження власних фото у хмару запрацює після підключення Supabase та створення бакета listing-photos."}
                      </p>
                    </div>
                  </div>
                )}

                <div
                  data-testid="photo-dropzone"
                  onDragEnter={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setIsDragOver(false);
                  }}
                  onDrop={handleDropZoneDrop}
                  className={cn(
                    "rounded-xl border-2 border-dashed p-6 text-center transition-colors",
                    isDragOver
                      ? "border-primary bg-primary/10"
                      : "border-border bg-muted/40 hover:border-primary/40",
                  )}
                >
                  <Upload className="mx-auto mb-2.5 size-7 text-primary" />
                  <p className="text-sm font-semibold">
                    Перетягніть фото сюди або оберіть із пристрою
                  </p>
                  <p className="mx-auto mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">
                    Мінімум {app.settings.minPhotos}, максимум {app.settings.maxPhotos} фото.
                    Підтримуються <strong>JPEG/JPG, PNG, WebP та HEIC/HEIF (iPhone)</strong> до 10
                    МБ. Автоматична конвертація HEIC → JPEG, перевірка формату та оптимізація
                    розміру.
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <label
                      className={cn(
                        "inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-95",
                        uploading && "pointer-events-none opacity-60",
                      )}
                    >
                      <ImagePlus className="size-4" />
                      {uploading ? "Обробка й завантаження…" : "Обрати фото з галереї"}
                      <input
                        ref={galleryInputRef}
                        type="file"
                        accept={PHOTO_ACCEPT_ATTR}
                        multiple
                        className="sr-only"
                        disabled={uploading}
                        onChange={(e) => void upload(e.target.files)}
                      />
                    </label>

                    <label
                      className={cn(
                        "inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-accent",
                        uploading && "pointer-events-none opacity-60",
                      )}
                    >
                      <Camera className="size-4" />
                      Зробити фото з камери
                      <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="sr-only"
                        disabled={uploading}
                        onChange={(e) => void upload(e.target.files)}
                      />
                    </label>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (form.category) {
                          patch({
                            photos: galleryFor(form.category, 0).slice(0, app.settings.maxPhotos),
                          });
                        }
                      }}
                      disabled={!form.category}
                    >
                      Приклади фото
                    </Button>
                  </div>
                </div>

                {uploadQueue.length > 0 && (
                  <div className="space-y-2 rounded-lg border bg-card p-3.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Статус завантаження ({uploadQueue.length})
                      </p>
                      {!uploading && (
                        <button
                          type="button"
                          onClick={() => setUploadQueue([])}
                          className="text-xs text-muted-foreground hover:text-foreground"
                        >
                          Очистити
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {uploadQueue.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-md border bg-background/60 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-1.5 font-medium">
                              {item.stage === "done" ? (
                                <CheckCircle2 className="size-3.5 shrink-0 text-success" />
                              ) : item.stage === "error" ? (
                                <XCircle className="size-3.5 shrink-0 text-destructive" />
                              ) : (
                                <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />
                              )}
                              <span className="truncate">{item.name}</span>
                            </span>
                            <span className="tabular shrink-0 text-muted-foreground">
                              {item.stage === "error" ? "Помилка" : `${item.percent}%`}
                            </span>
                          </div>
                          {item.stage !== "error" && (
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-border">
                              <div
                                className={cn(
                                  "h-full transition-all duration-200",
                                  item.stage === "done" ? "bg-success" : "bg-primary",
                                )}
                                style={{ width: `${item.percent}%` }}
                              />
                            </div>
                          )}
                          <p
                            className={cn(
                              "mt-1",
                              item.stage === "error"
                                ? "text-destructive"
                                : "text-muted-foreground",
                            )}
                          >
                            {item.error || item.label}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    Перше фото — головна обкладинка. Перетягуйте картки мишею або використовуйте
                    стрілки, щоб змінити порядок.
                  </span>
                  <span className="tabular font-medium text-foreground">
                    {form.photos.length} / {app.settings.maxPhotos} фото
                  </span>
                </div>

                {form.photos.length > 0 && (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {form.photos.map((p, i) => (
                      <div
                        key={`${p.slice(-25)}-${i}`}
                        draggable
                        onDragStart={() => setDragPhotoIndex(i)}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragPhotoIndex !== null && dragPhotoIndex !== i) {
                            setDragOverPhotoIndex(i);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverPhotoIndex === i) setDragOverPhotoIndex(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragPhotoIndex !== null && dragPhotoIndex !== i) {
                            reorderPhoto(dragPhotoIndex, i);
                          }
                          setDragPhotoIndex(null);
                          setDragOverPhotoIndex(null);
                        }}
                        onDragEnd={() => {
                          setDragPhotoIndex(null);
                          setDragOverPhotoIndex(null);
                        }}
                        className={cn(
                          "group overflow-hidden rounded-lg border bg-card transition-all",
                          dragPhotoIndex === i && "opacity-50",
                          dragOverPhotoIndex === i && "border-primary ring-2 ring-primary/30",
                        )}
                      >
                        <div className="relative aspect-[4/3] cursor-grab active:cursor-grabbing">
                          <img
                            src={p}
                            alt={`Фото ${i + 1}`}
                            className="size-full object-cover"
                            draggable={false}
                          />
                          <span className="absolute right-2 top-2 grid size-7 place-items-center rounded-md bg-ink/70 text-ink-foreground backdrop-blur-sm">
                            <GripVertical className="size-3.5" />
                          </span>
                          {i === 0 && (
                            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-[10px] font-semibold text-primary-foreground">
                              <Star className="size-3 fill-current" />
                              Головне
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 p-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Фото ${i + 1} ліворуч`}
                            disabled={i === 0}
                            onClick={() => move(i, -1)}
                          >
                            <ArrowLeft />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Фото ${i + 1} праворуч`}
                            disabled={i === form.photos.length - 1}
                            onClick={() => move(i, 1)}
                          >
                            <ArrowRight />
                          </Button>
                          {i > 0 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                patch({ photos: [p, ...form.photos.filter((_, j) => j !== i)] })
                              }
                            >
                              Головне
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="ml-auto text-muted-foreground hover:text-destructive"
                            aria-label={`Видалити фото ${i + 1}`}
                            onClick={() => {
                              void deleteListingPhoto(p);
                              patch({ photos: form.photos.filter((_, j) => j !== i) });
                            }}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {step === 5 && (
              <div>
                <p className="mb-4 text-sm text-muted-foreground">
                  Позначте зручності, доступні гостям. Список адаптовано до типу «{def?.label}».
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {def?.amenities.map((a) => (
                    <label
                      key={a}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm",
                        form.amenities.includes(a) && "border-primary/40 bg-primary/5",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={form.amenities.includes(a)}
                        onChange={() => toggle("amenities", a)}
                        className="size-4 accent-primary"
                      />
                      {AMENITY_LABELS[a]}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {step === 6 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={`Ціна ${def?.unit ?? "за ніч"} *`}>
                  <input
                    type="number"
                    min={1}
                    value={form.price || ""}
                    onChange={(e) => patch({ price: Number(e.target.value) })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Валюта">
                  <select
                    value={form.currency}
                    onChange={(e) => patch({ currency: e.target.value as Currency })}
                    className={inputClass}
                  >
                    <option value="UAH">UAH · Гривня</option>
                    <option value="EUR">EUR · Євро</option>
                    <option value="USD">USD · Долар США</option>
                  </select>
                </Field>
                <Stepper
                  label="Гостей включено в ціну"
                  min={1}
                  max={form.guests}
                  value={form.includedGuests}
                  onChange={(includedGuests) => patch({ includedGuests })}
                />
                <Field label="Доплата за додаткового гостя">
                  <input
                    type="number"
                    min={0}
                    value={form.extraGuestFee}
                    onChange={(e) => patch({ extraGuestFee: Number(e.target.value) })}
                    className={inputClass}
                  />
                </Field>
                <Stepper
                  label="Мінімум ночей"
                  min={1}
                  max={30}
                  value={form.minNights}
                  onChange={(minNights) => patch({ minNights })}
                />
                <Field label="Застава (0 — без застави)">
                  <input
                    type="number"
                    min={0}
                    value={form.deposit}
                    onChange={(e) => patch({ deposit: Number(e.target.value) })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Правила скасування">
                  <select
                    value={form.cancellation}
                    onChange={(e) =>
                      patch({ cancellation: e.target.value as ListingForm["cancellation"] })
                    }
                    className={inputClass}
                  >
                    {Object.entries(CANCELLATION).map(([key, c]) => (
                      <option key={key} value={key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {CANCELLATION[form.cancellation].text}
                  </p>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Заїзд після">
                    <input
                      type="time"
                      value={form.checkIn}
                      onChange={(e) => patch({ checkIn: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Виїзд до">
                    <input
                      type="time"
                      value={form.checkOut}
                      onChange={(e) => patch({ checkOut: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <div className="space-y-2 rounded-lg border bg-secondary/30 p-3.5 sm:col-span-2">
                  <p className="text-sm font-medium">
                    Способи оплати проживання безпосередньо власнику при заселенні *
                  </p>
                  <p className="text-xs text-muted-foreground">
                    На ROVVELA гості розраховуються безпосередньо з власником. Оберіть способи, які
                    ви приймаєте:
                  </p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {DIRECT_PAYMENT_METHODS.map((m) => {
                      const active = (
                        form.acceptedPaymentMethods ?? ["cash", "card_to_owner"]
                      ).includes(m.id);
                      return (
                        <label
                          key={m.id}
                          className={cn(
                            "flex cursor-pointer items-center gap-2 rounded-lg border bg-card p-2.5 text-xs",
                            active && "border-primary/50 bg-primary/5",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => togglePaymentMethod(m.id)}
                            className="size-4 accent-primary"
                          />
                          <span>{DIRECT_PAYMENT_METHOD_LABELS[m.id] ?? m.label}</span>
                        </label>
                      );
                    })}
                  </div>
                  <Field label="Інструкції щодо оплати при заселенні (необов'язково)">
                    <input
                      value={form.paymentInstructions ?? ""}
                      onChange={(e) => patch({ paymentInstructions: e.target.value })}
                      placeholder="Наприклад: оплата готівкою або на картку при передачі ключів"
                      className={inputClass}
                    />
                  </Field>
                </div>
              </div>
            )}

            {step === 7 && (
              <div className="grid gap-5 lg:grid-cols-2">
                <div>
                  <p className="mb-3 text-sm text-muted-foreground">
                    Усі дати відкриті. Натисніть на день, щоб закрити його.
                  </p>
                  <DateGrid
                    blocked={form.blockedDates}
                    onToggle={(d) =>
                      patch({
                        blockedDates: form.blockedDates.includes(d)
                          ? form.blockedDates.filter((x) => x !== d)
                          : [...form.blockedDates, d],
                      })
                    }
                  />
                </div>
                <div>
                  <Stepper
                    label="Мінімум ночей"
                    min={1}
                    value={form.minNights}
                    onChange={(minNights) => patch({ minNights })}
                  />
                  <h3 className="mb-3 mt-5 text-sm font-semibold">Сезонні ціни</h3>
                  {form.seasonal.map((s, i) => (
                    <div key={s.id} className="mb-3 rounded-lg border p-3">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          aria-label="Сезон від"
                          className={inputClass}
                          value={s.from}
                          onChange={(e) =>
                            patch({
                              seasonal: form.seasonal.map((x, j) =>
                                j === i ? { ...x, from: e.target.value } : x,
                              ),
                            })
                          }
                        />
                        <input
                          type="date"
                          aria-label="Сезон до"
                          className={inputClass}
                          value={s.to}
                          onChange={(e) =>
                            patch({
                              seasonal: form.seasonal.map((x, j) =>
                                j === i ? { ...x, to: e.target.value } : x,
                              ),
                            })
                          }
                        />
                      </div>
                      <div className="mt-2 flex gap-2">
                        <input
                          type="number"
                          aria-label="Ціна сезону"
                          className={inputClass}
                          value={s.price}
                          onChange={(e) =>
                            patch({
                              seasonal: form.seasonal.map((x, j) =>
                                j === i ? { ...x, price: Number(e.target.value) } : x,
                              ),
                            })
                          }
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Видалити сезон"
                          onClick={() =>
                            patch({ seasonal: form.seasonal.filter((_, j) => j !== i) })
                          }
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  ))}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      patch({
                        seasonal: [
                          ...form.seasonal,
                          {
                            id: `s-${Date.now()}`,
                            from: "2026-12-28",
                            to: "2027-01-08",
                            price: form.price,
                          },
                        ],
                      })
                    }
                  >
                    Додати сезон
                  </Button>
                </div>
              </div>
            )}

            {step === 8 && (
              <div className="space-y-5">
                <div className="grid overflow-hidden rounded-lg border sm:grid-cols-[12rem_minmax(0,1fr)]">
                  <img
                    src={form.photos[0]}
                    alt="Попередній перегляд"
                    className="aspect-[4/3] h-full w-full object-cover"
                  />
                  <div className="p-4">
                    <p className="text-xs text-muted-foreground">
                      {def?.label} · {form.city}
                    </p>
                    <h2 className="mt-1 text-xl font-semibold">{form.title || "Без назви"}</h2>
                    <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">
                      {form.description}
                    </p>
                    <p className="mt-3 font-semibold">
                      {money(form.price, form.currency)} {def?.unit}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      до {form.guests} гостей · {form.photos.length} фото · {form.amenities.length}{" "}
                      зручностей
                    </p>
                  </div>
                </div>
                {issues.length ? (
                  <div className="rounded-lg border border-warning/40 bg-warning/10 p-4">
                    <p className="mb-2 text-sm font-semibold">Ще потрібно заповнити:</p>
                    {issues.map((i, k) => (
                      <Button
                        key={k}
                        variant="link"
                        className="block h-auto whitespace-normal p-0 py-1 text-left text-sm"
                        onClick={() => {
                          setStep(i.step);
                          setShowErrors(true);
                        }}
                      >
                        Крок {i.step}: {i.text} →
                      </Button>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-lg bg-success/10 p-3 text-sm text-success">
                    <CheckCircle2 className="size-4" />
                    Усі обов'язкові поля заповнено
                  </div>
                )}
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-0.5 size-4 accent-primary"
                  />
                  <span>
                    Підтверджую достовірність даних і приймаю{" "}
                    <Link
                      to="/legal/$slug"
                      params={{ slug: "host-terms" }}
                      className="font-medium underline"
                    >
                      Умови співпраці власника з ROVVELA (v{activeHostVersion})
                    </Link>{" "}
                    та{" "}
                    <Link
                      to="/legal/$slug"
                      params={{ slug: "platform-rules" }}
                      className="underline"
                    >
                      Правила платформи ROVVELA
                    </Link>
                    , включно з розрахунками напряму з гостями, сплатою комісії ROVVELA за фактично
                    завершені проживання та підтвердженням факту проживання.
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {hostAgreementAccepted
                        ? `Чинна версія угоди (v${activeHostVersion}) вже зафіксована у вашому профілі.`
                        : `Електронне прийняття фіксується в обліковому записі з версією документа та часом прийняття (не є КЕП).`}
                    </span>
                  </span>
                </label>
                <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
                  Після натискання «Опублікувати» система автоматично перевірить повноту даних і
                  безпеку. Коректні оголошення публікуються одразу та з&apos;являються у каталозі,
                  пошуку й на карті. Якщо виявлено підозрілі дані, оголошення буде направлено на
                  додаткову перевірку адміністратором.
                </p>
              </div>
            )}

            {showErrors && currentIssues.length > 0 && (
              <ul
                role="alert"
                className="mt-4 space-y-1 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"
              >
                {currentIssues.map((i, k) => (
                  <li key={k}>• {i.text}</li>
                ))}
              </ul>
            )}
          </Panel>
          <div className="mt-4 flex items-center justify-between gap-2">
            <Button
              variant="outline"
              disabled={step === 1}
              onClick={() => {
                setStep((s) => s - 1);
                setShowErrors(false);
              }}
            >
              <ArrowLeft />
              Назад
            </Button>
            {step < 8 ? (
              <Button onClick={next}>
                Далі
                <ArrowRight />
              </Button>
            ) : (
              <Button onClick={send}>
                {listingId ? "Зберегти та опублікувати" : "Опублікувати"}
                <Check />
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
