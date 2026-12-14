import {
  classifySupabaseError,
  getAccessToken,
  getCurrentAuthUser,
  getSupabaseBrowserClient,
  getSupabaseUrl,
  isSupabaseConfigured,
  recordSupabaseDiagnosticError,
} from "./supabase";

export const SUPABASE_BUCKETS = {
  listingPhotos: "listing-photos",
  userAvatars: "user-avatars",
  documents: "documents",
  supportAttachments: "support-attachments",
} as const;

export type SupabaseBucketName = (typeof SUPABASE_BUCKETS)[keyof typeof SUPABASE_BUCKETS];

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB per photo
export const MAX_PHOTO_BYTES = MAX_UPLOAD_BYTES;

export const ALLOWED_UPLOAD_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
] as const;

export const PHOTO_ACCEPT_ATTR =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif";

const MAX_IMAGE_EDGE = 1920;
const JPEG_QUALITY = 0.86;
const UPLOAD_TIMEOUT_MS = 28_000;

export type UploadStage =
  | "validating"
  | "converting_heic"
  | "optimizing"
  | "uploading"
  | "done"
  | "error";

export interface UploadProgressEvent {
  stage: UploadStage;
  percent: number; // 0..100
  label: string;
  progress: number; // alias of percent
  message: string; // alias of label
}

export interface UploadedPhotoResult {
  url: string;
  bucket: SupabaseBucketName;
  storagePath: string;
  mimeType: string;
  size: number;
  width: number;
  height: number;
  convertedFromHeic: boolean;
}

export type SupabaseStorageProbeState = "ready" | "not_configured" | "unauthenticated" | "error";

export interface SupabaseStorageStatus {
  available: boolean;
  state?: SupabaseStorageProbeState;
  bucket: string;
  checkedAt?: number;
  reason?: string;
}

export type PhotoUploadErrorCode =
  | "auth_required"
  | "unauthenticated"
  | "email_unverified"
  | "invalid_format"
  | "file_too_large"
  | "heic_conversion_failed"
  | "storage_not_activated"
  | "storage_not_configured"
  | "permission_denied"
  | "network_error"
  | "timeout"
  | "unknown";

export class PhotoUploadError extends Error {
  readonly code: PhotoUploadErrorCode;
  constructor(code: PhotoUploadErrorCode, message: string) {
    super(message);
    this.name = "PhotoUploadError";
    this.code = code;
  }
}

export function detectImageMagicMime(
  bytes: Uint8Array,
): "image/jpeg" | "image/png" | "image/webp" | "image/heic" | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(
      bytes[8] ?? 0,
      bytes[9] ?? 0,
      bytes[10] ?? 0,
      bytes[11] ?? 0,
    );
    if (["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(brand)) {
      return "image/heic";
    }
  }
  return null;
}

export const detectImageSignature = detectImageMagicMime;

export function isHeicFile(file: Pick<File, "name" | "type">, headerBytes?: Uint8Array): boolean {
  if (headerBytes && detectImageMagicMime(headerBytes) === "image/heic") {
    return true;
  }
  const mime = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  return (
    mime === "image/heic" ||
    mime === "image/heif" ||
    name.endsWith(".heic") ||
    name.endsWith(".heif")
  );
}

export function isSupportedImageFile(file: Pick<File, "name" | "type">): boolean {
  const mime = (file.type || "").toLowerCase();
  if (
    mime === "image/jpeg" ||
    mime === "image/jpg" ||
    mime === "image/png" ||
    mime === "image/webp" ||
    mime === "image/heic" ||
    mime === "image/heif"
  ) {
    return true;
  }
  const name = (file.name || "").toLowerCase();
  return /\.(jpe?g|png|webp|heic|heif)$/.test(name);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

/**
 * Extracts the Supabase Storage object path for the public `listing-photos` bucket.
 * Returns null for any non-Supabase URL, private bucket, or path traversal attempt.
 */
export function extractListingStoragePath(url: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const marker = `/storage/v1/object/public/${SUPABASE_BUCKETS.listingPhotos}/`;
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;
    const rawPath = decodeURIComponent(parsed.pathname.slice(idx + marker.length));
    if (!rawPath || rawPath.includes("..") || rawPath.startsWith("/")) return null;
    return rawPath;
  } catch {
    return null;
  }
}

