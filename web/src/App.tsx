import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Fragment, lazy, Suspense, useEffect, useRef } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AppShell } from "@/components/layout/app-shell";
import { t, useLang } from "@/lib/i18n";
import { RequireAuth } from "@/lib/session";
import { InboxPage } from "@/pages/inbox";
import { LoginPage, MicrosoftCallbackPage } from "@/pages/login";
import { ReviewDetailPage } from "@/pages/review-detail";

const ActivityPage = lazy(() => import("@/pages/activity").then((m) => ({ default: m.ActivityPage })));
const AdministrationPage = lazy(() => import("@/pages/administration").then((m) => ({ default: m.AdministrationPage })));
const GoogleCallbackPage = lazy(() => import("@/pages/administration").then((m) => ({ default: m.GoogleCallbackPage })));
const TemplatesPage = lazy(() => import("@/pages/templates").then((m) => ({ default: m.TemplatesPage })));
const ReportsPage = lazy(() => import("@/pages/reports").then((m) => ({ default: m.ReportsPage })));
const PatientMessagesPage = lazy(() => import("@/pages/patient-messages").then((m) => ({ default: m.PatientMessagesPage })));
const ContactPage = lazy(() => import("@/pages/contact").then((m) => ({ default: m.ContactPage })));
const ServicesPage = lazy(() => import("@/pages/services").then((m) => ({ default: m.ServicesPage })));
const ServiceViewPage = lazy(() => import("@/pages/service-view").then((m) => ({ default: m.ServiceViewPage })));
const RolesPage = lazy(() => import("@/pages/roles").then((m) => ({ default: m.RolesPage })));
const UsersPage = lazy(() => import("@/pages/users").then((m) => ({ default: m.UsersPage })));

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: true, staleTime: 10_000 } } });

export function App() {

  const lang = useLang();

  const firstLang = useRef(lang);
  useEffect(() => {
    if (lang !== firstLang.current) void queryClient.invalidateQueries();
  }, [lang]);
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Fragment key={lang}>
        <Suspense fallback={null}>
        <Routes>
          <Route path="/connexion" element={<LoginPage />} />
          <Route path="/connexion/microsoft" element={<MicrosoftCallbackPage />} />

          <Route path="/auth/callback" element={<MicrosoftCallbackPage />} />

          <Route path="/contact" element={<ContactPage />} />

          <Route path="/service" element={<ServiceViewPage />} />
          <Route element={<RequireAuth><AppShell /></RequireAuth>}>
            <Route index element={<Navigate to="/avis" replace />} />
            <Route path="/avis" element={<InboxPage />} />
            <Route path="/avis/:id" element={<ReviewDetailPage />} />
            <Route path="/messages" element={<RequireAuth role="writer"><PatientMessagesPage /></RequireAuth>} />
            <Route path="/modeles" element={<RequireAuth role="writer"><TemplatesPage /></RequireAuth>} />
            <Route path="/rapports" element={<RequireAuth role="validator"><ReportsPage /></RequireAuth>} />
            <Route path="/historique" element={<RequireAuth role="validator"><ActivityPage /></RequireAuth>} />
            <Route path="/utilisateurs" element={<RequireAuth role="admin"><UsersPage /></RequireAuth>} />
            <Route path="/services" element={<RequireAuth role="admin"><ServicesPage /></RequireAuth>} />
            <Route path="/roles" element={<RequireAuth role="admin"><RolesPage /></RequireAuth>} />
            <Route path="/administration" element={<RequireAuth role="admin"><AdministrationPage /></RequireAuth>} />
            <Route path="/administration/google/retour" element={<RequireAuth role="admin"><GoogleCallbackPage /></RequireAuth>} />
            <Route path="*" element={<p className="p-6 text-muted-foreground text-sm">{t("common.notFound")}</p>} />
          </Route>
        </Routes>
        </Suspense>
        </Fragment>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
