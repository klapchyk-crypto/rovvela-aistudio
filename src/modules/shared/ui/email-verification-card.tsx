import { LogOut, MailCheck, RefreshCw, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  checkEmailVerification,
  logoutAccount,
  resendEmailVerification,
  useAuthSession,
} from "../store";

export function EmailVerificationCard({ compact = false }: { compact?: boolean }) {
  const session = useAuthSession();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const verified = await checkEmailVerification();
      if (verified) {
        toast.success("Електронну пошту підтверджено! Доступ до ROVVELA відкрито.");
      } else {
        toast.info(
          "Пошту ще не підтверджено. Відкрийте посилання у листі (перевірте також «Спам»).",
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося перевірити статус пошти");
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    try {
      const sent = await resendEmailVerification();
      if (sent) {
        toast.success(`Лист для підтвердження надіслано на ${session.email ?? "вашу пошту"}`);
      } else {
        toast.info("Пошта вже підтверджена — оновлюємо сесію");
        await checkEmailVerification();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося надіслати лист повторно");
    } finally {
      setResending(false);
    }
  };

  return (
    <div
      className={
        compact
          ? "space-y-3 rounded-lg border border-ember/40 bg-ember/10 p-4 text-sm"
          : "mt-6 rounded-xl border border-ember/40 bg-card p-6 shadow-(--shadow-card)"
      }
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-forest-deep text-ember">
          <MailCheck className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Підтвердіть електронну пошту</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ми надіслали лист підтвердження на{" "}
            <span className="font-medium text-foreground">{session.email}</span>. Щоб бронювати
            житло, публікувати об'єкти та керувати кабінетом, перейдіть за посиланням у листі.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          size={compact ? "sm" : "default"}
          disabled={checking || resending}
          onClick={() => void handleCheck()}
        >
          <RefreshCw className={checking ? "animate-spin" : ""} />
          {checking ? "Перевіряємо…" : "Я підтвердив пошту"}
        </Button>
        <Button
          size={compact ? "sm" : "default"}
          variant="outline"
          disabled={checking || resending}
          onClick={() => void handleResend()}
        >
          <Send />
          {resending ? "Надсилаємо…" : "Надіслати лист повторно"}
        </Button>
        {!compact && (
          <Button
            variant="ghost"
            disabled={checking || resending}
            onClick={() =>
              void logoutAccount().then(() => {
                toast.success("Ви вийшли з акаунта");
              })
            }
          >
            <LogOut /> Вийти
          </Button>
        )}
      </div>
    </div>
  );
}
