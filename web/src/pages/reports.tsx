import { useQuery } from "@tanstack/react-query";
import { AlarmClock, CheckCircle2, FileDown, Gauge, Inbox, Info, MessageSquareReply, ShieldCheck, Star, Undo2 } from "lucide-react";
import { useSearchParams } from "react-router";
import { KpiCard } from "@/components/kpi-card";
import { initials } from "@/components/layout/app-shell";
import { MonthlyChart, monthLabel } from "@/components/monthly-chart";
import { PageHeader } from "@/components/page-header";
import { ErrorText } from "@/components/review-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardHeading, CardTable, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, type Report } from "@/lib/api";
import { type Key, locale, t } from "@/lib/i18n";
import { formatDate, formatDateTime, roleLabel } from "@/lib/labels";
import { useMe, useUser } from "@/lib/session";
import { applyTheme, getTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return iso(d);
};

const PRESETS: { key: string; label: () => string; from: () => string }[] = [
  { key: "30", label: () => t("reports.preset30"), from: () => daysAgo(29) },
  { key: "90", label: () => t("reports.preset90"), from: () => daysAgo(89) },
  { key: "365", label: () => t("reports.preset365"), from: () => daysAgo(364) },
  { key: "year", label: () => t("reports.presetYear", { year: new Date().getFullYear() }), from: () => `${new Date().getFullYear()}-01-01` },
];

const pct = (v: number | null) => (v === null ? "—" : new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: 0 }).format(v));
const num = (v: number) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(v);

export function duration(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 1) return t("unit.minutes", { n: Math.max(1, Math.round(hours * 60)) });
  if (hours < 48) return t("unit.hours", { n: num(Math.round(hours * 10) / 10) });
  return t("unit.days", { n: num(Math.round((hours / 24) * 10) / 10) });
}

