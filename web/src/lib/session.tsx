import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { ApiError, api, type Role, type User } from "./api";
import { t } from "./i18n";
import { can } from "./labels";

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api.get<{ user: User; provider: "fake" | "google" }>("/api/me"),
    retry: false,
    staleTime: 60_000,
  });
}

export function useUser(): User {
  const { data } = useMe();
  if (!data) throw new Error("useUser outside RequireAuth");
  return data.user;
}

export function RequireAuth({ children, role = "writer" }: { children: ReactNode; role?: Role }) {
  const me = useMe();
  const location = useLocation();
  if (me.isPending) return null;
  if (me.error) {
    if (me.error instanceof ApiError && me.error.status === 401) {
      return <Navigate to="/connexion" replace state={{ from: location.pathname + location.search }} />;
    }
    return <p className="p-8 text-destructive text-sm">{t("common.serverDown")}</p>;
  }
  if (!can(me.data.user.role, role)) {
    return <p className="p-8 text-muted-foreground text-sm">{t("common.noAccess")}</p>;
  }
  return <>{children}</>;
}
