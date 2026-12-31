import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Link, useNavigate, useSearchParams } from "react-router";
import { PageHeader } from "@/components/page-header";
import { ErrorText } from "@/components/review-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { formatDateTime } from "@/lib/labels";

interface GoogleStatus {
  provider: "fake" | "google";
  configured: boolean;
  connection: { connected_at: string; connected_by_name: string | null } | null;
  lastSync: { created_at: string; details: Record<string, number | boolean> } | null;
}

export function AdministrationPage() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["google-status"], queryFn: () => api.get<GoogleStatus>("/api/google/status") });
  const sync = useMutation({
    mutationFn: () => api.post<Record<string, number | boolean>>("/api/sync"),
    onSuccess: (res) => {
      toast.success(t("admin.syncDone", { n: String(res.created) }));
      void qc.invalidateQueries({ queryKey: ["google-status"] });
      void qc.invalidateQueries({ queryKey: ["reviews"] });
    },
  });
  const connect = useMutation({
    mutationFn: () => api.post<{ url: string }>("/api/google/connect-url"),
    onSuccess: ({ url }) => window.location.assign(url),
  });
  const s = status.data;

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <PageHeader title={t("admin.title")} description={t("admin.description")} />
      <ErrorText error={status.error} />
      {s && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>{t("admin.source")}</CardTitle>
              <Badge variant={s.provider === "google" ? "success" : "warning"} size="sm">
                {s.provider === "google" ? t("admin.sourceGoogle") : t("admin.sourceFake")}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {s.provider === "fake" ? (
                <p className="text-muted-foreground">
                  {t("admin.fakeText")}
                </p>
              ) : (
                <>
                  <p>{t("admin.settings")} {s.configured ? <Badge variant="success" size="sm">{t("admin.complete")}</Badge> : <Badge variant="destructive" size="sm">{t("admin.incomplete")}</Badge>}</p>
                  <p>
                    {t("admin.account")}{" "}
                    {s.connection ? t("admin.connectedOn", { date: formatDateTime(s.connection.connected_at), name: s.connection.connected_by_name ?? "—" }) : t("admin.notConnected")}
                  </p>
                  <Button variant={s.connection ? "outline" : "default"} disabled={!s.configured || connect.isPending} onClick={() => connect.mutate()}>
                    {s.connection ? t("admin.reconnect") : t("admin.connect")}
                  </Button>
                  <ErrorText error={connect.error} />
                </>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t("admin.syncTitle")}</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                {t("admin.syncText")}
              </p>
              <p>{t("admin.lastSync", { date: s.lastSync ? formatDateTime(s.lastSync.created_at) : t("admin.never") })}</p>
              {s.lastSync && (
                <p className="text-muted-foreground">
                  {t("admin.syncCounts", { fetched: String(s.lastSync.details.fetched), created: String(s.lastSync.details.created), removed: String(s.lastSync.details.removed) })}
                </p>
              )}
              <Button onClick={() => sync.mutate()} disabled={sync.isPending}>{sync.isPending ? t("admin.syncing") : t("admin.syncNow")}</Button>
              <ErrorText error={sync.error} />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export function GoogleCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const sent = useRef(false);
  const finish = useMutation({
    mutationFn: () => api.post("/api/google/callback", { code: params.get("code"), state: params.get("state") }),
    onSuccess: () => navigate("/administration", { replace: true }),
  });
  useEffect(() => {
    if (!sent.current && params.get("code")) {
      sent.current = true;
      finish.mutate();
    }
  }, [params, finish]);
  return (
    <div className="p-6 text-sm">
      {params.get("error") ? <p className="text-destructive">{t("admin.denied")}</p> : finish.isError ? <ErrorText error={finish.error} /> : <p>{t("admin.connecting")}</p>}
      <Link to="/administration" className="text-primary hover:underline">{t("common.back")}</Link>
    </div>
  );
}