export function ReportsPage() {
  const user = useUser();
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const today = iso(new Date());
  const from = params.get("from") ?? daysAgo(89);
  const to = params.get("to") ?? today;
  const preset = PRESETS.find((p) => p.from() === from && to === today)?.key;

  const report = useQuery({
    queryKey: ["report", from, to],
    queryFn: () => api.get<Report>(`/api/reports?from=${from}&to=${to}`),
    enabled: from <= to,
  });

  function setPeriod(f: string, t: string) {
    setParams({ from: f, to: t }, { replace: true });
  }

  function exportPdf() {

    const previousTitle = document.title;
    document.title = t("reports.fileName", { from, to }).replace(/[\u2068\u2069]/g, "");
    applyTheme("light");
    const restore = () => {
      document.title = previousTitle;
      applyTheme(getTheme());
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    window.print();
  }

  const r = report.data;
  const s = r?.summary;
  const loading = report.isPending;
  const target = r?.responseTargetHours ?? 48;

  return (
    <div className="report flex flex-col gap-6 p-4 sm:p-6 print:gap-4 print:p-0">
      <div className="print:hidden">
        <PageHeader title={t("reports.title")} description={t("reports.description")}>
          <Button onClick={exportPdf} disabled={!r}>
            <FileDown /> {t("reports.export")}
          </Button>
        </PageHeader>
      </div>

      <header className="hidden items-start justify-between border-b pb-4 print:flex">
        <div className="space-y-1">
          <img src="/wordmark.png" alt="UM6P Hospitals" className="h-9 w-auto" />
          <h1 className="pt-3 font-serif text-2xl">{t("reports.printTitle")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("reports.period", { from: formatDate(from), to: formatDate(to) })}
          </p>
        </div>
        <div className="text-end text-muted-foreground text-xs leading-relaxed">
          <p>{t("reports.generatedOn", { date: formatDateTime(r?.generatedAt) })}</p>
          <p>{t("reports.by", { name: user.name })}</p>
          {me.data?.provider === "fake" && <p className="font-semibold text-amber-700">{t("admin.sourceFake")}</p>}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <div className="flex gap-0.5 rounded-lg bg-muted p-0.5" role="radiogroup" aria-label={t("reports.periodLabel")}>
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              role="radio"
              aria-checked={preset === p.key}
              onClick={() => setPeriod(p.from(), today)}
              className={cn(
                "h-8 rounded-md px-3 text-sm transition-colors",
                preset === p.key ? "bg-card font-medium shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label()}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground text-sm">
          <span>{t("common.from")}</span>
          <Input variant="md" type="date" className="w-auto" value={from} max={to} onChange={(e) => e.target.value && setPeriod(e.target.value, to)} aria-label={t("reports.start")} />
          <span>{t("common.to")}</span>
          <Input variant="md" type="date" className="w-auto" value={to} min={from} max={today} onChange={(e) => e.target.value && setPeriod(from, e.target.value)} aria-label={t("reports.end")} />
        </div>
      </div>

      <ErrorText error={report.error} />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4 print:gap-2">
        <KpiCard size="sm" label={t("reports.received")} value={s?.received ?? "–"} icon={Inbox} tone="sky" loading={loading} footer={t("reports.receivedFooter")} />
        <KpiCard
          size="sm"
          label={t("reports.responseRate")}
          value={pct(s?.responseRate ?? null)}
          icon={MessageSquareReply}
          tone="primary"
          loading={loading}
          footer={s ? t("reports.responseRateFooter", { answered: s.receivedAnswered, received: s.received }) : undefined}
        />
        <KpiCard
          size="sm"
          label={t("reports.medianResponse")}
          value={duration(s?.medianResponseHours ?? null)}
          icon={AlarmClock}
          tone="violet"
          status={s?.medianResponseHours != null && s.medianResponseHours > target ? "warning" : null}
          loading={loading}
          footer={t("reports.medianResponseFooter", { target, avg: duration(s?.averageResponseHours ?? null) })}
        />
        <KpiCard
          size="sm"
          label={t("reports.withinTarget", { target })}
          value={pct(s?.withinTargetRate ?? null)}
          icon={Gauge}
          tone="emerald"
          loading={loading}
          footer={t("reports.withinTargetFooter")}
        />
        <KpiCard size="sm" label={t("reports.published")} value={s?.published ?? "–"} icon={CheckCircle2} tone="primary" loading={loading} footer={s?.publishFailed ? t("reports.publishFailed", { n: s.publishFailed }) : t("reports.publishedFooter")} />
        <KpiCard
          size="sm"
          label={t("reports.sentBack")}
          value={pct(s?.rejectionRate ?? null)}
          icon={Undo2}
          tone="amber"
          loading={loading}
          footer={s ? t("reports.sentBackFooter", { n: s.rejected }) : undefined}
        />
        <KpiCard size="sm" label={t("reports.medianValidation")} value={duration(s?.medianValidationHours ?? null)} icon={ShieldCheck} tone="neutral" loading={loading} footer={t("reports.medianValidationFooter")} />
        <KpiCard
          size="sm"
          label={t("reports.closedNoReply")}
          value={s?.closedWithoutReply ?? "–"}
          icon={Info}
          tone="neutral"
          loading={loading}
          footer={s?.removedFromGoogle ? t("reports.removedFooter", { n: s.removedFromGoogle }) : t("reports.closedNoReplyFooter")}
        />
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-3 print:grid-cols-3 print:gap-3">

        <Card className="lg:col-span-2 print:col-span-2 print:break-inside-avoid">
          <CardHeader>
            <CardHeading>
              <CardTitle>{t("reports.trend")}</CardTitle>
              <CardDescription>{t("reports.trendText")}</CardDescription>
            </CardHeading>
          </CardHeader>
          <CardContent>{r ? <MonthlyChart data={r.monthly} /> : <div className="h-60 animate-pulse rounded-lg bg-muted" />}</CardContent>
        </Card>

        <div className="flex flex-col gap-6 print:gap-3">

          <Card className="print:break-inside-avoid">
            <CardHeader>
              <CardHeading>
                <CardTitle>{t("reports.waiting")}</CardTitle>
                <CardDescription>{t("reports.waitingText")}</CardDescription>
              </CardHeading>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              {r && (
                <>
                  <Line label={t("reports.waitNew")} value={r.backlog.new} />
                  <Line label={t("reports.waitWriting")} value={r.backlog.assigned} />
                  <Line label={t("reports.waitValidation")} value={r.backlog.pending_validation} />
                  <div className="border-t pt-2.5">
                    <Line
                      label={t("reports.overdue", { target })}
                      value={r.backlog.overdue}
                      badge={r.backlog.overdue > 0 ? <Badge variant="destructive" size="xs">{t("reports.late")}</Badge> : <Badge variant="success" size="xs">{t("reports.upToDate")}</Badge>}
                    />
                  </div>
                  <p className="text-muted-foreground text-xs">
                    {t("reports.oldestOpen", { age: r.backlog.oldest_open_days === null ? t("reports.none") : t("unit.days", { n: num(r.backlog.oldest_open_days) }) })}
                    {r.backlog.oldest_pending_validation_h !== null && t("reports.oldestValidation", { age: duration(r.backlog.oldest_pending_validation_h) })}
                  </p>
                </>
              )}
            </CardContent>
          </Card>

          <Card className="print:break-inside-avoid">
            <CardHeader>
              <CardHeading>
                <CardTitle>{t("reports.googleTitle")}</CardTitle>
                <CardDescription>{t("reports.googleText")}</CardDescription>
              </CardHeading>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {r?.google ? (
                <>
                  <div className="flex items-baseline gap-2">
                    <Star className="size-5 self-center fill-amber-400 text-amber-400" />
                    <span className="font-semibold text-2xl tabular-nums">{r.google.average_rating === null ? "—" : num(r.google.average_rating)}</span>
                    <span className="text-muted-foreground">{t("reports.googleCount", { n: r.google.total_review_count ?? "—" })}</span>
                  </div>
                  <p className="text-muted-foreground text-xs">{t("reports.googleFetched", { date: formatDateTime(r.google.fetched_at) })}</p>
                </>
              ) : (
                <p className="text-muted-foreground">{t("reports.googleNone")}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card variant="tinted" className="print:break-inside-avoid">
        <CardHeader>
          <CardHeading>
            <CardTitle>{t("reports.people")}</CardTitle>
            <CardDescription>{t("reports.peopleText")}</CardDescription>
          </CardHeading>
        </CardHeader>
        <CardTable>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-5">{t("reports.colPerson")}</TableHead>
                <TableHead className="text-end">{t("reports.colWritten")}</TableHead>
                <TableHead className="text-end">{t("reports.colValidated")}</TableHead>
                <TableHead className="text-end">{t("reports.colSentBack")}</TableHead>
                <TableHead className="text-end">{t("reports.colNotes")}</TableHead>
                <TableHead className="pe-5 text-end">{t("reports.colOpen")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r?.people.map((p) => (
                <TableRow key={p.id} className={cn(!p.active && "opacity-60")}>
                  <TableCell className="ps-5">
                    <span className="flex items-center gap-2.5">
                      <span className="grid size-7 place-items-center rounded-full bg-primary/10 font-semibold text-[0.625rem] text-primary print:hidden">{initials(p.name)}</span>
                      <span className="grid leading-tight">
                        <span className="font-medium">{p.name}</span>
                        <span className="text-muted-foreground text-xs">{roleLabel(p.role)}{!p.active && t("reports.deactivated")}</span>
                      </span>
                    </span>
                  </TableCell>
                  <Num v={p.written} />
                  <Num v={p.validated} />
                  <Num v={p.rejections_given} />
                  <Num v={p.notes} />
                  <Num v={p.open_assigned} className="pe-5" />
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardTable>
      </Card>

      <Card variant="tinted" className="print:break-inside-avoid">
        <CardHeader>
          <CardHeading>
            <CardTitle>{t("reports.monthly")}</CardTitle>
          </CardHeading>
        </CardHeader>
        <CardTable>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-5">{t("reports.colMonth")}</TableHead>
                <TableHead className="text-end">{t("reports.colReceived")}</TableHead>
                <TableHead className="text-end">{t("reports.colPublished")}</TableHead>
                <TableHead className="pe-5 text-end">{t("reports.colMedian")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r?.monthly.map((m) => (
                <TableRow key={m.month}>
                  <TableCell className="ps-5 capitalize">{monthLabel(m.month, true)}</TableCell>
                  <Num v={m.received} />
                  <Num v={m.published} />
                  <TableCell className="pe-5 text-end tabular-nums">{duration(m.median_response_h)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardTable>
      </Card>

      <p className="flex gap-2 text-muted-foreground text-xs leading-relaxed">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        {t("reports.footnote")}
      </p>
    </div>
  );
}

function Line({ label, value, badge }: { label: string; value: number; badge?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {label} <span className="whitespace-nowrap">{badge}</span>
      </span>
      <span className="font-semibold tabular-nums">{value}</span>
    </div>
  );
}

function Num({ v, className }: { v: number; className?: string }) {
  return <TableCell className={cn("text-end tabular-nums", v === 0 && "text-muted-foreground", className)}>{v}</TableCell>;
}
