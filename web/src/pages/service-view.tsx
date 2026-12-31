import { useQuery } from "@tanstack/react-query";
import { Lock, Reply, MessageSquareText, ShieldAlert } from "lucide-react";
import { ErrorText, Stars } from "@/components/review-bits";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { formatDate, formatDateTime } from "@/lib/labels";
import { LanguageBar } from "@/pages/contact";

interface ReferralView {
  department: string;
  sentBy: string;
  sentAt: string;
  expiresAt: string;
  note: string | null;
  feedback:
    | { kind: "review"; unavailable?: boolean; reviewer_name?: string | null; rating?: number | null; comment?: string | null; review_date?: string }
    | { kind: "message"; unavailable?: boolean; body?: string; created_at?: string };
}

export function ServiceViewPage() {
  const token = window.location.hash.slice(1);
  const view = useQuery({
    queryKey: ["referral-view", token],
    queryFn: () => api.post<ReferralView>("/api/public/referral", { token }),
    enabled: token.length >= 10,
    retry: false,
    staleTime: Infinity,
  });
  const v = view.data;
  const f = v?.feedback;

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <img src="/wordmark.png" alt="UM6P Hospitals" className="h-8 w-auto self-start dark:brightness-0 dark:invert sm:self-auto" />
          <LanguageBar />
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8 sm:px-6">
        {token.length < 10 && <ErrorText error={new Error(t("svc.missing"))} />}
        {view.isPending && token.length >= 10 && <Skeleton className="h-64 rounded-xl" />}
        <ErrorText error={view.error} />

        {v && f && (
          <>
            <div className="space-y-2">
              <h1 className="font-serif text-3xl tracking-tight">{t("svc.title")}</h1>
              <p className="text-muted-foreground">{t("svc.intro", { name: v.department })}</p>
            </div>

            <figure className="overflow-hidden rounded-2xl border bg-card shadow-md">
              <figcaption className="flex items-center justify-between gap-3 border-b bg-muted/40 px-4 py-2.5 text-sm">
                <span className="flex items-center gap-2 font-medium">
                  {f.kind === "review" ? (
                    <img src="/logo.jpeg" alt="" className="size-5 rounded object-contain" />
                  ) : (
                    <Lock className="size-4 text-primary" aria-hidden />
                  )}
                  {f.kind === "review" ? t("svc.kindReview") : t("svc.kindMessage")}
                </span>
                <span className="text-muted-foreground text-xs">{t("svc.sentOn", { date: formatDate(v.sentAt) })}</span>
              </figcaption>
              <div className="space-y-3 p-5">
                {f.unavailable ? (
                  <p className="text-muted-foreground">{t("svc.unavailable")}</p>
                ) : f.kind === "review" ? (
                  <>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-semibold" dir="auto">{f.reviewer_name ?? t("common.anonymous")}</span>
                      <Stars rating={f.rating ?? null} />
                      <span className="text-muted-foreground text-sm">{formatDate(f.review_date)}</span>
                    </div>
                    {f.comment ? (
                      <p className="whitespace-pre-wrap break-words text-[1.0625rem] leading-relaxed" dir="auto">{f.comment}</p>
                    ) : (
                      <p className="flex items-center gap-2 text-muted-foreground"><MessageSquareText className="size-4" aria-hidden /> {t("inbox.noComment")}</p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-muted-foreground text-sm">{formatDateTime(f.created_at)}</p>
                    <p className="whitespace-pre-wrap break-words text-[1.0625rem] leading-relaxed" dir="auto">{f.body}</p>
                  </>
                )}
              </div>
            </figure>

            {v.note && (
              <section className="space-y-1.5 rounded-xl border border-primary/25 bg-primary/5 p-4">
                <h2 className="font-semibold text-primary text-sm">{t("svc.question")}</h2>
                <p className="whitespace-pre-wrap break-words" dir="auto">{v.note}</p>
              </section>
            )}

            <section className="space-y-2 rounded-xl border bg-card p-4">
              <h2 className="flex items-center gap-2 font-semibold">
                <Reply className="size-4 text-primary rtl:-scale-x-100" aria-hidden /> {t("svc.howTitle")}
              </h2>
              <p className="text-sm">{t("svc.how", { name: v.sentBy })}</p>
            </section>

            <p className="flex items-start gap-2 text-muted-foreground text-sm">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                {t("svc.privacy")} {t("svc.expires", { date: formatDate(v.expiresAt) })}
              </span>
            </p>
          </>
        )}
      </main>
    </div>
  );
}