let cachedProbe: SupabaseStorageStatus | null = null;
const PROBE_TTL_MS = 60_000;

/**
 * Honestly checks whether Supabase Storage is configured and reachable.
 */
export async function probeSupabaseStorageStatus(force = false): Promise<SupabaseStorageStatus> {
  if (
    !force &&
    cachedProbe &&
    typeof cachedProbe.checkedAt === "number" &&
    Date.now() - cachedProbe.checkedAt < PROBE_TTL_MS
  ) {
    return cachedProbe;
  }

  const bucket = SUPABASE_BUCKETS.listingPhotos;
  const client = getSupabaseBrowserClient();
  if (!client || !isSupabaseConfigured()) {
    cachedProbe = {
      available: false,
      state: "not_configured",
      bucket,
      checkedAt: Date.now(),
      reason:
        "Supabase Storage ще не підключено. Додайте VITE_SUPABASE_URL та VITE_SUPABASE_PUBLISHABLE_KEY у змінні середовища й застосуйте міграцію Storage buckets.",
    };
    return cachedProbe;
  }

  try {
    const user = await getCurrentAuthUser();
    if (!user) {
      cachedProbe = {
        available: false,
        state: "unauthenticated",
        bucket,
        checkedAt: Date.now(),
        reason: "Увійдіть у підтверджений обліковий запис, щоб завантажувати фото у Supabase Storage.",
      };
      return cachedProbe;
    }

    const { error } = await client.storage.from(bucket).list(user.uid, { limit: 1 });
    if (error) {
      const msg = error.message || "";
      if (/bucket not found|not found/i.test(msg)) {
        cachedProbe = {
          available: false,
          state: "not_configured",
          bucket,
          checkedAt: Date.now(),
          reason: `Бакет «${bucket}» не знайдено у Supabase Storage. Застосуйте SQL-міграцію 202604120004_storage_buckets.sql.`,
        };
      } else {
        cachedProbe = {
          available: false,
          state: "error",
          bucket,
          checkedAt: Date.now(),
          reason: `Помилка доступу до Supabase Storage: ${msg}`,
        };
      }
      return cachedProbe;
    }

    cachedProbe = { available: true, state: "ready", bucket, checkedAt: Date.now() };
    return cachedProbe;
  } catch (err) {
    recordSupabaseDiagnosticError("storage:probe", err);
    const classified = classifySupabaseError(err);
    cachedProbe = {
      available: false,
      state: "error",
      bucket,
      checkedAt: Date.now(),
      reason: classified.message,
    };
    return cachedProbe;
  }
}

export function resetStorageProbeCache(): void {
  cachedProbe = null;
}

type HeicConverterFn = (file: File) => Promise<Blob>;
let heicConverterOverride: HeicConverterFn | null = null;

export function setHeicConverterForTests(fn: HeicConverterFn | null): void {
  heicConverterOverride = fn;
}

async function readMagicBytes(blob: Blob): Promise<Uint8Array> {
  const slice = blob.slice(0, 16);
  if (typeof slice.arrayBuffer === "function") {
    const buf = await slice.arrayBuffer();
    return new Uint8Array(buf);
  }
  if (typeof FileReader !== "undefined") {
    const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error ?? new Error("FileReader error"));
      reader.readAsArrayBuffer(slice);
    });
    return new Uint8Array(buf);
  }
  const buf = await new Response(slice).arrayBuffer();
  return new Uint8Array(buf);
}

async function convertHeicToJpeg(file: File): Promise<Blob> {
  if (heicConverterOverride) {
    return heicConverterOverride(file);
  }
  try {
    const mod = await import("heic2any");
    const heic2any = (mod.default ?? mod) as (opts: {
      blob: Blob;
      toType: string;
      quality: number;
    }) => Promise<Blob | Blob[]>;
    const converted = await heic2any({
      blob: file,
      toType: "image/jpeg",
      quality: 0.9,
    });
    return Array.isArray(converted) ? (converted[0] as Blob) : converted;
  } catch {
    throw new PhotoUploadError(
      "heic_conversion_failed",
      "Не вдалося конвертувати HEIC/HEIF фото у браузері. Збережіть фото у форматі JPG або PNG і спробуйте ще раз.",
    );
  }
}

