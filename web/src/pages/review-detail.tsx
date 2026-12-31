import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  CornerDownRight,
  FileText,
  Lock,
  MessageSquareOff,
  Send,
  ShieldCheck,
  StickyNote,
  Undo2,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { initials } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/page-header";
import { ReferralPanel } from "@/components/referral-panel";
import { ErrorText, Stars, StatusBadge } from "@/components/review-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardHeading, CardTitle, CardDescription } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api, type ReviewDetail, type Status, type Template } from "@/lib/api";
import { type Key, t } from "@/lib/i18n";
import { actionLabel, can, formatDate, formatDateTime } from "@/lib/labels";
import { useUser } from "@/lib/session";
import { cn } from "@/lib/utils";

const MAX_BYTES = 4096;
const byteLength = (s: string) => new TextEncoder().encode(s).length;

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : t("common.error"));

export function ReviewDetailPage() {
  const id = Number(useParams().id);
  const user = useUser();
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ["review", id], queryFn: () => api.get<ReviewDetail>(`/api/reviews/${id}`) });
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["review", id] });
    void qc.invalidateQueries({ queryKey: ["reviews"] });
  };
  const action = useMutation({
    mutationFn: ({ path }: { path: string; success: string }) => api.post(`/api/reviews/${id}/${path}`),
    onSuccess: (_d, v) => {
      toast.success(v.success);
      setUnpublishOpen(false);
      setCloseOpen(false);
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (detail.isPending) return <DetailSkeleton />;
  if (detail.error) return <div className="p-6"><ErrorText error={detail.error} /></div>;
  const d = detail.data;
  const r = d.review;

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <PageHeader
        title={r.reviewer_name ? t("detail.titleWithName", { name: r.reviewer_name }) : t("detail.titleGoogle")}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link to="/avis" className="inline-flex items-center gap-1 transition-colors hover:text-foreground">
              <ArrowLeft className="size-3.5 rtl:rotate-180" /> {t("nav.inbox")}
            </Link>
            <span aria-hidden>·</span>
            <span>{t("detail.publishedOn", { date: formatDate(r.review_date) })}</span>
          </span>
        }
      >
        {can(user.role, "validator") && (r.status === "closed" || r.status === "replied") && (
          <Button variant="outline" onClick={() => action.mutate({ path: "reopen", success: t("detail.reopened") })}>
            <Undo2 /> {t("detail.reopen")}
          </Button>
        )}

        {can(user.role, "validator") && r.status === "replied" && (
          <Button variant="outline" onClick={() => action.mutate({ path: "close", success: t("detail.closedToast") })}>
            <CheckCheck /> {t("detail.close")}
          </Button>
        )}
        {can(user.role, "admin") && r.status === "replied" && (
          <Button variant="destructive" onClick={() => setUnpublishOpen(true)}>
            {t("detail.unpublish")}
          </Button>
        )}
      </PageHeader>

      <WorkflowStepper status={r.status} />

      <NextStep d={d} onChanged={refresh} />

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <ReviewCard d={d} />
          <ReplyCard d={d} onChanged={refresh} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <AssignCard d={d} onChanged={refresh} />
          <Card>
            <CardHeader><CardTitle>{t("referral.title")}</CardTitle></CardHeader>
            <CardContent><ReferralPanel reviewId={d.review.id} /></CardContent>
          </Card>
          <NotesCard d={d} onChanged={refresh} />
          <HistoryCard d={d} />
          {can(user.role, "validator") && (r.status === "new" || r.status === "assigned") && (
            <Card>
              <CardHeader><CardTitle>{t("detail.otherActions")}</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <p className="text-muted-foreground text-sm">{t("detail.closeNoReplyHint")}</p>
                <Button variant="ghost" className="-ms-2.5 text-destructive hover:text-destructive" onClick={() => setCloseOpen(true)}>
                  <CheckCheck /> {t("detail.closeNoReply")}
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={closeOpen}
        onOpenChange={setCloseOpen}
        title={t("detail.closeNoReplyTitle")}
        description={t("detail.closeNoReplyText")}
        confirmLabel={t("detail.closeNoReply")}
        destructive
        pending={action.isPending}
        onConfirm={() => action.mutate({ path: "close", success: t("detail.closedToast") })}
      />

      <ConfirmDialog
        open={unpublishOpen}
        onOpenChange={setUnpublishOpen}
        title={t("detail.unpublishTitle")}
        description={t("detail.unpublishText")}
        confirmLabel={t("detail.unpublishConfirm")}
        destructive
        pending={action.isPending}
        onConfirm={() => action.mutate({ path: "unpublish", success: t("detail.unpublished") })}
      />
    </div>
  );
}

function NextStep({ d, onChanged }: { d: ReviewDetail; onChanged: () => void }) {
  const user = useUser();
  const r = d.review;
  const assign = useMutation({
    mutationFn: () => api.post(`/api/reviews/${r.id}/assign`, { userId: user.id }),
    onSuccess: () => {
      toast.success(t("assign.updated"));
      onChanged();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (r.removed_from_google_at) return null;

  let text: string | null = null;
  let action: ReactNode = null;
  if (r.status === "new") {
    if (can(user.role, "writer")) {
      text = t("next.assign");
      action = (
        <Button onClick={() => assign.mutate()} disabled={assign.isPending}>
          {t("assign.me")}
        </Button>
      );
    } else text = t("next.waitAssign");
  } else if (r.status === "assigned") {
    text = r.assigned_to === user.id || !r.assigned_name ? t("next.write") : t("next.writeOther", { name: r.assigned_name });
    if (can(user.role, "writer")) {
      action = (
        <Button variant="outline" onClick={() => document.getElementById("reply-body")?.focus()}>
          {t("next.goToReply")} <ArrowRight className="rtl:rotate-180" />
        </Button>
      );
    }
  } else if (r.status === "pending_validation") {
    const selfBlocked = !d.allowSelfValidation && d.draft?.written_by === user.id;
    text = can(user.role, "validator") ? (selfBlocked ? t("next.selfBlocked") : t("next.validate")) : t("next.waitValidator");
  }
  if (!text) return null;

  return (
    <section
      aria-label={t("next.title")}
      className="flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-sm">
        <span className="font-semibold text-primary">{t("next.title")} · </span>
        {text}
      </p>
      {action && <div className="shrink-0">{action}</div>}
    </section>
  );
}

const STEPS: { status: Status; label: Key; hint: Key }[] = [
  { status: "new", label: "detail.step.new", hint: "detail.step.newHint" },
  { status: "assigned", label: "detail.step.assigned", hint: "detail.step.assignedHint" },
  { status: "pending_validation", label: "detail.step.pending", hint: "detail.step.pendingHint" },
  { status: "replied", label: "detail.step.replied", hint: "detail.step.repliedHint" },
];

function WorkflowStepper({ status }: { status: Status }) {
  if (status === "closed") {
    return (
      <div className="flex items-center gap-3 rounded-xl border bg-card px-5 py-3.5 text-sm">
        <span className="grid size-7 place-items-center rounded-full bg-muted text-muted-foreground"><Lock className="size-3.5" /></span>
        <span><strong>{t("detail.closedTitle")}</strong> <span className="text-muted-foreground">{t("detail.closedText")}</span></span>
      </div>
    );
  }
  const current = STEPS.findIndex((s) => s.status === status);
  return (
    <ol className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border xl:grid-cols-4" aria-label={t("detail.progress")}>
      {STEPS.map((step, i) => {
        const done = i < current || (status === "replied" && i === current);
        const active = i === current && status !== "replied";
        return (
          <li key={step.status} className={cn("flex items-center gap-3 bg-card px-4 py-3", active && "shadow-[inset_0_-2px_0_var(--primary)]")} aria-current={active ? "step" : undefined}>
            <span
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full border font-semibold text-xs tabular-nums transition-colors",
                done && "border-primary bg-primary text-primary-foreground",
                active && "border-primary text-primary ring-4 ring-primary/15",
                !done && !active && "text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className="grid min-w-0 leading-tight">
              <span className={cn("truncate font-medium text-sm", !done && !active && "text-muted-foreground")}>{t(step.label)}</span>
              <span className="truncate text-muted-foreground text-xs">{t(step.hint)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function ReviewCard({ d }: { d: ReviewDetail }) {
  const r = d.review;
  const name = r.reviewer_name ?? t("common.anonymous");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("detail.reviewCard")}</CardTitle>
        <span className="text-muted-foreground text-xs">{t("detail.fetchedOn", { date: formatDateTime(r.fetched_at) })}</span>
      </CardHeader>
      <CardContent className="space-y-5">
        {r.removed_from_google_at && (
          <Notice tone="destructive" icon={AlertTriangle}>
            {t("detail.removedOn", { date: formatDate(r.removed_from_google_at) })}
          </Notice>
        )}
        {!r.has_content && !r.removed_from_google_at && (
          <Notice tone="muted" icon={FileText}>
            {t("detail.contentExpired")}
          </Notice>
        )}
        {r.has_content && (
          <div className="flex gap-3.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sky-500/10 font-semibold text-sky-700 text-sm dark:text-sky-300" aria-hidden>
              {initials(name)}
            </span>
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold" dir="auto">{name}</span>
                <Stars rating={r.rating} />
                <span className="text-muted-foreground text-xs">{formatDateTime(r.review_date)}</span>
              </div>
              {r.comment ? (
                <p className="whitespace-pre-wrap text-[0.9375rem] leading-relaxed" dir="auto">{r.comment}</p>
              ) : (
                <p className="flex items-center gap-1.5 text-muted-foreground text-sm italic">
                  <MessageSquareOff className="size-4" /> {t("detail.noComment")}
                </p>
              )}
            </div>
          </div>
        )}
        {r.google_reply_body && (
          <div className="ms-6 flex gap-3 rounded-xl border bg-tint-soft p-4">
            <CornerDownRight className="mt-0.5 size-4 shrink-0 text-section-header-foreground rtl:-scale-x-100" />
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-section-header-foreground">{t("detail.ourReply")}</span>
                <span className="text-muted-foreground">{formatDateTime(r.google_reply_updated_at)}</span>
                {r.google_reply_state === "PENDING" && <Badge variant="warning" size="xs">{t("detail.replyPending")}</Badge>}
                {r.google_reply_state === "REJECTED" && <Badge variant="destructive" size="xs">{t("detail.replyRejected")}</Badge>}
              </div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed" dir="auto">{r.google_reply_body}</p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Notice({ tone, icon: Icon, children }: { tone: "destructive" | "warning" | "muted" | "primary"; icon: React.ElementType; children: ReactNode }) {
  const tones = {
    destructive: "border-destructive/25 bg-destructive/8 text-destructive",
    warning: "border-amber-400/40 bg-amber-500/8 text-amber-800 dark:text-amber-300",
    muted: "border-border bg-muted/50 text-muted-foreground",
    primary: "border-primary/25 bg-primary/5 text-foreground",
  };
  return (
    <div className={cn("flex gap-2.5 rounded-lg border p-3 text-sm", tones[tone])}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function ReplyCard({ d, onChanged }: { d: ReviewDetail; onChanged: () => void }) {
  const user = useUser();
  const r = d.review;
  const editable = can(user.role, "writer") && (r.status === "new" || r.status === "assigned") && !r.removed_from_google_at;
  const [body, setBody] = useState(d.draft?.body ?? "");
  const [warnings, setWarnings] = useState<string[]>(d.draftWarnings);
  const [pendingTemplate, setPendingTemplate] = useState<Template | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");

  const storeKey = `reply-unsaved-${r.id}`;
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const saved = d.draft?.body ?? "";
    const kept = editable ? sessionStorage.getItem(storeKey) : null;
    if (kept !== null && kept.trim() && kept.trim() !== saved.trim()) {
      setBody(kept);
      setRestored(true);
    } else {
      setBody(saved);
      setRestored(false);
      sessionStorage.removeItem(storeKey);
    }
    setWarnings(d.draftWarnings);

  }, [d.draft?.id, d.draft?.updated_at, d.draft?.body, d.draftWarnings]);

  const templates = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.get<{ items: Template[] }>("/api/templates"),
    enabled: editable,
  });

  const save = useMutation({
    mutationFn: () => api.put<{ id: number; warnings: string[] }>(`/api/reviews/${r.id}/draft`, { body }),
    onSuccess: (res) => {
      setWarnings(res.warnings);
      setRestored(false);
      sessionStorage.removeItem(`reply-unsaved-${r.id}`);
      toast.success(t("reply.draftSaved"));
      onChanged();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const submit = useMutation({
    mutationFn: () => api.post(`/api/reviews/${r.id}/submit`),
    onSuccess: () => {
      toast.success(t("reply.submitted"));
      onChanged();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const approve = useMutation({
    mutationFn: () => api.post(`/api/reviews/${r.id}/approve`, { privacyConfirmed: confirmed }),
    onSuccess: () => {
      setPublishOpen(false);
      setConfirmed(false);
      toast.success(t("reply.published"));
      onChanged();
    },
  });
  const reject = useMutation({
    mutationFn: () => api.post(`/api/reviews/${r.id}/reject`, { reason }),
    onSuccess: () => {
      setRejectOpen(false);
      setReason("");
      toast.success(t("reply.sentBack"));
      onChanged();
    },
  });

  const bytes = byteLength(body);
  const dirty = body.trim() !== (d.draft?.body ?? "");

  useEffect(() => {
    if (!editable) return;
    if (dirty && body.trim()) sessionStorage.setItem(storeKey, body);
    else sessionStorage.removeItem(storeKey);
  }, [body, dirty, editable, storeKey]);

  useEffect(() => {
    if (!editable || !dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [editable, dirty]);

  const hasContact = body.includes("[CONTACT]");
  const canSend = r.status === "assigned" && !!body.trim() && !hasContact && bytes <= MAX_BYTES && !save.isPending && !submit.isPending;
  const sendBlockedReason =
    r.status === "new" ? t("reply.assignFirst") : hasContact ? t("reply.removeContact") : null;

  async function sendForValidation() {
    if (dirty) {
      const res = await save.mutateAsync().catch(() => null);
      if (!res) return;
      if (res.warnings.length) {
        toast.warning(t("reply.reviewWarnings"));
        return;
      }
    }
    submit.mutate();
  }
  const published = d.replies.filter((p) => p.published_at);
  const selfBlocked = !d.allowSelfValidation && d.draft?.written_by === user.id;

  function applyTemplate(t: Template) {
    if (body.trim() && body.trim() !== t.body) setPendingTemplate(t);
    else setBody(t.body);
  }

  return (
    <Card>
      <CardHeader>
        <CardHeading>
          <CardTitle>{t("reply.title")}</CardTitle>
          <CardDescription>
            {editable ? t("reply.descEditable") : r.status === "pending_validation" ? t("reply.descPending") : t("reply.descHistory")}
          </CardDescription>
        </CardHeading>
        {d.draft?.submitted_at && r.status === "pending_validation" && (
          <Badge variant="warning" size="sm">{t("reply.sentOn", { date: formatDateTime(d.draft.submitted_at) })}</Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {editable && (
          <>
            {templates.data && templates.data.items.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="me-1 text-muted-foreground text-xs">{t("reply.fromTemplate")}</span>
                {templates.data.items.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyTemplate(t)}
                    dir="auto"
                    className="h-7 rounded-full border bg-card px-3 text-xs transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                  >
                    {t.title}
                  </button>
                ))}
              </div>
            )}
            {restored && (
              <Notice tone="primary" icon={FileText}>
                <span>{t("reply.restored")} </span>
                <button
                  type="button"
                  className="font-medium text-primary underline-offset-4 hover:underline"
                  onClick={() => {
                    setBody(d.draft?.body ?? "");
                    setRestored(false);
                  }}
                >
                  {t("reply.discardRestored")}
                </button>
              </Notice>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="reply-body" className="sr-only">{t("reply.title")}</Label>
              <Textarea
                id="reply-body"
                rows={8}
                dir="auto"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={t("reply.placeholder")}
                aria-invalid={bytes > MAX_BYTES || undefined}
                className="leading-relaxed"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">
                  {d.draft ? t("reply.draftBy", { name: d.draft.written_by_name, date: formatDateTime(d.draft.updated_at) }) : t("reply.notSaved")}
                  {dirty && d.draft && <span className="ms-2 font-medium text-amber-700 dark:text-amber-400">{t("reply.unsaved")}</span>}
                  {dirty && d.draft && <span className="ms-2">{t("reply.checkAgain")}</span>}
                </span>
                <ByteMeter bytes={bytes} />
              </div>
            </div>
            {body.includes("[CONTACT]") && (
              <Notice tone="warning" icon={AlertTriangle}>
                {t("reply.contactBefore")} <code className="rounded bg-amber-500/15 px-1">[CONTACT]</code> {t("reply.contactAfter")}
              </Notice>
            )}
            <PrivacyWarnings warnings={dirty ? [] : warnings} />
            <div className="flex flex-wrap items-center gap-2 border-t pt-4">
              <Button disabled={!canSend} onClick={() => void sendForValidation()}>
                <Send className="rtl:-scale-x-100" /> {submit.isPending ? t("common.wait") : t("reply.submit")}
              </Button>
              <Button variant="outline" disabled={!body.trim() || !dirty || bytes > MAX_BYTES || save.isPending} onClick={() => save.mutate()}>
                {save.isPending ? t("reply.saving") : t("reply.saveDraft")}
              </Button>
              {sendBlockedReason && <span className="text-muted-foreground text-xs">{sendBlockedReason}</span>}
            </div>
          </>
        )}

        {r.status === "pending_validation" && d.draft && (
          <>
            <div className="rounded-xl border bg-muted/30 p-4">
              <p className="whitespace-pre-wrap text-sm leading-relaxed" dir="auto">{d.draft.body}</p>
              <p className="mt-3 flex items-center gap-1.5 text-muted-foreground text-xs">
                <span className="grid size-5 place-items-center rounded-full bg-primary/10 font-semibold text-[0.5625rem] text-primary">{initials(d.draft.written_by_name)}</span>
                {t("reply.writtenBy", { name: d.draft.written_by_name })}
              </p>
            </div>
            <PrivacyWarnings warnings={d.draftWarnings} />
            {can(user.role, "validator") ? (
              <>
                {selfBlocked && (
                  <Notice tone="warning" icon={AlertTriangle}>{t("reply.selfBlocked")}</Notice>
                )}
                <div className="flex flex-wrap gap-2 border-t pt-4">
                  <Button disabled={selfBlocked} onClick={() => setPublishOpen(true)}>
                    <ShieldCheck /> {t("reply.approve")}
                  </Button>
                  <Button variant="outline" onClick={() => setRejectOpen(true)}>
                    <Undo2 /> {t("reply.sendBack")}
                  </Button>
                </div>
              </>
            ) : (
              <Notice tone="muted" icon={ShieldCheck}>{t("reply.needsValidator")}</Notice>
            )}
          </>
        )}

        {!editable && r.status !== "pending_validation" && published.length === 0 && (
          <p className="text-muted-foreground text-sm">{t("reply.none")}</p>
        )}

        {published.length > 0 && (
          <div className="space-y-2">
            <p className="font-medium text-section-header-foreground text-xs">{t("reply.publishedFromPlatform")}</p>
            {published.map((p) => (
              <div key={p.id} className={cn("rounded-xl border p-4", p.unpublished_at && "opacity-60")}>
                <p className="whitespace-pre-wrap text-sm leading-relaxed" dir="auto">{p.body}</p>
                <p className="mt-2 text-muted-foreground text-xs">
                  {t("reply.publishedLine", { writer: p.written_by_name, validator: p.validated_by_name ?? "—", date: formatDateTime(p.published_at) })}
                  {p.unpublished_at && t("reply.withdrawnOn", { date: formatDateTime(p.unpublished_at) })}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={pendingTemplate !== null}
        onOpenChange={(o) => !o && setPendingTemplate(null)}
        title={t("reply.replaceTitle")}
        description={t("reply.replaceText", { title: pendingTemplate?.title ?? "" })}
        confirmLabel={t("reply.replace")}
        onConfirm={() => {
          if (pendingTemplate) setBody(pendingTemplate.body);
          setPendingTemplate(null);
        }}
      />

      <ConfirmDialog
        open={publishOpen}
        onOpenChange={(o) => {
          setPublishOpen(o);
          if (!o) {
            setConfirmed(false);
            approve.reset();
          }
        }}
        title={t("reply.publishTitle")}
        description={t("reply.publishText")}
        confirmLabel={t("reply.publishConfirm")}
        pending={approve.isPending}
        disabled={!confirmed}
        onConfirm={() => approve.mutate()}
      >
        <Notice tone="primary" icon={ShieldCheck}>
          <strong>{t("reply.reminder")}</strong> {t("reply.privacyReminder")}
        </Notice>
        <div className="max-h-48 overflow-y-auto rounded-lg border bg-muted/30 p-3">
          <p className="whitespace-pre-wrap text-sm leading-relaxed" dir="auto">{d.draft?.body}</p>
        </div>
        <PrivacyWarnings warnings={d.draftWarnings} />
        <label className="flex cursor-pointer items-start gap-2.5 text-sm">
          <Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
          <span>{t("reply.confirmCheck")}</span>
        </label>
        <ErrorText error={approve.error} />
      </ConfirmDialog>

      <ConfirmDialog
        open={rejectOpen}
        onOpenChange={(o) => {
          setRejectOpen(o);
          if (!o) reject.reset();
        }}
        title={t("reply.rejectTitle")}
        description={t("reply.rejectText")}
        confirmLabel={t("reply.rejectConfirm")}
        pending={reject.isPending}
        disabled={!reason.trim()}
        onConfirm={() => reject.mutate()}
      >
        <div className="space-y-2">
          <Label htmlFor="reason">{t("reply.rejectLabel")}</Label>
          <Textarea id="reason" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("reply.rejectPlaceholder")} />
        </div>
        <ErrorText error={reject.error} />
      </ConfirmDialog>
    </Card>
  );
}

function ByteMeter({ bytes }: { bytes: number }) {
  const pct = Math.min(100, (bytes / MAX_BYTES) * 100);
  const over = bytes > MAX_BYTES;
  return (
    <span className="flex items-center gap-2" title={t("reply.bytesHint")}>
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
        <span className={cn("block h-full rounded-full transition-all", over ? "bg-destructive" : pct > 85 ? "bg-amber-500" : "bg-primary")} style={{ width: `${pct}%` }} />
      </span>
      <span className={cn("tabular-nums", over ? "font-medium text-destructive" : "text-muted-foreground")}>
        {bytes} / {MAX_BYTES}
      </span>
    </span>
  );
}

function PrivacyWarnings({ warnings }: { warnings: string[] }) {
  if (!warnings.length) return null;
  return (
    <Notice tone="warning" icon={AlertTriangle}>
      <p className="font-medium">{t("reply.warningsTitle")}</p>
      <ul className="mt-1 list-disc ps-5 opacity-90">
        {warnings.map((w) => <li key={w}>{w}</li>)}
      </ul>
    </Notice>
  );
}

function AssignCard({ d, onChanged }: { d: ReviewDetail; onChanged: () => void }) {
  const user = useUser();
  const r = d.review;
  const canAssign = can(user.role, "writer") && (r.status === "new" || r.status === "assigned" || r.status === "pending_validation");
  const users = useQuery({
    queryKey: ["assignable"],
    queryFn: () => api.get<{ items: { id: number; name: string }[] }>("/api/users/assignable"),
    enabled: canAssign,
  });
  const assign = useMutation({
    mutationFn: (userId: number | null) => api.post(`/api/reviews/${r.id}/assign`, { userId }),
    onSuccess: (_d, userId) => {
      toast.success(userId ? t("assign.updated") : t("assign.removed"));
      onChanged();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Card>
      <CardHeader><CardTitle>{t("assign.title")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2.5">
          {r.assigned_name ? (
            <>
              <span className="grid size-9 place-items-center rounded-full bg-primary/10 font-semibold text-primary text-xs">{initials(r.assigned_name)}</span>
              <span className="grid leading-tight">
                <span className="font-medium text-sm">{r.assigned_name}</span>
                <span className="text-muted-foreground text-xs">{r.assigned_to === user.id ? t("assign.you") : t("assign.role")}</span>
              </span>
            </>
          ) : (
            <span className="text-muted-foreground text-sm">{t("assign.nobody")}</span>
          )}
        </div>
        {canAssign && (
          <div className="flex flex-col gap-2">
            <NativeSelect
              className="w-full"
              value={r.assigned_to ?? ""}
              onChange={(e) => assign.mutate(e.target.value ? Number(e.target.value) : null)}
              disabled={assign.isPending}
              aria-label={t("assign.change")}
            >
              <option value="" disabled={r.status === "pending_validation"}>{t("assign.none")}</option>
              {users.data?.items.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </NativeSelect>
            {r.assigned_to !== user.id && (
              <Button variant="outline" onClick={() => assign.mutate(user.id)} disabled={assign.isPending}>
                {t("assign.me")}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function NotesCard({ d, onChanged }: { d: ReviewDetail; onChanged: () => void }) {
  const user = useUser();
  const [body, setBody] = useState("");
  const add = useMutation({
    mutationFn: () => api.post(`/api/reviews/${d.review.id}/notes`, { body }),
    onSuccess: () => {
      setBody("");
      onChanged();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("notes.title")}</CardTitle>
        <Badge variant="soft" size="sm">{d.notes.length}</Badge>
      </CardHeader>
      <CardContent className="space-y-3">
        {d.notes.length === 0 && (
          <p className="flex items-center gap-2 text-muted-foreground text-sm"><StickyNote className="size-4" /> {t("notes.empty")}</p>
        )}
        {d.notes.map((n) => (
          <div key={n.id} className="rounded-lg border-s-2 border-primary/40 bg-muted/40 px-3 py-2">
            <p className="whitespace-pre-wrap text-sm" dir="auto">{n.body}</p>
            <p className="mt-1 text-muted-foreground text-xs"><bdi>{n.author_name}</bdi> · {formatDateTime(n.created_at)}</p>
          </div>
        ))}
        {can(user.role, "writer") && (
          <div className="space-y-2">
            <Textarea
              rows={2}
              variant="sm"
              dir="auto"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && body.trim() && add.mutate()}
              placeholder={t("notes.placeholder")}
            />
            <Button size="sm" variant="outline" disabled={!body.trim() || add.isPending} onClick={() => add.mutate()}>
              {t("notes.add")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const ACTION_DOT: Record<string, string> = {
  reply_published: "bg-success",
  reply_rejected: "bg-destructive",
  publish_failed: "bg-destructive",
  reply_unpublished: "bg-destructive",
  submitted_for_validation: "bg-amber-500",
  review_received: "bg-info",
  review_removed_from_google: "bg-destructive",
};

function HistoryCard({ d }: { d: ReviewDetail }) {
  return (
    <Card>
      <CardHeader><CardTitle>{t("history.title")}</CardTitle></CardHeader>
      <CardContent>
        <ol className="relative space-y-4 before:absolute before:inset-y-1 before:inset-s-[5px] before:w-px before:bg-border">
          {d.activity.map((a) => (
            <li key={a.id} className="relative flex gap-3 text-sm">
              <span className={cn("relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 border-card", ACTION_DOT[a.action] ?? "bg-primary/60")} />
              <span className="grid leading-snug">
                <span className="font-medium">{actionLabel(a.action)}</span>
                <span className="text-muted-foreground text-xs"><bdi>{a.user_name ?? t("common.system")}</bdi> · {formatDateTime(a.created_at)}</span>
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-14 w-full" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Skeleton className="h-48" />
          <Skeleton className="h-64" />
        </div>
        <div className="space-y-6">
          <Skeleton className="h-32" />
          <Skeleton className="h-40" />
        </div>
      </div>
    </div>
  );
}
