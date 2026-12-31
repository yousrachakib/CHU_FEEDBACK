import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { initials } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/page-header";
import { ErrorText } from "@/components/review-bits";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type ActivityEntry, api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { ACTIONS, actionLabel, formatDateTime } from "@/lib/labels";

function describe(a: ActivityEntry): string {
  const d = a.details ?? {};
  const n = (v: unknown) => (typeof v === "number" ? v : 0);
  if (a.action === "sync_completed") return t("activity.sync", { fetched: n(d.fetched), created: n(d.created), removed: n(d.removed), purged: n(d.purged) });
  if (a.action === "alert_sent") return t("activity.recipients", { n: n(d.recipients) });
  if (a.action === "review_received" && typeof d.rating === "number") return `${d.rating}/5`;
  return "";
}

function isQuietSync(a: ActivityEntry): boolean {
  if (a.action !== "sync_completed") return false;
  const d = a.details ?? {};
  return !d.created && !d.removed && !d.purged;
}

type Row = { kind: "one"; a: ActivityEntry } | { kind: "quiet"; items: ActivityEntry[] };

function group(items: ActivityEntry[]): Row[] {
  const rows: Row[] = [];
  for (const a of items) {
    const last = rows[rows.length - 1];
    if (isQuietSync(a) && last?.kind === "quiet") last.items.push(a);
    else if (isQuietSync(a)) rows.push({ kind: "quiet", items: [a] });
    else rows.push({ kind: "one", a });
  }

  return rows.map((r) => (r.kind === "quiet" && r.items.length === 1 ? { kind: "one", a: r.items[0] } : r));
}

function Person({ name }: { name: string | null }) {
  return name ? (
    <span className="flex min-w-0 items-center gap-2">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-[0.625rem] text-primary">{initials(name)}</span>
      <span className="truncate">{name}</span>
    </span>
  ) : (
    <span className="text-muted-foreground">{t("common.system")}</span>
  );
}

function ReviewLink({ id }: { id?: number | null }) {
  return id ? <Link className="text-primary hover:underline" to={`/avis/${id}`}>#{id}</Link> : <span className="text-muted-foreground">—</span>;
}

function quietText(items: ActivityEntry[]) {
  const newest = items[0];
  const oldest = items[items.length - 1];
  return {
    label: t("activity.quietSyncs", { n: items.length }),
    range: t("activity.between", { from: formatDateTime(oldest.created_at), to: formatDateTime(newest.created_at) }),
  };
}

export function ActivityPage() {
  const [params, setParams] = useSearchParams();
  const action = params.get("action") ?? "";
  const log = useQuery({
    queryKey: ["activity", action],
    queryFn: () => api.get<{ items: ActivityEntry[] }>(`/api/activity?limit=300${action ? `&action=${action}` : ""}`),
  });
  const rows = log.data ? group(log.data.items) : [];

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <PageHeader title={t("activity.title")} description={t("activity.description")}>
        <NativeSelect aria-label={t("activity.filterLabel")} value={action} onChange={(e) => setParams(e.target.value ? { action: e.target.value } : {})}>
          <option value="">{t("activity.allActions")}</option>
          {ACTIONS.map((k) => <option key={k} value={k}>{actionLabel(k)}</option>)}
        </NativeSelect>
      </PageHeader>
      <ErrorText error={log.error} />

      {log.isPending && (
        <div className="space-y-2" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-11" />)}
        </div>
      )}

      {log.data && rows.length === 0 && (
        <p className="rounded-xl border border-dashed bg-card px-4 py-10 text-center text-muted-foreground text-sm">{t("activity.empty")}</p>
      )}

      {log.data && log.data.items.length >= 300 && (
        <p className="text-muted-foreground text-sm">{t("activity.limitHint", { n: 300 })}</p>
      )}

      {rows.length > 0 && (
        <>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-44">{t("activity.colDate")}</TableHead>
                  <TableHead className="w-48">{t("activity.colPerson")}</TableHead>
                  <TableHead>{t("activity.colAction")}</TableHead>
                  <TableHead className="w-24">{t("activity.colReview")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  if (row.kind === "quiet") {
                    const q = quietText(row.items);
                    return (
                      <TableRow key={`q${row.items[0].id}`} className="text-muted-foreground">
                        <TableCell>{formatDateTime(row.items[0].created_at)}</TableCell>
                        <TableCell>{t("common.system")}</TableCell>
                        <TableCell>{q.label} <span className="text-xs">· {q.range}</span></TableCell>
                        <TableCell>—</TableCell>
                      </TableRow>
                    );
                  }
                  const a = row.a;
                  return (
                    <TableRow key={a.id}>
                      <TableCell className="text-muted-foreground">{formatDateTime(a.created_at)}</TableCell>
                      <TableCell><Person name={a.user_name} /></TableCell>
                      <TableCell>
                        {actionLabel(a.action)}
                        {describe(a) && <span className="text-muted-foreground"> · {describe(a)}</span>}
                      </TableCell>
                      <TableCell><ReviewLink id={a.review_id} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <ul className="divide-y overflow-hidden rounded-xl border bg-card md:hidden">
            {rows.map((row) => {
              if (row.kind === "quiet") {
                const q = quietText(row.items);
                return (
                  <li key={`q${row.items[0].id}`} className="px-4 py-3 text-muted-foreground text-sm">
                    <p>{q.label}</p>
                    <p className="text-xs">{q.range}</p>
                  </li>
                );
              }
              const a = row.a;
              return (
                <li key={a.id} className="space-y-1.5 px-4 py-3 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0">
                      <span className="font-medium">{actionLabel(a.action)}</span>
                      {describe(a) && <span className="text-muted-foreground"> · {describe(a)}</span>}
                    </p>
                    <ReviewLink id={a.review_id} />
                  </div>
                  <div className="flex items-center justify-between gap-3 text-muted-foreground text-xs">
                    <Person name={a.user_name} />
                    <span className="shrink-0">{formatDateTime(a.created_at)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
