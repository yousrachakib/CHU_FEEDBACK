import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, Pencil } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { type Department, useDepartments } from "@/components/referral-panel";
import { ErrorText } from "@/components/review-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";

const splitEmails = (s: string) => s.split(/[,;\s]+/).map((e) => e.trim()).filter(Boolean);

function DepartmentRow({ d }: { d: Department }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(d.name);
  const [emails, setEmails] = useState(d.emails.join(", "));
  const save = useMutation({
    mutationFn: (patch: Record<string, unknown>) => api.patch(`/api/departments/${d.id}`, patch),
    onSuccess: () => {
      toast.success(t("services.saved"));
      setEditing(false);
      void qc.invalidateQueries({ queryKey: ["departments"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.error")),
  });

  if (editing) {
    return (
      <li className="space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
          <div className="space-y-1.5">
            <Label htmlFor={`dn-${d.id}`}>{t("services.name")}</Label>
            <Input id={`dn-${d.id}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} dir="auto" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`de-${d.id}`}>{t("services.emails")}</Label>
            <Textarea id={`de-${d.id}`} rows={2} dir="ltr" value={emails} onChange={(e) => setEmails(e.target.value)} />
          </div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" disabled={!name.trim() || !splitEmails(emails).length || save.isPending} onClick={() => save.mutate({ name, emails: splitEmails(emails) })}>
            {save.isPending ? t("common.wait") : t("common.save")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>{t("common.cancel")}</Button>
        </div>
      </li>
    );
  }

  return (
    <li className={d.active ? "flex flex-wrap items-center gap-3 p-4" : "flex flex-wrap items-center gap-3 p-4 opacity-60"}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <Building2 className="size-4" aria-hidden />
      </span>
      <span className="grid min-w-0 flex-1 leading-tight">
        <span className="flex items-center gap-2 font-medium">
          <span className="truncate" dir="auto">{d.name}</span>
          {!d.active && <Badge variant="secondary" size="sm">{t("services.inactive")}</Badge>}
        </span>
        <span className="break-words text-muted-foreground text-sm" dir="ltr">{d.emails.join(", ")}</span>
      </span>
      <span className="-ms-2 flex basis-full gap-1 ps-12 sm:basis-auto sm:ps-0">
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)} aria-label={`${t("common.edit")} ${d.name}`}>
          <Pencil /> {t("common.edit")}
        </Button>
        <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => save.mutate({ active: !d.active })}>
          {d.active ? t("services.deactivate") : t("services.reactivate")}
        </Button>
      </span>
    </li>
  );
}

export function ServicesPage() {
  const qc = useQueryClient();
  const list = useDepartments();
  const [name, setName] = useState("");
  const [emails, setEmails] = useState("");
  const create = useMutation({
    mutationFn: () => api.post("/api/departments", { name, emails: splitEmails(emails) }),
    onSuccess: () => {
      toast.success(t("services.added", { name }));
      setName("");
      setEmails("");
      void qc.invalidateQueries({ queryKey: ["departments"] });
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate();
  }

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <PageHeader title={t("services.title")} description={t("services.description")} />

      <Card>
        <CardHeader><CardTitle>{t("services.add")}</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid items-start gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]">
            <div className="space-y-1.5">
              <Label htmlFor="dep-name">{t("services.name")}</Label>
              <Input id="dep-name" required maxLength={120} dir="auto" placeholder={t("services.namePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dep-emails">{t("services.emails")}</Label>
              <Textarea id="dep-emails" required rows={1} dir="ltr" placeholder="radiologie@…, secretariat.radio@…" value={emails} onChange={(e) => setEmails(e.target.value)} />
              <p className="text-muted-foreground text-xs">{t("services.emailsHelp")}</p>
            </div>
            <Button type="submit" className="h-10 sm:mt-6" disabled={!name.trim() || !splitEmails(emails).length || create.isPending}>
              {create.isPending ? t("common.wait") : t("services.addButton")}
            </Button>
          </form>
          <div className="mt-2"><ErrorText error={create.error} /></div>
        </CardContent>
      </Card>

      <ErrorText error={list.error} />
      {list.isPending && <Skeleton className="h-40 rounded-xl" />}
      {list.data && list.data.items.length === 0 && (
        <p className="rounded-xl border border-dashed bg-card px-4 py-10 text-center text-muted-foreground text-sm">{t("services.empty")}</p>
      )}
      {list.data && list.data.items.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {list.data.items.map((d) => <DepartmentRow key={`${d.id}-${d.name}-${d.emails.join()}`} d={d} />)}
        </ul>
      )}
    </div>
  );
}