async function optimizeImageBlob(
  blob: Blob,
  preferredMime: "image/jpeg" | "image/png" | "image/webp",
): Promise<{
  blob: Blob;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  width: number;
  height: number;
}> {
  if (typeof document === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return { blob, mimeType: preferredMime, width: 0, height: 0 };
  }

  // In jsdom / non-rendering test environments, Image onload never fires; skip canvas optimization safely.
  if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent || "")) {
    return { blob, mimeType: preferredMime, width: 0, height: 0 };
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Пошкоджене зображення"));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new PhotoUploadError("invalid_format", "Файл не є коректним зображенням.");
    }

    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const needsResize = scale < 1;
    const isHeavy = blob.size > 1.8 * 1024 * 1024;
    if (!needsResize && !isHeavy) {
      return { blob, mimeType: preferredMime, width: srcW, height: srcH };
    }

    const canvas = document.createElement("canvas");
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { blob, mimeType: preferredMime, width: srcW, height: srcH };
    }

    ctx.drawImage(img, 0, 0, dstW, dstH);
    const targetMime: "image/jpeg" | "image/webp" =
      preferredMime === "image/webp" ? "image/webp" : "image/jpeg";

    const compressed = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, JPEG_QUALITY),
    );
    if (!compressed || compressed.size === 0) {
      return { blob, mimeType: preferredMime, width: dstW, height: dstH };
    }

    if (!needsResize && compressed.size >= blob.size) {
      return { blob, mimeType: preferredMime, width: srcW, height: srcH };
    }

    return { blob: compressed, mimeType: targetMime, width: dstW, height: dstH };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function bytesToBase64Header(blob: Blob): Promise<string> {
  const bytes = await readMagicBytes(blob);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(bin);
}

async function verifyUploadWithServer(blob: Blob, mimeType: string, fileName: string): Promise<void> {
  if (import.meta.env.VITE_STATIC_SPA === "true") {
    return;
  }
  try {
    const token = await getAccessToken();
    const headerBase64 = await bytesToBase64Header(blob);
    const res = await fetch("/api/uploads/validate", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        fileName,
        mimeType,
        sizeBytes: blob.size,
        headerBase64,
      }),
    });
    if (res.status === 404 || res.status === 405 || res.status >= 500) {
      return;
    }
    const data = (await res.json()) as { valid?: boolean; error?: string };
    if (!res.ok || data.valid === false) {
      throw new PhotoUploadError(
        "invalid_format",
        data.error || "Сервер відхилив файл: підтримуються лише JPG, PNG або WebP до 10 МБ.",
      );
    }
  } catch (err) {
    if (err instanceof PhotoUploadError) throw err;
  }
}

function mapSupabaseUploadError(err: unknown): PhotoUploadError {
  if (err instanceof PhotoUploadError) return err;
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message?: unknown }).message ?? "")
        : "";
  const lower = message.toLowerCase();

  if (lower.includes("bucket not found") || lower.includes("not found")) {
    return new PhotoUploadError(
      "storage_not_activated",
      "Бакет Supabase Storage ще не створено. Виконайте SQL-міграцію 202604120004_storage_buckets.sql у Supabase.",
    );
  }
  if (lower.includes("row-level security") || lower.includes("unauthorized") || lower.includes("permission")) {
    return new PhotoUploadError(
      "permission_denied",
      "Недостатньо прав у Supabase Storage. Переконайтеся, що ви увійшли у підтверджений обліковий запис.",
    );
  }
  if (lower.includes("payload too large") || lower.includes("maximum allowed size")) {
    return new PhotoUploadError("file_too_large", "Файл перевищує ліміт 10 МБ у Supabase Storage.");
  }
  const classified = classifySupabaseError(err);
  if (
    classified.category === "invalid_url_path" ||
    classified.category === "invalid_api_key" ||
    classified.category === "not_configured"
  ) {
    recordSupabaseDiagnosticError("storage:upload", err);
    return new PhotoUploadError("storage_not_configured", classified.message);
  }
  if (classified.category === "timeout") {
    recordSupabaseDiagnosticError("storage:upload", err);
    return new PhotoUploadError("timeout", classified.message);
  }
  if (classified.category === "offline" || classified.category === "server_unreachable") {
    recordSupabaseDiagnosticError("storage:upload", err);
    return new PhotoUploadError("network_error", classified.message);
  }
  return new PhotoUploadError(
    "unknown",
    message || "Не вдалося завантажити фото у Supabase Storage. Спробуйте ще раз.",
  );
}

