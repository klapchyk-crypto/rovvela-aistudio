import { createFileRoute, Link, useHydrated, useNavigate } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { setRole, useAuthSession } from "@/modules/shared/store";
import { EmailVerificationCard } from "@/modules/shared/ui/email-verification-card";
import { Logo } from "@/modules/shared/ui/primitives";

function AdminEntryPage() {
  const hydrated = useHydrated();
  const session = useAuthSession();
  const navigate = useNavigate();

  useEffect(() => {
    if (!hydrated || !session.authReady) return;
    if (session.uid && session.emailVerified && session.isAdmin) {
      setRole("admin");
      void navigate({ to: "/control", replace: true });
    }
  }, [hydrated, session.authReady, session.uid, session.emailVerified, session.isAdmin, navigate]);

  if (!hydrated || !session.authReady || (session.syncing && !session.accountRole)) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <div className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
      </div>
    );
  }

  if (!session.uid) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="w-full max-w-md animate-rise rounded-xl border bg-card p-6 shadow-(--shadow-float)">
          <Logo sub="CONTROL" />
          <h1 className="mt-6 text-xl font-semibold">Вхід в адміністративну панель</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Авторизуйтеся через єдину сторінку входу ROVVELA. Після перевірки ролі адміністраторів
            автоматично спрямовує в панель керування.
          </p>
          <div className="mt-5 flex gap-2">
            <Button asChild className="flex-1">
              <Link to="/login">Перейти до входу</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/">На головну</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!session.emailVerified) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="w-full max-w-lg animate-rise">
          <div className="mb-3 flex justify-center">
            <Logo sub="CONTROL" />
          </div>
          <EmailVerificationCard />
        </div>
      </div>
    );
  }

  if (!session.isAdmin) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="w-full max-w-md animate-rise rounded-xl border bg-card p-6 shadow-(--shadow-float)">
          <Logo sub="CONTROL" />
          <div className="mt-6 flex items-center gap-2 text-destructive">
            <ShieldAlert className="size-5" />
            <h1 className="text-xl font-semibold">Доступ обмежено</h1>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Розділ /admin доступний лише користувачам із підтвердженою роллю адміністратора.
          </p>
          <div className="mt-5 flex gap-2">
            <Button asChild className="flex-1">
              <Link to="/">На головну карту</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/profile">Мій кабінет</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-screen place-items-center bg-background">
      <div className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
    </div>
  );
}

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "ROVVELA — Адміністративна панель" },
      { name: "description", content: "Захищена адміністративна панель платформи ROVVELA." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminEntryPage,
});
