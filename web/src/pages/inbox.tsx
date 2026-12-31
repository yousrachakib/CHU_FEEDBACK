import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Clock, Hourglass, Inbox, MessageSquareOff, Search, ShieldCheck, Sparkles, UserCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { KpiCard } from "@/components/kpi-card";
import { initials, useCounts } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/page-header";
import { ErrorText, Stars, StatusBadge } from "@/components/review-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTable } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, type ReviewListItem, type Status } from "@/lib/api";
import { type Key, t } from "@/lib/i18n";
import { can, formatDate } from "@/lib/labels";
import { useUser } from "@/lib/session";
import { cn } from "@/lib/utils";

const TABS: { value: string; label: Key }[] = [
  { value: "open", label: "inbox.tab.open" },
  { value: "new", label: "status.new" },
  { value: "assigned", label: "status.assigned" },
  { value: "pending_validation", label: "inbox.tab.pending" },
  { value: "replied", label: "status.replied" },
  { value: "closed", label: "status.closed" },
  { value: "all", label: "inbox.tab.all" },
];

const FILTER_KEYS = ["q", "rating", "assigned", "from", "to"];

export function InboxPage() {
  const user = useUser();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "open";
  const query = new URLSearchParams(params);
  query.set("status", status);
  const counts = useCounts();

  const reviews = useQuery({
    queryKey: ["reviews", "list", query.toString()],
    queryFn: () => api.get<{ items: ReviewListItem[] }>(`/api/reviews?${query}`),
  });
  const users = useQuery({
    queryKey: ["assignable"],
    queryFn: () => api.get<{ items: { id: number; name: string }[] }>("/api/users/assignable"),
    enabled: can(user.role, "writer"),
  });

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v && !(k === "status" && v === "open")) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  }

  const [search, setSearch] = useState(params.get("q") ?? "");
  useEffect(() => setSearch(params.get("q") ?? ""), [params]);

  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get("q") ?? "") !== search.trim()) update({ q: search.trim() });
    }, 300);
    return () => clearTimeout(t);

  }, [search]);

  function onTabKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const i = TABS.findIndex((tab) => tab.value === status);
    const forward = (e.key === "ArrowRight") !== (document.dir === "rtl");
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : (i + (forward ? 1 : -1) + TABS.length) % TABS.length;
    const list = e.currentTarget;
    update({ status: TABS[next].value });
    requestAnimationFrame(() => list.querySelector<HTMLElement>(`[data-tab="${TABS[next].value}"]`)?.focus());
  }

  const activeFilters = FILTER_KEYS.filter((k) => params.get(k)).length;
  const c = counts.data;
  const tabCount: Record<string, number | undefined> = c
    ? {
        open: c.open,
        new: c.new,
        assigned: c.assigned,
        pending_validation: c.pendingValidation,
        replied: c.replied,
        closed: c.closed,
        all: c.open + c.replied + c.closed,
      }
    : {};

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <PageHeader title={t("inbox.title")} description={t("inbox.description")} />

      <div className="grid grid-cols-2 gap-2 md:hidden" aria-label={t("inbox.counts")}>
        {([
          ["open", t("inbox.kpi.open"), c?.open, { status: "open", assigned: "" }],
          ["new", t("status.new"), c?.new, { status: "new" }],
          ["pending", t("inbox.tab.pending"), c?.pendingValidation, { status: "pending_validation" }],
          ["mine", t("inbox.kpi.mine"), c?.mineOpen, { status: "open", assigned: "me" }],
        ] as const).map(([key, label, value, changes]) => (
          <button
            key={key}
            type="button"
            onClick={() => update(changes)}
            className="flex min-w-0 items-baseline gap-2 rounded-lg border bg-card px-3 py-2 text-start text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span className="font-semibold tabular-nums">{value ?? "–"}</span>
            <span className="min-w-0 truncate text-muted-foreground">{label}</span>
          </button>
        ))}
      </div>

      <div className="hidden grid-cols-2 gap-3 md:grid lg:grid-cols-4">
        <KpiCard
          size="sm"
          label={t("inbox.kpi.open")}
          value={c?.open ?? "–"}
          icon={Inbox}
          tone="primary"
          loading={counts.isPending}
          footer={t("inbox.kpi.openFooter")}
          render={<button type="button" className="text-start" onClick={() => update({ status: "open", assigned: "" })} />}
        />
        <KpiCard
          size="sm"
          label={t("inbox.kpi.new")}
          value={c?.new ?? "–"}
          icon={Sparkles}
          tone="sky"
          loading={counts.isPending}
          footer={t("inbox.kpi.newFooter")}
          render={<button type="button" className="text-start" onClick={() => update({ status: "new" })} />}
        />
        <KpiCard
          size="sm"
          label={t("inbox.kpi.pending")}
          value={c?.pendingValidation ?? "–"}
          icon={ShieldCheck}
          tone="amber"
          status={can(user.role, "validator") && (c?.pendingValidation ?? 0) > 0 ? "warning" : null}
          loading={counts.isPending}
          footer={can(user.role, "validator") ? t("inbox.kpi.pendingFooterValidator") : t("inbox.kpi.pendingFooterOther")}
          render={<button type="button" className="text-start" onClick={() => update({ status: "pending_validation" })} />}
        />
        <KpiCard
          size="sm"
          label={t("inbox.kpi.mine")}
          value={c?.mineOpen ?? "–"}
          icon={UserCheck}
          tone="violet"
          loading={counts.isPending}
          footer={t("inbox.kpi.mineFooter")}
          render={<button type="button" className="text-start" onClick={() => update({ status: "open", assigned: "me" })} />}
        />
      </div>

      <Card variant="tinted" className="min-w-0">
        <CardHeader className="min-w-0 flex-col flex-nowrap items-stretch gap-0 px-0 py-0">

          <div className="flex min-w-0 gap-1 overflow-x-auto border-b px-3" role="tablist" aria-label={t("inbox.colStatus")} onKeyDown={onTabKey}>
            {TABS.map((tab) => {
              const active = status === tab.value;
              const n = tabCount[tab.value];
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  data-tab={tab.value}
                  onClick={() => update({ status: tab.value })}
                  className={cn(
                    "-mb-px flex h-11 shrink-0 items-center gap-2 border-b-2 px-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                    active ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t(tab.label)}
                  {n !== undefined && (
                    <span
                      className={cn(
                        "min-w-5 rounded-full px-1.5 text-center text-[0.6875rem] tabular-nums leading-5",
                        active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {n}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 px-4 py-3 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:flex lg:flex-wrap lg:items-center" role="search" aria-label={t("inbox.filters")}>
            <div className="relative sm:col-span-2 lg:min-w-56 lg:max-w-80 lg:flex-1">
              <Search className="-translate-y-1/2 pointer-events-none absolute top-1/2 inset-s-3 size-4 text-muted-foreground" />
              <Input
                variant="md"
                type="search"
                className="ps-9"
                placeholder={t("inbox.search")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label={t("inbox.searchLabel")}
              />
            </div>
            <NativeSelect className="w-full lg:w-auto" value={params.get("rating") ?? ""} onChange={(e) => update({ rating: e.target.value })} aria-label={t("inbox.rating")}>
              <option value="">{t("inbox.allRatings")}</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {"★".repeat(n)} {n}/5
                </option>
              ))}
            </NativeSelect>
            <NativeSelect className="w-full lg:w-auto" value={params.get("assigned") ?? ""} onChange={(e) => update({ assigned: e.target.value })} aria-label={t("inbox.assignee")}>
              <option value="">{t("inbox.allAssignees")}</option>
              <option value="me">{t("inbox.me")}</option>
              <option value="none">{t("inbox.unassigned")}</option>
              {users.data?.items.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </NativeSelect>
            <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground text-sm sm:col-span-2">
              <span className="shrink-0">{t("common.from")}</span>
              <Input variant="md" type="date" className="min-w-0 flex-1 lg:w-auto lg:flex-none" aria-label={t("common.from")} value={params.get("from") ?? ""} onChange={(e) => update({ from: e.target.value })} />
              <span className="shrink-0">{t("common.to")}</span>
              <Input variant="md" type="date" className="min-w-0 flex-1 lg:w-auto lg:flex-none" aria-label={t("common.to")} value={params.get("to") ?? ""} onChange={(e) => update({ to: e.target.value })} />
            </div>
            {activeFilters > 0 && (
              <Button variant="ghost" className="justify-self-start" onClick={() => update(Object.fromEntries(FILTER_KEYS.map((k) => [k, ""])))}>
                <X />
                {t("inbox.clearFilters", { n: activeFilters })}
              </Button>
            )}
          </div>
        </CardHeader>

        <ErrorText error={reviews.error} />

        <CardTable className="hidden min-w-0 lg:grid">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-5">{t("inbox.colReview")}</TableHead>
                <TableHead className="w-52">{t("inbox.colStatus")}</TableHead>
                <TableHead className="w-48">{t("inbox.colAssignee")}</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {reviews.isPending && <LoadingRows />}
              {reviews.data?.items.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={4}>
                    <EmptyState filtered={activeFilters > 0 || status !== "open"} />
                  </TableCell>
                </TableRow>
              )}
              {reviews.data?.items.map((r) => <ReviewRow key={r.id} r={r} />)}
            </TableBody>
          </Table>
        </CardTable>

        <div className="divide-y lg:hidden">
          {reviews.isPending && <div className="space-y-3 p-4"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}
          {reviews.data?.items.length === 0 && <EmptyState filtered={activeFilters > 0 || status !== "open"} />}
          {reviews.data?.items.map((r) => (
            <Link key={r.id} to={`/avis/${r.id}`} className="block space-y-2 p-4 transition-colors hover:bg-muted/50">
              <div className="flex items-center justify-between gap-2">
                <Stars rating={r.rating} />
                <StatusBadge status={r.status} />
              </div>
              <ReviewSummary r={r} />
              <Waiting r={r} />
              {r.assigned_name && (
                <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
                  <span className="grid size-5 place-items-center rounded-full bg-primary/10 font-semibold text-[0.5625rem] text-primary">{initials(r.assigned_name)}</span>
                  {r.assigned_name}
                </p>
              )}
            </Link>
          ))}
        </div>

        {reviews.data && reviews.data.items.length > 0 && (
          <div className="border-t px-5 py-3 text-muted-foreground text-xs">
            {t("inbox.shown", { n: reviews.data.items.length })}
          </div>
        )}
      </Card>
    </div>
  );
}

function ReviewSummary({ r, link = false }: { r: ReviewListItem; link?: boolean }) {
  const author = r.reviewer_name ?? (r.has_content ? t("common.anonymous") : t("inbox.authorUnavailable"));
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex min-w-0 items-center gap-2 text-xs">
        {link ? (
          <Link
            to={`/avis/${r.id}`}
            aria-label={t("inbox.openReview", { name: author })}
            className="truncate rounded-sm font-semibold text-foreground text-sm hover:underline focus-visible:outline-2 focus-visible:outline-primary"
            dir="auto"
          >
            {author}
          </Link>
        ) : (
          <span className="truncate font-semibold text-foreground text-sm" dir="auto">
            {author}
          </span>
        )}
        <span className="shrink-0 text-muted-foreground">· {formatDate(r.review_date)}</span>
        {r.has_google_reply && r.status !== "replied" && (
          <Badge variant="secondary" size="xs">{t("inbox.googleReply")}</Badge>
        )}
        {r.removed_from_google_at && <Badge variant="destructive" size="xs">{t("inbox.removed")}</Badge>}
      </div>
      {!r.has_content ? (
        <p className="text-muted-foreground text-sm italic">
          {r.removed_from_google_at ? t("inbox.removedText") : t("inbox.expiredText")}
        </p>
      ) : r.comment ? (
        <p className="line-clamp-2 whitespace-normal text-sm leading-relaxed" dir="auto">
          {r.comment}
        </p>
      ) : (
        <p className="flex items-center gap-1.5 text-muted-foreground text-sm italic">
          <MessageSquareOff className="size-3.5" /> {t("inbox.noComment")}
        </p>
      )}
    </div>
  );
}

const OPEN: Status[] = ["new", "assigned", "pending_validation"];
const LATE_HOURS = 48;

function Waiting({ r }: { r: ReviewListItem }) {
  if (!OPEN.includes(r.status) || !r.review_date) return null;
  const hours = Math.max(0, Math.floor((Date.now() - new Date(r.review_date).getTime()) / 3_600_000));
  const late = hours > LATE_HOURS;
  const label = hours < 48 ? t("inbox.waitingHours", { n: hours }) : t("inbox.waitingDays", { n: Math.floor(hours / 24) });
  return (
    <p className={cn("flex flex-wrap items-center gap-1.5 text-xs", late ? "text-foreground" : "text-muted-foreground")}>
      <Clock className="size-3.5 shrink-0" aria-hidden />
      <span>{label}</span>
      {late && (
        <span title={t("inbox.lateHint")} className="rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 font-medium text-[0.6875rem] text-amber-800 leading-4 dark:text-amber-300">
          {t("inbox.late")}
        </span>
      )}
    </p>
  );
}

function ReviewRow({ r }: { r: ReviewListItem }) {
  const navigate = useNavigate();
  const urgent = r.status === "new";
  return (
    <TableRow
      className="group/row cursor-pointer"
      onClick={(e) => {

        if ((e.target as HTMLElement).closest("a")) return;
        navigate(`/avis/${r.id}`);
      }}
    >
      <TableCell className="relative py-3.5 ps-5 whitespace-normal">
        {urgent && <span aria-hidden className="absolute inset-y-2 inset-s-0 w-0.5 rounded-full bg-info" />}
        <div className="flex items-start gap-4">
          <div className="w-24 shrink-0 pt-0.5">
            <Stars rating={r.rating} />
          </div>
          <div className="min-w-0 space-y-1.5">
            <ReviewSummary r={r} link />
            <Waiting r={r} />
          </div>
        </div>
      </TableCell>
      <TableCell className="align-top pt-4">
        <StatusBadge status={r.status} />
      </TableCell>
      <TableCell className="align-top pt-3.5">
        {r.assigned_name ? (
          <span className="flex items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-[0.625rem] text-primary">
              {initials(r.assigned_name)}
            </span>
            <span className="truncate text-sm">{r.assigned_name}</span>
          </span>
        ) : (
          <span className="text-muted-foreground text-sm">—</span>
        )}
      </TableCell>
      <TableCell className="align-top pt-4">
        <ChevronRight className="size-4 text-muted-foreground/50 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-foreground rtl:rotate-180 rtl:group-hover/row:-translate-x-0.5" />
      </TableCell>
    </TableRow>
  );
}

function LoadingRows() {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <TableRow key={i} className="hover:bg-transparent">
          <TableCell className="py-4 ps-5" colSpan={4}>
            <div className="flex gap-4">
              <Skeleton className="h-4 w-24" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-full max-w-xl" />
              </div>
            </div>
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

function EmptyState({ filtered }: { filtered: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
        {filtered ? <Search className="size-5" /> : <Hourglass className="size-5" />}
      </span>
      <p className="font-medium">{filtered ? t("inbox.emptyFilteredTitle") : t("inbox.emptyTitle")}</p>
      <p className="max-w-sm text-muted-foreground text-sm">
        {filtered ? t("inbox.emptyFilteredText") : t("inbox.emptyText")}
      </p>
    </div>
  );
}

export type { Status };