/**
 * Validates, converts HEIC->JPG, optimizes, and uploads an image to Supabase Storage.
 * Stores files strictly under `{uid}/{scope}/{timestamp}-{rand}.{ext}` for owner RLS isolation.
 */
export async function uploadImageToSupabaseBucket(
  file: File,
  bucket: SupabaseBucketName,
  scopeId: string,
  onProgress?: (event: UploadProgressEvent) => void,
): Promise<UploadedPhotoResult> {
  const emit = (stage: UploadStage, percent: number, label: string) => {
    onProgress?.({ stage, percent, label, progress: percent, message: label });
  };

  try {
    emit("validating", 5, "Перевіряємо формат і розмір файлу…");

    if (!isSupportedImageFile(file)) {
      throw new PhotoUploadError(
        "invalid_format",
        `Непідтримуваний формат файлу «${file.name}». Дозволені JPG, PNG, WebP та HEIC/HEIF.`,
      );
    }
    if (file.size <= 0) {
      throw new PhotoUploadError("invalid_format", `Файл «${file.name}» порожній.`);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new PhotoUploadError(
        "file_too_large",
        `Файл «${file.name}» (${formatFileSize(file.size)}) перевищує ліміт 10 МБ.`,
      );
    }

    const headerBytes = await readMagicBytes(file);
    const detectedSig = detectImageMagicMime(headerBytes);
    const looksHeic = isHeicFile(file, headerBytes);

    let workingBlob: Blob = file;
    let workingMime: "image/jpeg" | "image/png" | "image/webp" = "image/jpeg";
    let convertedFromHeic = false;

    if (looksHeic) {
      emit("converting_heic", 18, "Конвертуємо фото iPhone (HEIC) у JPG…");
      workingBlob = await convertHeicToJpeg(file);
      workingMime = "image/jpeg";
      convertedFromHeic = true;
    } else {
      if (!detectedSig || detectedSig === "image/heic") {
        throw new PhotoUploadError(
          "invalid_format",
          `Файл «${file.name}» не розпізнано як коректне зображення JPG, PNG або WebP.`,
        );
      }
      workingMime = detectedSig;
    }

    emit("optimizing", 36, "Оптимізуємо зображення для швидкого завантаження…");
    const optimized = await optimizeImageBlob(workingBlob, workingMime);

    if (optimized.blob.size > MAX_UPLOAD_BYTES) {
      throw new PhotoUploadError(
        "file_too_large",
        `Навіть після стиснення файл «${file.name}» перевищує 10 МБ.`,
      );
    }

    emit("validating", 48, "Перевіряємо файл перед відправкою в хмару…");
    await verifyUploadWithServer(optimized.blob, optimized.mimeType, file.name);

    const user = await getCurrentAuthUser();
    if (!user) {
      throw new PhotoUploadError(
        "auth_required",
        "Увійдіть в акаунт, щоб завантажувати файли у Supabase Storage.",
      );
    }
    if (!user.emailVerified) {
      throw new PhotoUploadError(
        "email_unverified",
        "Підтвердьте електронну пошту перед завантаженням фотографій.",
      );
    }

    const client = getSupabaseBrowserClient();
    if (!client || !isSupabaseConfigured()) {
      throw new PhotoUploadError(
        "storage_not_activated",
        "Supabase Storage ще не підключено. Додайте VITE_SUPABASE_URL та VITE_SUPABASE_PUBLISHABLE_KEY у змінні середовища.",
      );
    }

    const ext =
      optimized.mimeType === "image/png"
        ? "png"
        : optimized.mimeType === "image/webp"
          ? "webp"
          : "jpg";
    const safeScope = (scopeId || "draft").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) || "draft";
    const randomSuffix = Math.random().toString(36).slice(2, 8);
    const storagePath = `${user.uid}/${safeScope}/${Date.now()}-${randomSuffix}.${ext}`;

    emit("uploading", 65, "Завантажуємо у Supabase Storage…");

    const uploadPromise = client.storage.from(bucket).upload(storagePath, optimized.blob, {
      contentType: optimized.mimeType,
      cacheControl: "31536000",
      upsert: false,
    });

    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      setTimeout(() => {
        reject(
          new PhotoUploadError(
            "timeout",
            "Час завантаження перевищено. Перевірте інтернет-з'єднання та спробуйте знову.",
          ),
        );
      }, UPLOAD_TIMEOUT_MS);
    });

    const { error } = await Promise.race([uploadPromise, timeoutPromise]);
    if (error) {
      throw mapSupabaseUploadError(error);
    }

    let finalUrl = "";
    if (bucket === SUPABASE_BUCKETS.listingPhotos || bucket === SUPABASE_BUCKETS.userAvatars) {
      const { data } = client.storage.from(bucket).getPublicUrl(storagePath);
      finalUrl = data.publicUrl;
    } else {
      const { data, error: signErr } = await client.storage
        .from(bucket)
        .createSignedUrl(storagePath, 60 * 60 * 24 * 7);
      if (signErr || !data?.signedUrl) {
        throw mapSupabaseUploadError(
          signErr ?? new Error("Не вдалося сформувати підписане посилання"),
        );
      }
      finalUrl = data.signedUrl;
    }

    cachedProbe = { available: true, state: "ready", bucket, checkedAt: Date.now() };
    emit("done", 100, "Фото успішно завантажено");

    return {
      url: finalUrl,
      bucket,
      storagePath,
      mimeType: optimized.mimeType,
      size: optimized.blob.size,
      width: optimized.width,
      height: optimized.height,
      convertedFromHeic,
    };
  } catch (err) {
    const mapped = mapSupabaseUploadError(err);
    emit("error", 0, mapped.message);
    throw mapped;
  }
}

