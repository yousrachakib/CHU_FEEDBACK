import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, PenLine, ShieldCheck, TriangleAlert, UserCog } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { initials } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/page-header";
import { ErrorText } from "@/components/review-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type Role } from "@/lib/api";
import { type Key, t } from "@/lib/i18n";
import { roleLabel } from "@/lib/labels";
import { useUser } from "@/lib/session";
import { toast } from "sonner";

interface Person {
  id: number;
  email: string;
  name: string;
  role: Role;
  active: boolean;
}

const COLUMNS: { role: Role; icon: React.ElementType; abilities: Key[] }[] = [
  { role: "writer", icon: PenLine, abilities: ["roles.writer.1", "roles.writer.2", "roles.writer.3"] },
  { role: "validator", icon: ShieldCheck, abilities: ["roles.validator.1", "roles.validator.2", "roles.validator.3"] },
  { role: "admin", icon: UserCog, abilities: ["roles.admin.1", "roles.admin.2", "roles.admin.3"] },
];

const MOVES: Record<Role, { to: Role; label: Key; quiet?: boolean; danger?: boolean }[]> = {
  writer: [{ to: "validator", label: "roles.makeValidator" }, { to: "admin", label: "roles.makeAdmin", quiet: true }],
  validator: [{ to: "admin", label: "roles.makeAdmin" }, { to: "writer", label: "roles.makeWriter", quiet: true }],
  admin: [{ to: "validator", label: "roles.removeAdmin", quiet: true, danger: true }],
};

export function RolesPage() {
  const me = useUser();
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ["users"], queryFn: () => api.get<{ items: Person[] }>("/api/users") });
  const [pending, setPending] = useState<{ person: Person; to: Role } | null>(null);

  const change = useMutation({
    mutationFn: ({ person, to }: { person: Person; to: Role }) => api.patch(`/api/users/${person.id}`, { role: to }),
    onSuccess: (_d, v) => {
      toast.success(t("roles.changed", { name: v.person.name }));
      setPending(null);
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.error")),
  });

  const active = users.data?.items.filter((u) => u.active) ?? [];
  const inactive = (users.data?.items.length ?? 0) - active.length;
  const of = (r: Role) => active.filter((u) => u.role === r);

  const p = pending;
  const grantsAdmin = p?.to === "admin";
  const removesAdmin = p?.person.role === "admin";

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <PageHeader title={t("roles.title")} description={t("roles.description")} />
      <ErrorText error={users.error} />

      {users.data && (of("admin").length < 2 || of("validator").length === 0) && (
        <div className="space-y-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-amber-900 text-sm dark:text-amber-200">
          {of("admin").length < 2 && (
            <p className="flex items-start gap-2"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {t("roles.oneAdmin")}</p>
          )}
          {of("validator").length === 0 && (
            <p className="flex items-start gap-2"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {t("roles.noValidator")}</p>
          )}
        </div>
      )}

      {users.isPending && (
        <div className="grid gap-4 lg:grid-cols-3">
          {COLUMNS.map((c) => <Skeleton key={c.role} className="h-72 rounded-xl" />)}
        </div>
      )}

      {users.data && (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          {COLUMNS.map((col) => {
            const people = of(col.role);
            return (
              <Card key={col.role}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
                      <col.icon className="size-4" aria-hidden />
                    </span>
                    <span className="flex-1">{roleLabel(col.role)}</span>
                    <span className="rounded-full bg-muted px-2 font-normal text-muted-foreground text-xs leading-5 tabular-nums">
                      {t("roles.count", { n: people.length })}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-1.5 text-muted-foreground text-sm">
                    {col.abilities.map((k) => (
                      <li key={k} className="flex gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                        {t(k)}
                      </li>
                    ))}
                  </ul>
                  <ul className="divide-y border-t">
                    {people.length === 0 && <li className="pt-3 text-muted-foreground text-sm">{t("roles.empty")}</li>}
                    {people.map((u) => {
                      const self = u.id === me.id;
                      return (
                        <li key={u.id} className="space-y-2 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-primary text-xs">
                              {initials(u.name)}
                            </span>
                            <span className="grid min-w-0 leading-tight">
                              <span className="truncate font-medium text-sm">
                                {u.name}
                                {self && <span className="font-normal text-muted-foreground"> {t("common.you")}</span>}
                              </span>
                              <span className="truncate text-muted-foreground text-xs" dir="ltr">{u.email}</span>
                            </span>
                          </div>
                          {self ? (
                            <p className="ps-10.5 text-muted-foreground text-xs">{t("roles.selfHint")}</p>
                          ) : (
                            <div className="flex flex-wrap gap-1.5 ps-10.5">
                              {MOVES[u.role].map((m) => (
                                <Button
                                  key={m.to}
                                  size="sm"
                                  variant={m.quiet ? "ghost" : "outline"}
                                  className={m.danger ? "text-destructive hover:text-destructive" : undefined}
                                  onClick={() => setPending({ person: u, to: m.to })}
                                >
                                  {t(m.label)}
                                </Button>
                              ))}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {inactive > 0 && <p className="text-muted-foreground text-sm">{t("roles.inactive", { n: inactive })}</p>}

      <ConfirmDialog
        open={p !== null}
        onOpenChange={(o) => !o && setPending(null)}
        title={t("roles.confirmTitle", { name: p?.person.name ?? "" })}
        description={
          p && (
            <span className="space-y-2">
              <span className="block">
                {t("roles.confirmText", { name: p.person.name, from: roleLabel(p.person.role), to: roleLabel(p.to) })}
              </span>
              {grantsAdmin && <span className="block">{t("roles.confirmGrantAdmin")}</span>}
              {removesAdmin && <span className="block">{t("roles.confirmRemoveAdmin", { name: p.person.name })}</span>}
            </span>
          )
        }
        confirmLabel={t("roles.confirm")}
        destructive={removesAdmin}
        pending={change.isPending}
        onConfirm={() => p && change.mutate(p)}
      />
    </div>
  );
}
