import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Mail, Phone, ShieldAlert, User } from "lucide-react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { ReferralPanel } from "@/components/referral-panel";
import { ErrorText } from "@/components/review-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { formatDateTime } from "@/lib/labels";
import { cn } from "@/lib/utils";

export interface PatientMessage {
  id: number;
  body: string;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  is_test: boolean;
  status: "new" | "handled";
  handled_at: string | null;
  handled_name: string | null;
  created_at: string;
}

interface ListResponse {
  items: PatientMessage[];
  counts: { new: number; handled: number };
  retentionDays: number;
  mode: "off" | "test" | "live";
}

export function usePatientMessageCounts(enabled: boolean) {
  return useQuery({
    queryKey: ["patient-messages", "new"],
    queryFn: () => api.get<ListResponse>("/api/patient-messages?status=new"),
    enabled,
    refetchInterval: 60_000,
  });
}

export function PatientMessagesPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") === "handled" ? "handled" : "new";
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["patient-messages", status],
    queryFn: () => api.get<ListResponse>(`/api/patient-messages?status=${status}`),
  });
  const act = useMutation({
    mutationFn: ({ id, path }: { id: number; path: "handled" | "reopen" }) => api.post(`/api/patient-messages/${id}/${path}`),
    onSuccess: (_d, v) => {
      toast.success(v.path === "handled" ? t("messages.handledToast") : t("messages.reopenedToast"));
      void qc.invalidateQueries({ queryKey: ["patient-messages"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.error")),
  });

  const d = list.data;
  const publicUrl = `${window.location.origin}/contact`;
  const tabs = [
    { value: "new", label: t("messages.tabNew"), n: d?.counts.new },
    { value: "handled", label: t("messages.tabHandled"), n: d?.counts.handled },
  ] as const;

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <PageHeader title={t("messages.title")} description={t("messages.description", { n: d?.retentionDays ?? 90 })}>
        <Button variant="outline" nativeButton={false} render={<a href="/contact" target="_blank" rel="noopener" />}>
          {t("messages.openPublic")} <ExternalLink />
        </Button>
      </PageHeader>

      <div className="space-y-1.5 rounded-xl border bg-card px-4 py-3 text-sm">
        <p>
          <span className="text-muted-foreground">{t("messages.publicUrl")} </span>
          <code className="break-all rounded bg-muted px-1.5 py-0.5 text-xs" dir="ltr">{publicUrl}</code>
        </p>
        {d?.mode === "test" && <p className="text-amber-800 dark:text-amber-300">{t("messages.modeTest")}</p>}
        {d?.mode === "off" && <p className="text-muted-foreground">{t("messages.modeOff")}</p>}
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <ShieldAlert className="size-4 shrink-0" aria-hidden /> {t("messages.privacy")}
        </p>
      </div>

      <div className="flex gap-1 border-b" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={status === tab.value}
            onClick={() => setParams(tab.value === "new" ? {} : { status: tab.value })}
            className={cn(
              "-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm transition-colors",
              status === tab.value ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
            {tab.n !== undefined && <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{tab.n}</span>}
          </button>
        ))}
      </div>

      <ErrorText error={list.error} />
      {list.isPending && (
        <div className="space-y-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      )}
      {d && d.items.length === 0 && (
        <p className="rounded-xl border border-dashed bg-card px-4 py-10 text-center text-muted-foreground text-sm">
          {status === "new" ? t("messages.emptyNew") : t("messages.emptyHandled")}
        </p>
      )}

      <ul className="space-y-3">
        {d?.items.map((m) => {
          const hasContact = m.contact_phone || m.contact_email;
          return (
            <li key={m.id} className="space-y-3 rounded-xl border bg-card p-4 shadow-xs sm:p-5">
              <div className="flex flex-wrap items-center gap-2 text-muted-foreground text-sm">
                <span>{formatDateTime(m.created_at)}</span>
                {m.is_test && <Badge variant="warning" size="sm">{t("messages.test")}</Badge>}
              </div>
              <p className="whitespace-pre-wrap break-words" dir="auto">{m.body}</p>
              <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
                {m.contact_name && (
                  <span className="flex items-center gap-1.5"><User className="size-4 text-muted-foreground" aria-hidden /> <span dir="auto">{m.contact_name}</span></span>
                )}
                {m.contact_phone && (
                  <a className="flex items-center gap-1.5 text-primary hover:underline" href={`tel:${m.contact_phone.replace(/[^0-9+]/g, "")}`} dir="ltr">
                    <Phone className="size-4" aria-hidden /> {m.contact_phone}
                  </a>
                )}
                {m.contact_email && (
                  <a className="flex items-center gap-1.5 text-primary hover:underline" href={`mailto:${m.contact_email}`} dir="ltr">
                    <Mail className="size-4" aria-hidden /> {m.contact_email}
                  </a>
                )}
                {!hasContact && <span className="text-muted-foreground">{t("messages.noContact")}</span>}
              </div>
              <div className="border-t pt-3">
                <ReferralPanel messageId={m.id} compact />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                {m.status === "handled" ? (
                  <>
                    <span className="text-muted-foreground text-xs">
                      {t("messages.handledBy", { name: m.handled_name ?? "—", date: formatDateTime(m.handled_at) })}
                    </span>
                    <Button variant="ghost" size="sm" disabled={act.isPending} onClick={() => act.mutate({ id: m.id, path: "reopen" })}>
                      {t("messages.reopen")}
                    </Button>
                  </>
                ) : (
                  <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ id: m.id, path: "handled" })}>
                    {t("messages.markHandled")}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
