import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, TriangleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { LanguageSwitch } from "@/components/language-switch";
import { MicrosoftLogo } from "@/components/microsoft-logo";
import { ErrorText } from "@/components/review-bits";
import { Button } from "@/components/ui/button";
import { api, type User } from "@/lib/api";
import { type Key, t } from "@/lib/i18n";
import { useMe } from "@/lib/session";

function AuthLayout({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">

      <aside className="pattern-rings relative hidden flex-col justify-between overflow-hidden bg-primary p-12 text-primary-foreground [--pattern-color:white] lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center overflow-hidden rounded-xl bg-white">
            <img src="/logo.jpeg" alt="" className="size-10 object-contain" />
          </div>
          <span className="font-semibold tracking-tight">{t("login.brand")}</span>
        </div>
        <div className="max-w-md space-y-6">
          <h2 className="font-serif text-4xl leading-tight">{t("login.headline")}</h2>
          <ul className="space-y-3 text-primary-foreground/85 text-sm">
            {(
              [
                ["login.p1Title", "login.p1Text"],
                ["login.p2Title", "login.p2Text"],
                ["login.p3Title", "login.p3Text"],
              ] as [Key, Key][]
            ).map(([title, text]) => (
              <li key={title} className="flex gap-3">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary-foreground" />
                <span><strong className="font-semibold text-primary-foreground">{t(title)}.</strong> {t(text)}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-primary-foreground/60 text-xs">{t("login.footer")}</p>
      </aside>

      <main className="relative flex items-center justify-center p-6">
        <LanguageSwitch className="absolute top-4 inset-e-4 w-72" />
        <div className="w-full max-w-sm space-y-8">
          <img src="/wordmark.png" alt="UM6P Hospitals" className="h-11 w-auto dark:brightness-0 dark:invert" />
          <div className="space-y-1.5">
            <h1 className="font-serif text-3xl tracking-tight">{title}</h1>
            <p className="text-muted-foreground text-sm">{description}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

interface Methods {
  microsoft: boolean;
}

const RETURN_KEY = "avis-return-to";

function MicrosoftButton({ primary }: { primary: boolean }) {
  const start = useMutation({
    mutationFn: () => api.post<{ url: string }>("/api/auth/microsoft/start"),
    onSuccess: ({ url }) => window.location.assign(url),
  });
  return (
    <div className="space-y-2">
      <Button
        type="button"
        size="lg"
        variant={primary ? "default" : "outline"}
        className="w-full gap-3"
        disabled={start.isPending || start.isSuccess}
        onClick={() => start.mutate()}
      >
        {start.isPending || start.isSuccess ? (
          <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : (
          <span className="grid size-6 place-items-center rounded bg-white">
            <MicrosoftLogo className="size-4" />
          </span>
        )}
        {t("login.microsoft")}
      </Button>
      <ErrorText error={start.error} />
    </div>
  );
}

export function LoginPage() {
  const me = useMe();
  const methods = useQuery({ queryKey: ["auth-methods"], queryFn: () => api.get<Methods>("/api/auth/methods"), staleTime: Infinity });
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  const callbackError = (location.state as { error?: string } | null)?.error;

  useEffect(() => {
    if (from) sessionStorage.setItem(RETURN_KEY, from);
  }, [from]);

  if (me.data) return <Navigate to={from ?? "/avis"} replace />;

  const m = methods.data;

  return (
    <AuthLayout title={t("login.title")} description={t("login.descMicrosoft")}>
      {!m ? (
        methods.isError ? <ErrorText error={methods.error} /> : <div className="h-11 animate-pulse rounded-lg bg-muted" />
      ) : (
        <>
          {callbackError && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-destructive text-sm">{callbackError}</p>
          )}
          {m.microsoft ? (
            <MicrosoftButton primary />
          ) : (
            <p role="alert" className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-amber-900 text-sm dark:text-amber-200">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t("login.msNotConfigured")}
            </p>
          )}
          <p className="flex gap-2 text-muted-foreground text-xs leading-relaxed">
            <Lock className="mt-0.5 size-3.5 shrink-0" />
            {t("login.onlyAdded")}
          </p>
        </>
      )}
    </AuthLayout>
  );
}

export function MicrosoftCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const started = useRef(false);
  const callback = useMutation({
    mutationFn: (p: { code: string; state: string }) => api.post<{ user: User }>("/api/auth/microsoft/callback", p),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["me"] });
      const to = sessionStorage.getItem(RETURN_KEY) ?? "/avis";
      sessionStorage.removeItem(RETURN_KEY);
      navigate(to.startsWith("/") && !to.startsWith("//") ? to : "/avis", { replace: true });
    },
    onError: (e) => navigate("/connexion", { replace: true, state: { error: e instanceof Error ? e.message : t("common.error") } }),
  });

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const code = params.get("code");
    const state = params.get("state");
    const error = params.get("error");
    if (code && state) callback.mutate({ code, state });
    else {
      const message =
        error === "access_denied" ? t("login.cancelled") : error ? t("login.msFailed") : t("login.incomplete");
      navigate("/connexion", { replace: true, state: { error: message } });
    }
  }, [params, callback, navigate]);

  return (
    <AuthLayout title={t("login.title")} description={t("login.msReturn")}>
      <p className="flex items-center gap-2 text-muted-foreground text-sm">
        <span className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        {t("login.inProgress")}
      </p>
    </AuthLayout>
  );
}
