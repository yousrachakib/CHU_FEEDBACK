import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { Link } from "react-router";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { initials } from "@/components/layout/app-shell";
import { MicrosoftLogo } from "@/components/microsoft-logo";
import { PageHeader } from "@/components/page-header";
import { ErrorText } from "@/components/review-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, type Role } from "@/lib/api";
import { type Key, t } from "@/lib/i18n";
import { roleLabel } from "@/lib/labels";
import { useUser } from "@/lib/session";

interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  notify_new_reviews: boolean;
  microsoft_linked: boolean;
}

const ROLES: Role[] = ["writer", "validator", "admin"];
const roleHelp = (r: Role) => t(`roleHelp.${r}` as Key);

function RoleCell({ role, self }: { role: Role; self: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="font-medium">{roleLabel(role)}</span>
      {!self && (
        <Link to="/roles" className="text-primary text-xs hover:underline">
          {t("roles.change")}
        </Link>
      )}
    </span>
  );
}

export function UsersPage() {
  const me = useUser();
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ["users"], queryFn: () => api.get<{ items: AdminUser[] }>("/api/users") });
  const [form, setForm] = useState({ email: "", name: "", role: "writer" as Role });
  const done = () => void qc.invalidateQueries({ queryKey: ["users"] });

  const create = useMutation({
    mutationFn: () => api.post("/api/users", form),
    onSuccess: () => {
      toast.success(t("users.added", { name: form.name }));
      setForm({ email: "", name: "", role: "writer" });
      done();
    },
  });
  const [toDeactivate, setToDeactivate] = useState<AdminUser | null>(null);
  const [toUnlink, setToUnlink] = useState<AdminUser | null>(null);
  const unlink = useMutation({
    mutationFn: (id: number) => api.post(`/api/users/${id}/microsoft-unlink`),
    onSuccess: () => {
      toast.success(t("users.unlinked"));
      setToUnlink(null);
      done();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.error")),
  });
  const update = useMutation({
    mutationFn: ({ id, ...patch }: { id: number } & Record<string, unknown>) => api.patch(`/api/users/${id}`, patch),
    onSuccess: () => {
      toast.success(t("users.updated"));
      setToDeactivate(null);
      done();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.error")),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate();
  }

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <PageHeader title={t("users.title")} description={t("users.description")} />

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><UserPlus className="size-4 text-primary" /> {t("users.add")}</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,16rem)_minmax(0,14rem)_minmax(0,1fr)_auto]">
            <div className="space-y-1.5">
              <Label htmlFor="new-email">{t("users.colEmail")}</Label>
              <Input id="new-email" type="email" required autoComplete="off" placeholder={t("users.emailPlaceholder")} dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-name">{t("users.colName")}</Label>
              <Input id="new-name" required autoComplete="off" placeholder={t("users.namePlaceholder")} dir="auto" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-role">{t("users.colRole")}</Label>
              <NativeSelect id="new-role" className="w-full" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                {ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)} ({roleHelp(r)})</option>)}
              </NativeSelect>
            </div>
            <Button type="submit" className="h-10" disabled={create.isPending}>{create.isPending ? t("common.wait") : t("users.addButton")}</Button>
            <p className="text-muted-foreground text-xs sm:col-span-2 xl:col-span-4">
              {t("users.addHelp")}
            </p>
          </form>
          <div className="mt-2"><ErrorText error={create.error} /></div>
        </CardContent>
      </Card>

      <ErrorText error={users.error ?? update.error} />
      <div className="hidden lg:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("users.colName")}</TableHead>
            <TableHead>{t("users.colEmail")}</TableHead>
            <TableHead>{t("users.colRole")}</TableHead>
            <TableHead>{t("users.colMicrosoft")}</TableHead>
            <TableHead>{t("users.colAlerts")}</TableHead>
            <TableHead>{t("users.colAccount")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.data?.items.map((u) => (
            <TableRow key={u.id} className={u.active ? "" : "opacity-60"}>
              <TableCell>
                <span className="flex items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-primary text-xs">{initials(u.name)}</span>
                  <span className="font-medium">{u.name}{u.id === me.id && <span className="font-normal text-muted-foreground"> {t("common.you")}</span>}</span>
                </span>
              </TableCell>
              <TableCell className="text-muted-foreground"><span dir="ltr">{u.email}</span></TableCell>
              <TableCell>
<RoleCell role={u.role} self={u.id === me.id} />
              </TableCell>
              <TableCell>
                {u.microsoft_linked ? (
                  <span className="flex items-center gap-1.5">
                    <Badge variant="outline" size="sm" className="gap-1.5"><MicrosoftLogo className="size-3" /> {t("users.linked")}</Badge>
                    <Button variant="ghost" size="sm" onClick={() => setToUnlink(u)}>{t("users.unlink")}</Button>
                  </span>
                ) : (
                  <span className="text-muted-foreground text-xs">{t("users.notYet")}</span>
                )}
              </TableCell>
              <TableCell>
                <Checkbox aria-label={t("users.colAlerts")} checked={u.notify_new_reviews} onCheckedChange={(v) => update.mutate({ id: u.id, notifyNewReviews: v === true })} />
              </TableCell>
              <TableCell>
                <span className="flex items-center gap-2">
                <Badge variant={u.active ? "success" : "secondary"} size="sm">{u.active ? t("users.active") : t("users.deactivated")}</Badge>
                {u.id !== me.id && (
                  <Button variant="ghost" size="sm" onClick={() => (u.active ? setToDeactivate(u) : update.mutate({ id: u.id, active: true }))}>
                    {u.active ? t("users.deactivate") : t("users.reactivate")}
                  </Button>
                )}
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </div>

      <ul className="space-y-3 lg:hidden">
        {users.data?.items.map((u) => (
          <li key={u.id} className={u.active ? "rounded-xl border bg-card p-4 shadow-xs" : "rounded-xl border bg-card p-4 opacity-60 shadow-xs"}>
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-primary text-xs">{initials(u.name)}</span>
              <span className="grid min-w-0 flex-1 leading-tight">
                <span className="truncate font-medium">{u.name}{u.id === me.id && <span className="font-normal text-muted-foreground"> {t("common.you")}</span>}</span>
                <span className="truncate text-muted-foreground text-sm" dir="ltr">{u.email}</span>
              </span>
              <Badge variant={u.active ? "success" : "secondary"} size="sm">{u.active ? t("users.active") : t("users.deactivated")}</Badge>
            </div>
            <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 text-sm">
              <dt className="text-muted-foreground">{t("users.colRole")}</dt>
              <dd>
<RoleCell role={u.role} self={u.id === me.id} />
              </dd>
              <dt className="text-muted-foreground">{t("users.colMicrosoft")}</dt>
              <dd className="flex flex-wrap items-center gap-1.5">
                {u.microsoft_linked ? (
                  <>
                    <Badge variant="outline" size="sm" className="gap-1.5"><MicrosoftLogo className="size-3" /> {t("users.linked")}</Badge>
                    <Button variant="ghost" size="sm" onClick={() => setToUnlink(u)}>{t("users.unlink")}</Button>
                  </>
                ) : (
                  <span className="text-muted-foreground text-xs">{t("users.notYet")}</span>
                )}
              </dd>
              <dt className="text-muted-foreground"><label htmlFor={`alerts-${u.id}`}>{t("users.colAlerts")}</label></dt>
              <dd>
                <Checkbox id={`alerts-${u.id}`} checked={u.notify_new_reviews} onCheckedChange={(v) => update.mutate({ id: u.id, notifyNewReviews: v === true })} />
              </dd>
            </dl>
            {u.id !== me.id && (
              <div className="mt-4 border-t pt-3">
                <Button
                  variant="ghost"
                  size="sm"
                  className={u.active ? "-ms-2.5 text-destructive hover:text-destructive" : "-ms-2.5"}
                  onClick={() => (u.active ? setToDeactivate(u) : update.mutate({ id: u.id, active: true }))}
                >
                  {u.active ? t("users.deactivate") : t("users.reactivate")}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={toUnlink !== null}
        onOpenChange={(o) => !o && setToUnlink(null)}
        title={t("users.unlinkTitle", { name: toUnlink?.name ?? "" })}
        description={t("users.unlinkText")}
        confirmLabel={t("users.unlink")}
        pending={unlink.isPending}
        onConfirm={() => toUnlink && unlink.mutate(toUnlink.id)}
      />

      <ConfirmDialog
        open={toDeactivate !== null}
        onOpenChange={(o) => !o && setToDeactivate(null)}
        title={t("users.deactivateTitle", { name: toDeactivate?.name ?? "" })}
        description={t("users.deactivateText")}
        confirmLabel={t("users.deactivate")}
        destructive
        pending={update.isPending}
        onConfirm={() => toDeactivate && update.mutate({ id: toDeactivate.id, active: false })}
      />
    </div>
  );
}
