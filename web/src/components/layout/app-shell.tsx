import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Building2,
  ChevronRight,
  History,
  Inbox,
  LogOut,
  Menu,
  MessageSquareText,
  MessagesSquare,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Toaster } from "@/components/ui/sonner";
import { api, type Role } from "@/lib/api";
import { LanguageSelect } from "@/components/language-switch";
import { type Key, t } from "@/lib/i18n";
import { can, roleLabel } from "@/lib/labels";
import { useMe, useUser } from "@/lib/session";
import { setTheme, type Theme, useTheme } from "@/lib/theme";
import { usePatientMessageCounts } from "@/pages/patient-messages";
import { cn } from "@/lib/utils";

export interface Counts {
  new: number;
  assigned: number;
  pendingValidation: number;
  replied: number;
  closed: number;
  open: number;
  mineOpen: number;
}

export function useCounts() {
  return useQuery({ queryKey: ["reviews", "counts"], queryFn: () => api.get<Counts>("/api/reviews/counts"), refetchInterval: 60_000 });
}

type NavItem = { to: string; label: Key; icon: React.ElementType; role: Role; count?: "open" | "messages" };
const NAV: { section: Key; items: NavItem[] }[] = [
  {
    section: "nav.sectionReviews",
    items: [
      { to: "/avis", label: "nav.inbox", icon: Inbox, role: "writer", count: "open" },
      { to: "/messages", label: "nav.messages", icon: MessagesSquare, role: "writer", count: "messages" },
      { to: "/modeles", label: "nav.templates", icon: MessageSquareText, role: "writer" },
    ],
  },
  {
    section: "nav.sectionMonitoring",
    items: [{ to: "/rapports", label: "nav.reports", icon: BarChart3, role: "validator" }],
  },
  {
    section: "nav.sectionAdmin",
    items: [
      { to: "/historique", label: "nav.history", icon: History, role: "validator" },
      { to: "/utilisateurs", label: "nav.users", icon: Users, role: "admin" },
      { to: "/roles", label: "nav.roles", icon: ShieldCheck, role: "admin" },
      { to: "/services", label: "nav.services", icon: Building2, role: "admin" },
      { to: "/administration", label: "nav.google", icon: Settings, role: "admin" },
    ],
  },
];

const CRUMBS: [RegExp, { title: Key; link?: string }[]][] = [
  [/^\/avis\/\d+/, [{ title: "nav.sectionReviews", link: "/avis" }, { title: "nav.inbox", link: "/avis" }, { title: "nav.reviewDetail" }]],
  [/^\/avis/, [{ title: "nav.sectionReviews", link: "/avis" }, { title: "nav.inbox" }]],
  [/^\/messages/, [{ title: "nav.sectionReviews", link: "/avis" }, { title: "nav.messages" }]],
  [/^\/modeles/, [{ title: "nav.sectionReviews", link: "/avis" }, { title: "nav.templates" }]],
  [/^\/rapports/, [{ title: "nav.sectionMonitoring" }, { title: "nav.reports" }]],
  [/^\/historique/, [{ title: "nav.sectionAdmin" }, { title: "nav.history" }]],
  [/^\/services/, [{ title: "nav.sectionAdmin" }, { title: "nav.services" }]],
  [/^\/roles/, [{ title: "nav.sectionAdmin" }, { title: "nav.roles" }]],
  [/^\/utilisateurs/, [{ title: "nav.sectionAdmin" }, { title: "nav.users" }]],
  [/^\/administration/, [{ title: "nav.sectionAdmin" }, { title: "nav.google" }]],
];

const menuRowClass =
  "group/row flex h-9 items-center gap-2.5 rounded-md px-2 text-sm font-normal text-sidebar-foreground/80 outline-hidden transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring [&>svg]:size-4 [&>svg]:shrink-0";