export async function uploadListingPhoto(
  file: File,
  listingIdOrProgress?: string | ((event: UploadProgressEvent) => void),
  maybeProgress?: (event: UploadProgressEvent) => void,
): Promise<UploadedPhotoResult> {
  const listingId = typeof listingIdOrProgress === "string" ? listingIdOrProgress : "draft";
  const onProgress =
    typeof listingIdOrProgress === "function" ? listingIdOrProgress : maybeProgress;
  return uploadImageToSupabaseBucket(
    file,
    SUPABASE_BUCKETS.listingPhotos,
    listingId,
    onProgress,
  );
}

export async function uploadUserAvatar(
  file: File,
  onProgress?: (event: UploadProgressEvent) => void,
): Promise<UploadedPhotoResult> {
  return uploadImageToSupabaseBucket(file, SUPABASE_BUCKETS.userAvatars, "avatar", onProgress);
}

export async function uploadSupportAttachment(
  file: File,
  ticketId: string,
  onProgress?: (event: UploadProgressEvent) => void,
): Promise<UploadedPhotoResult> {
  return uploadImageToSupabaseBucket(
    file,
    SUPABASE_BUCKETS.supportAttachments,
    ticketId || "support",
    onProgress,
  );
}

/**
 * Extracts Supabase Storage object path from a public URL and removes it if hosted in our Supabase project.
 */
export async function deleteListingPhoto(url: string): Promise<void> {
  const client = getSupabaseBrowserClient();
  const baseUrl = getSupabaseUrl();
  if (!client || !baseUrl || !url) return;

  const objectPath = extractListingStoragePath(url);
  if (!objectPath) return;

  try {
    await client.storage.from(SUPABASE_BUCKETS.listingPhotos).remove([objectPath]);
  } catch {
    // Non-fatal: object might already be deleted or belong to demo assets
  }
}
