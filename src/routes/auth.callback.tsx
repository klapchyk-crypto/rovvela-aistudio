import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CheckCircle2, LogIn, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { buildCanonicalUrl } from "@/lib/site-config";
import { completeAuthCallback, consumePendingOAuthRole } from "@/lib/supabase";
import { CURRENT_LEGAL_VERSION } from "@/modules/shared/legal-defaults";
import {
  acceptLegalDocuments,
  activateHostCapability,
  currentUser,
  getState,
  setPasswordRecoveryMode,
  setRole,
  syncAuthCallbackSession,
} from "@/modules/shared/store";
import { TravelShell } from "@/modules/travel/TravelShell";

export const Route = createFileRoute("/auth/callback")({
  head: () => {
    const canonical = buildCanonicalUrl("/auth/callback");
    return {
      meta: [
        { title: "Підтвердження входу — ROVVELA" },
        { name: "description", content: "Завершення авторизації та підтвердження облікового запису ROVVELA." },
        { name: "robots", content: "noindex" },
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: AuthCallbackPage,
});

function AuthCallbackPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<"loading" | "confirmed_login" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;

    const run = async () => {
      const result = await completeAuthCallback();
      if (!active) return;

      if (result.errorMessage) {
        setErrorMessage(result.errorMessage);
        setStatus("error");
        return;
      }

      if (result.isRecovery) {
        setPasswordRecoveryMode(true);
        await syncAuthCallbackSession(result.user);
        if (!active) return;
        void navigate({ to: "/login", replace: true });
        return;
      }

      const synced = await syncAuthCallbackSession(result.user);
      if (!active) return;

      if (!synced.uid) {
        // Email confirmation links opened in a different browser/device may confirm the account
        // without transferring the PKCE verifier session to the new browser.
        setStatus("confirmed_login");
        return;
      }

      if (!synced.emailVerified) {
        void navigate({ to: "/login", replace: true });
        return;
      }

      const pendingOAuthRole = consumePendingOAuthRole();
      const me = currentUser(getState());

      if (me && !me.legalAcceptedAt) {
        try {
          acceptLegalDocuments(CURRENT_LEGAL_VERSION);
        } catch {
          // ignore if consent write is deferred
        }
      }

      if (pendingOAuthRole === "host" && !synced.isAdmin && synced.accountRole !== "host") {
        try {
          activateHostCapability();
        } catch {
          // ignore if activation is deferred to host agreement
        }
      }

      toast.success("Авторизацію успішно завершено");

      if (synced.isAdmin) {
        setRole("admin");
        void navigate({ to: "/control", replace: true });
        return;
      }

      if (synced.accountRole === "host" || pendingOAuthRole === "host") {
        setRole("host");
        void navigate({ to: "/host", replace: true });
        return;
      }

      setRole("traveler");
      void navigate({ to: "/profile", replace: true });
    };

    void run();

    return () => {
      active = false;
    };
  }, [navigate]);

  return (
    <TravelShell>
      <div className="mx-auto max-w-md py-12">
        <div className="rounded-xl border bg-card p-6 text-center shadow-(--shadow-card)">
          {status === "loading" && (
            <>
              <div className="mx-auto size-9 animate-spin rounded-full border-2 border-border border-t-primary" />
              <h1 className="mt-5 text-xl font-semibold">Завершуємо авторизацію…</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Перевіряємо сесію та перенаправляємо вас до відповідного розділу ROVVELA.
              </p>
            </>
          )}

          {status === "confirmed_login" && (
            <>
              <span className="mx-auto grid size-11 place-items-center rounded-full bg-success/15 text-success">
                <CheckCircle2 className="size-6" />
              </span>
              <h1 className="mt-4 text-xl font-semibold">Пошту підтверджено</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Увійдіть у свій обліковий запис ROVVELA, щоб продовжити роботу.
              </p>
              <div className="mt-5 flex flex-col gap-2">
                <Button asChild className="w-full">
                  <Link to="/login">
                    <LogIn /> Перейти до входу
                  </Link>
                </Button>
                <Button variant="outline" asChild className="w-full">
                  <Link to="/">На головну</Link>
                </Button>
              </div>
            </>
          )}

          {status === "error" && (
            <>
              <span className="mx-auto grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive">
                <ShieldAlert className="size-6" />
              </span>
              <h1 className="mt-4 text-xl font-semibold">Не вдалося завершити вхід</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {errorMessage || "Посилання недійсне або його термін дії минув. Спробуйте увійти повторно."}
              </p>
              <div className="mt-5 flex flex-col gap-2">
                <Button asChild className="w-full">
                  <Link to="/login">
                    <LogIn /> Повернутися до входу
                  </Link>
                </Button>
                <Button variant="outline" asChild className="w-full">
                  <Link to="/">На головну</Link>
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </TravelShell>
  );
}