const activeRowClass = "bg-primary/10 font-medium text-primary hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const user = useUser();
  const counts = useCounts();
  const messages = usePatientMessageCounts(can(user.role, "writer"));
  const qc = useQueryClient();
  const navigate = useNavigate();

  async function logout() {
    await api.post("/api/auth/logout");
    qc.clear();
    navigate("/connexion");
  }

  return (
    <>
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b px-3">
        <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white">
          <img src="/logo.jpeg" alt="" className="size-8 object-contain" />
        </div>
        <div className="grid min-w-0 leading-tight">
          <span className="truncate font-semibold text-sm tracking-tight">
            <span className="text-primary">UM6P</span> Hospitals
          </span>
          <span className="truncate text-muted-foreground text-xs">{t("app.subtitle")}</span>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-2" aria-label={t("nav.main")}>
        {NAV.map((group) => {
          const items = group.items.filter((i) => can(user.role, i.role));
          if (!items.length) return null;
          return (
            <div key={group.section} className="mb-3">
              <div className="flex h-8 items-center px-2 font-medium text-section-header-foreground text-xs">{t(group.section)}</div>
              <div className="flex flex-col gap-0.5">
                {items.map((item) => {
                  const n =
                    item.count === "messages" ? (messages.data?.counts.new ?? 0) : item.count && counts.data ? counts.data[item.count] : 0;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={onNavigate}
                      className={({ isActive }) => cn(menuRowClass, isActive && activeRowClass)}
                    >
                      <item.icon />
                      <span className="flex-1 truncate">{t(item.label)}</span>
                      {n > 0 && (
                        <span className="min-w-5 rounded-full bg-primary px-1.5 text-center font-semibold text-[0.6875rem] text-primary-foreground leading-5 tabular-nums">
                          {n}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="shrink-0 space-y-3 border-t p-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary text-xs">
            {initials(user.name)}
          </div>
          <div className="grid min-w-0 flex-1 leading-tight">
            <span className="truncate font-medium text-sm">{user.name}</span>
            <span className="truncate text-muted-foreground text-xs">{roleLabel(user.role)}</span>
          </div>
          <button
            type="button"
            onClick={logout}
            title={t("nav.logout")}
            aria-label={t("nav.logout")}
            className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <LogOut className="size-4 rtl:-scale-x-100" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <LanguageSelect className="flex-1" />
          <ThemeSwitch />
        </div>
      </div>
    </>
  );
}

const THEMES: { value: Theme; label: Key; icon: React.ElementType }[] = [
  { value: "light", label: "theme.light", icon: Sun },
  { value: "dark", label: "theme.dark", icon: Moon },
  { value: "system", label: "theme.system", icon: Monitor },
];

function ThemeSwitch() {
  const theme = useTheme();
  return (
    <div className="flex shrink-0 gap-0.5 rounded-lg bg-muted p-0.5" role="radiogroup" aria-label={t("theme.label")}>
      {THEMES.map((item) => (
        <button
          key={item.value}
          type="button"
          role="radio"
          aria-checked={theme === item.value}
          onClick={() => setTheme(item.value)}
          aria-label={t(item.label)}
          title={t(item.label)}
          className={cn(
            "grid size-7 place-items-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-primary",
            theme === item.value ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <item.icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function AppShell() {
  const me = useMe();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const crumbs = CRUMBS.find(([re]) => re.test(pathname))?.[1] ?? [];

  useEffect(() => setMobileOpen(false), [pathname]);

  return (
    <div className="flex h-dvh print:block print:h-auto">
      <aside className="hidden w-64 shrink-0 flex-col border-sidebar-border border-e bg-sidebar text-sidebar-foreground md:flex print:hidden">
        <SidebarBody />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button type="button" aria-label={t("nav.closeMenu")} className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="slide-in-from-left rtl:slide-in-from-right absolute inset-y-0 inset-s-0 flex w-72 animate-in flex-col bg-sidebar text-sidebar-foreground shadow-xl duration-200">
            <button
              type="button"
              aria-label={t("nav.closeMenu")}
              className="absolute top-4 inset-e-3 rounded-md p-1.5 text-muted-foreground hover:bg-muted"
              onClick={() => setMobileOpen(false)}
            >
              <X className="size-4" />
            </button>
            <SidebarBody onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex h-dvh w-0 grow flex-col print:block print:h-auto print:w-auto">
        <header className="flex h-16 shrink-0 items-center gap-2 border-b bg-sidebar px-3 sm:px-4 print:hidden">
          <button
            type="button"
            aria-label={t("nav.openMenu")}
            className="rounded-md p-2 text-muted-foreground hover:bg-muted md:hidden"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="size-5" />
          </button>
          <nav aria-label={t("nav.breadcrumb")} className="flex min-w-0 items-center gap-1.5 text-sm">
            {crumbs.map((c, i) => {
              const last = i === crumbs.length - 1;
              return (
                <span key={c.title} className={cn("flex min-w-0 items-center gap-1.5", !last && "max-sm:hidden")}>
                  {c.link && !last ? (
                    <Link to={c.link} className="truncate text-muted-foreground transition-colors hover:text-foreground">
                      {t(c.title)}
                    </Link>
                  ) : (
                    <span className={cn("truncate", last ? "font-semibold" : "text-muted-foreground")}>{t(c.title)}</span>
                  )}
                  {!last && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60 rtl:rotate-180" />}
                </span>
              );
            })}
          </nav>
          <div className="grow" />
          {me.data?.provider === "fake" && (
            <Badge variant="warning" size="sm" title={t("common.testDataHint")}>
              <span className="size-1.5 rounded-full bg-current" />
              {t("common.testData")}
            </Badge>
          )}
        </header>
        <main className="relative min-h-0 min-w-0 flex-1 overflow-y-auto print:overflow-visible">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}
