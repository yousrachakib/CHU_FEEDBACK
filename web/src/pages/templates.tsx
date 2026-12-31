import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { ErrorText } from "@/components/review-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, type Template } from "@/lib/api";
import { can } from "@/lib/labels";
import { useUser } from "@/lib/session";
import { t } from "@/lib/i18n";

type Draft = { id?: number; title: string; body: string; active: boolean };

export function TemplatesPage() {
  const user = useUser();
  const isAdmin = can(user.role, "admin");
  const qc = useQueryClient();
  const templates = useQuery({ queryKey: ["templates"], queryFn: () => api.get<{ items: Template[] }>("/api/templates") });
  const [editing, setEditing] = useState<Draft | null>(null);

  const save = useMutation({
    mutationFn: (draft: Draft) =>
      draft.id ? api.put(`/api/templates/${draft.id}`, draft) : api.post("/api/templates", draft),
    onSuccess: () => {
      toast.success(t("templates.saved"));
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ["templates"] });
    },
  });

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <PageHeader title={t("templates.title")} description={t("templates.description")}>
        {isAdmin && !editing && <Button onClick={() => setEditing({ title: "", body: "", active: true })}>{t("templates.new")}</Button>}
      </PageHeader>

      <div className="flex gap-2.5 rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="space-y-1">
          <p><strong>{t("templates.rule")}</strong> {t("reply.privacyReminder")}</p>
          <p className="text-muted-foreground text-xs">{t("templates.contentNote")}</p>
        </div>
      </div>

      {editing && (
        <Card>
          <CardHeader><CardTitle>{editing.id ? t("templates.edit") : t("templates.new")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="t-title">{t("templates.fieldTitle")}</Label>
              <Input id="t-title" dir="auto" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="t-body">{t("templates.fieldBody")}</Label>
              <Textarea id="t-body" rows={6} dir="auto" value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={editing.active} onCheckedChange={(v) => setEditing({ ...editing, active: v === true })} /> {t("templates.active")}
            </label>
            <ErrorText error={save.error} />
          </CardContent>
          <CardFooter className="gap-2">
            <Button disabled={!editing.title.trim() || !editing.body.trim() || save.isPending} onClick={() => save.mutate(editing)}>{t("common.save")}</Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>{t("common.cancel")}</Button>
          </CardFooter>
        </Card>
      )}

      <ErrorText error={templates.error} />
      <div className="grid gap-4 md:grid-cols-2">
        {templates.data?.items.map((tpl) => (
          <Card key={tpl.id} className={tpl.active ? "" : "opacity-60"}>
            <CardHeader>
              <CardTitle dir="auto">{tpl.title}</CardTitle>
              {!tpl.active && <Badge variant="secondary" size="sm">{t("templates.inactive")}</Badge>}
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm leading-relaxed" dir="auto">{tpl.body}</p>
            </CardContent>
            {isAdmin && (
              <CardFooter>
                <Button variant="outline" size="sm" onClick={() => setEditing({ id: tpl.id, title: tpl.title, body: tpl.body, active: tpl.active })}>{t("common.edit")}</Button>
              </CardFooter>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
