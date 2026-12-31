import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Eye, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { formatDateTime } from "@/lib/labels";
import { useUser } from "@/lib/session";

export interface Department {
  id: number;
  name: string;
  emails: string[];
  active: boolean;
}

interface Referral {
  id: number;
  status: "sent" | "answered" | "cancelled";
  note: string | null;
  sent_at: string;
  first_viewed_at: string | null;
  answer: string | null;
  answer_recorded_at: string | null;
  department_name: string;
  sent_by_name: string;
  answer_recorded_by_name: string | null;
  expired: boolean;
}

const LINK_DAYS = 14;

export function useDepartments() {
  return useQuery({ queryKey: ["departments"], queryFn: () => api.get<{ items: Department[] }>("/api/departments") });
}

function StatusTag({ r }: { r: Referral }) {
  if (r.status === "answered") return <Badge variant="success" size="sm">{t("referral.statusAnswered")}</Badge>;
  if (r.status === "cancelled") return <Badge variant="secondary" size="sm">{t("referral.statusCancelled")}</Badge>;
  if (r.expired) return <Badge variant="secondary" size="sm">{t("referral.statusExpired")}</Badge>;
  if (r.first_viewed_at) return <Badge variant="info" size="sm">{t("referral.statusViewed")}</Badge>;
  return <Badge variant="warning" size="sm">{t("referral.statusSent")}</Badge>;
}

function AnswerForm({ id, onDone }: { id: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const save = useMutation({
    mutationFn: () => api.post(`/api/referrals/${id}/answer`, { answer: text }),
    onSuccess: () => {
      toast.success(t("referral.answerSaved"));
      setOpen(false);
      setText("");
      onDone();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.error")),
  });
  if (!open) {
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {t("referral.recordAnswer")}
      </Button>
    );
  }
  return (
    <div className="w-full space-y-2">
      <Label htmlFor={`answer-${id}`}>{t("referral.answer")}</Label>
      <Textarea id={`answer-${id}`} rows={4} dir="auto" maxLength={5000} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={t("referral.answerPlaceholder")} />
      <div className="flex gap-2">
        <Button size="sm" disabled={!text.trim() || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? t("common.wait") : t("referral.saveAnswer")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  );
}

export function ReferralPanel({ reviewId, messageId, compact = false }: { reviewId?: number; messageId?: number; compact?: boolean }) {
  const me = useUser();
  const qc = useQueryClient();
  const key = ["referrals", reviewId ? `r${reviewId}` : `m${messageId}`];
  const list = useQuery({
    queryKey: key,
    queryFn: () => api.get<{ items: Referral[] }>(`/api/referrals?${reviewId ? `reviewId=${reviewId}` : `messageId=${messageId}`}`),
  });
  const departments = useDepartments();
  const active = departments.data?.items.filter((d) => d.active) ?? [];
  const [open, setOpen] = useState(false);
  const [departmentId, setDepartmentId] = useState("");
  const [note, setNote] = useState("");
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: key });
    if (reviewId) void qc.invalidateQueries({ queryKey: ["review", String(reviewId)] });
  };

  const send = useMutation({
    mutationFn: () =>
      api.post(reviewId ? `/api/reviews/${reviewId}/referrals` : `/api/patient-messages/${messageId}/referrals`, {
        departmentId: Number(departmentId),
        ...(note.trim() ? { note } : {}),
      }),
    onSuccess: () => {
      toast.success(t("referral.sent", { name: active.find((d) => d.id === Number(departmentId))?.name ?? "" }));
      setOpen(false);
      setDepartmentId("");
      setNote("");
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.error")),
  });
  const cancel = useMutation({
    mutationFn: (id: number) => api.post(`/api/referrals/${id}/cancel`),
    onSuccess: () => {
      toast.success(t("referral.cancelled"));
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.error")),
  });

  const items = list.data?.items ?? [];

  return (
    <div className="space-y-3">
      {!compact && items.length === 0 && list.data && <p className="text-muted-foreground text-sm">{t("referral.none")}</p>}

      {items.length > 0 && (
        <ul className="space-y-3">
          {items.map((r) => (
            <li key={r.id} className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-medium">
                  <Building2 className="size-4 text-muted-foreground" aria-hidden /> {r.department_name}
                </span>
                <StatusTag r={r} />
              </div>
              <p className="text-muted-foreground text-xs">{t("referral.sentBy", { name: r.sent_by_name, date: formatDateTime(r.sent_at) })}</p>
              {r.first_viewed_at && (
                <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
                  <Eye className="size-3.5" aria-hidden /> {t("referral.viewedAt", { date: formatDateTime(r.first_viewed_at) })}
                </p>
              )}
              {r.note && (
                <p className="text-xs">
                  <span className="text-muted-foreground">{t("referral.yourQuestion")} </span>
                  <span dir="auto">{r.note}</span>
                </p>
              )}
              {r.answer ? (
                <div className="space-y-1 rounded-md border-s-2 border-primary/60 bg-card px-3 py-2">
                  <p className="font-medium text-xs">{t("referral.answer")}</p>
                  <p className="whitespace-pre-wrap break-words" dir="auto">{r.answer}</p>
                  <p className="text-muted-foreground text-xs">{t("referral.answerBy", { name: r.answer_recorded_by_name ?? "—", date: formatDateTime(r.answer_recorded_at) })}</p>
                </div>
              ) : (
                r.status !== "cancelled" && (
                  <div className="flex flex-wrap items-start gap-2">
                    <AnswerForm id={r.id} onDone={refresh} />
                    {r.status === "sent" && !r.expired && (
                      <Button size="sm" variant="ghost" disabled={cancel.isPending} onClick={() => cancel.mutate(r.id)}>
                        {t("referral.cancel")}
                      </Button>
                    )}
                  </div>
                )
              )}
            </li>
          ))}
        </ul>
      )}

      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Send className="rtl:-scale-x-100" /> {t("referral.send")}
      </Button>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("referral.dialogTitle")}
        description={t("referral.dialogText", { n: LINK_DAYS, email: me.email })}
        confirmLabel={t("referral.sendButton")}
        pending={send.isPending}
        disabled={!departmentId}
        onConfirm={() => send.mutate()}
      >
        {departments.data && active.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("referral.noDepartments")}</p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ref-dep">{t("referral.department")}</Label>
              <NativeSelect id="ref-dep" className="w-full" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">{t("referral.choose")}</option>
                {active.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ref-note">{t("referral.note")}</Label>
              <Textarea id="ref-note" rows={3} dir="auto" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("referral.notePlaceholder")} />
              <p className="text-muted-foreground text-xs">{t("referral.noteHint")}</p>
            </div>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
