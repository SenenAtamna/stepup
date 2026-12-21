import React, { Suspense, useEffect, useLayoutEffect } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, RouterProvider, Navigate, Routes, Route, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AuthProvider } from "./components/AuthProvider";
import { AdminRouteGuard } from "./components/AdminRouteGuard";
import AdminLayout from "./components/AdminLayout";
import TherapistShell from "./components/TherapistShell";
import PageLoader from "./components/PageLoader";
import SubscriptionGate from "./components/SubscriptionGate";
import { queryClient } from "./lib/query";
import { getRouterBasename } from "./lib/router";
import { lazyWithRetry } from "./lib/lazyWithRetry";
import { GoogleAdsRouteTracker } from "./components/GoogleAdsRouteTracker";
import { MetaPixelRouteTracker } from "./components/MetaPixelRouteTracker";
import { MarketingTrackingConsentBanner } from "./components/MetaTrackingConsent";
import { captureFirstTouchAttribution } from "./lib/utm-attribution";
import Index from "./pages/Index";
import PwaHomeRoute from "./components/PwaHomeRoute";
import { publicRoutes } from "./public-routes";
import PwaPostVerificationInstall from "./components/PwaPostVerificationInstall";

// Keep the public homepage eager so visitors see the hero instead of a
// full-screen loading state. Route-specific screens stay out of the entry.
const Dashboard = lazyWithRetry(() => import("./pages/Dashboard"), "dashboard");
const ChildProfile = lazyWithRetry(() => import("./pages/ChildProfile"), "child-profile");
const DemoChildProfile = lazyWithRetry(() => import("./pages/DemoChildProfile"), "demo-child-profile");
const HelperPages = lazyWithRetry(() => import("./pages/HelperPages"), "helpers");
const CalendarPage = lazyWithRetry(() => import("./pages/Calendar"), "calendar");
const Organizations = lazyWithRetry(() => import("./pages/Organizations"), "organizations");
const OrganizationChildProfile = lazyWithRetry(
  () => import("./pages/OrganizationChildProfile"),
  "organization-child-profile",
);
const PrivacyCenter = lazyWithRetry(() => import("./pages/PrivacyCenter"), "privacy");
const Documents = lazyWithRetry(() => import("./pages/Documents"), "documents");
const Auth = lazyWithRetry(() => import("./pages/Auth"), "auth");
const PricingPage = lazyWithRetry(() => import("./pages/Pricing"), "pricing");
const NotFound = lazyWithRetry(() => import("./pages/NotFound"), "not-found");
const PwaInstallPublicPage = lazyWithRetry(() => import("./components/PwaInstallPublicPage"), "pwa-install");
const DocumentDownload = lazyWithRetry(() => import("./pages/DocumentDownload"), "document-download");
const HomePracticeParent = lazyWithRetry(() => import("./pages/HomePracticeParent"), "home-practice-parent");
const EmailUnsubscribe = lazyWithRetry(() => import("./pages/EmailUnsubscribe"), "email-unsubscribe");
const ChildShare = lazyWithRetry(() => import("./pages/ChildShare"), "child-share");
const ReportShare = lazyWithRetry(() => import("./pages/ReportShare"), "report-share");
const SharedWorkspace = lazyWithRetry(() => import("./pages/SharedWorkspace"), "shared-workspace");
const PrivateEcologicalWorkspace = lazyWithRetry(() => import("./pages/PrivateEcologicalWorkspace"), "private-ecological-workspace");
const ProfileSettings = lazyWithRetry(() => import("./pages/ProfileSettings"), "profile-settings");
const PreparationWorksheet = lazyWithRetry(() => import("./pages/PreparationWorksheet"), "preparation-worksheet");
const SystemMessagesPage = lazyWithRetry(() => import("./pages/SystemMessagesPage"), "system-messages");

// Lazy load admin pages
const AdminOverview = lazyWithRetry(() => import("./pages/admin/AdminOverview"), "admin-overview");
const AdminUsers = lazyWithRetry(() => import("./pages/admin/AdminUsers"), "admin-users");
const AdminTherapistFolder = lazyWithRetry(() => import("./pages/admin/AdminTherapistFolder"), "admin-therapist-folder");
const AdminOrganizations = lazyWithRetry(() => import("./pages/admin/AdminOrganizations"), "admin-organizations");
const AdminPricingLicenses = lazyWithRetry(() => import("./pages/admin/AdminPricingLicenses"), "admin-pricing-licenses");
const AdminBilling = lazyWithRetry(() => import("./pages/admin/AdminBilling"), "admin-billing");
const AdminMessages = lazyWithRetry(() => import("./pages/admin/AdminMessages"), "admin-messages");
const AdminAudit = lazyWithRetry(() => import("./pages/admin/AdminAudit"), "admin-audit");
const AdminAlerts = lazyWithRetry(() => import("./pages/admin/AdminAlerts"), "admin-alerts");
const AdminPricingCalculator = lazyWithRetry(() => import("./pages/admin/AdminPricingCalculator"), "admin-pricing-calculator");
const AdminSettings = lazyWithRetry(() => import("./pages/admin/AdminSettings"), "admin-settings");
const AdminLegacyTrialCleanup = lazyWithRetry(
  () => import("./pages/admin/AdminLegacyTrialCleanup"),
  "admin-legacy-trial-cleanup",
);
const Join = lazyWithRetry(() => import("./pages/Join"), "join");

function RouteRobots() {
  const { pathname } = useLocation();

  useEffect(() => {
    const route = publicRoutes.find((route) => route.path === pathname);
    const isIndexablePublicRoute = Boolean(route);
    let robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.appendChild(robots);
    }
    robots.content = isIndexablePublicRoute ? "index,follow" : "noindex,nofollow";
    if (route) {
      document.title = route.title;
      const url = `https://stepupapp.co${route.path}`;
      document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute("href", url);
      for (const [selector, content] of [
        ['meta[name="description"]', route.description],
        ['meta[property="og:title"]', route.title],
        ['meta[property="og:description"]', route.description],
        ['meta[property="og:url"]', url],
        ['meta[name="twitter:title"]', route.title],
        ['meta[name="twitter:description"]', route.description],
      ]) {
        document.head.querySelector(selector)?.setAttribute("content", content);
      }
    }
  }, [pathname]);

  return null;
}

function AuthCallbackErrorRedirect() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!location.hash || !location.hash.includes("error")) return;
    const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
    if (!hashParams.get("error") && !hashParams.get("error_code")) return;

    const query = new URLSearchParams({
      type: hashParams.get("type") === "invite" ? "invite" : "recovery",
    });
    const errorCode = hashParams.get("error_code");
    if (errorCode) query.set("error_code", errorCode);
    navigate(`/auth?${query.toString()}`, { replace: true });
  }, [location.hash, navigate]);

  return null;
}

function LegacyOrganizationChildRedirect() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const organizationId = searchParams.get("organization_id")?.trim();
  if (!id || !organizationId) return <Navigate to="/organization" replace />;
  return <Navigate to={`/organization/${encodeURIComponent(organizationId)}/child/${encodeURIComponent(id)}`} replace />;
}

const App = () => {
  useLayoutEffect(() => {
    document.getElementById("stepup-loader-splash")?.remove();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <div dir="rtl" className="min-h-[100dvh] font-sans">
            <Sonner
              dir="rtl"
              position="top-center"
              offset={{ top: 16, right: 16, bottom: 16, left: 16 }}
              mobileOffset={{
                top: "calc(env(safe-area-inset-top) + 5rem)",
                right: 16,
                bottom: 16,
                left: 16,
              }}
              closeButton
              toastOptions={{ closeButtonAriaLabel: "סגירה" }}
              richColors
              visibleToasts={3}
            />
            <RouterProvider router={appRouter} />
          </div>
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

export function isDevLoaderPreviewEnabled(
  search: string,
  hostname: string,
  isDev: boolean = import.meta.env.DEV,
): boolean {
  const normalizedHost = hostname.trim().toLowerCase();
  if (normalizedHost === "stepupapp.co" || normalizedHost.endsWith(".stepupapp.co")) {
    return false;
  }
  const allowedPreviewHost =
    isDev ||
    normalizedHost === "localhost" ||
    normalizedHost === "127.0.0.1" ||
    normalizedHost.endsWith(".replit.dev");
  if (!allowedPreviewHost) {
    return false;
  }
  return new URLSearchParams(search).get("preview-loader") === "1";
}

export function AppRoutes() {
  const location = useLocation();
  const hostname = typeof window === "undefined" ? "" : window.location.hostname;

  useEffect(() => {
    captureFirstTouchAttribution(location.search, location.pathname);
  }, [location.pathname, location.search]);

  if (isDevLoaderPreviewEnabled(location.search, hostname)) {
    return <PageLoader />;
  }

  return <>
            <RouteRobots />
            <AuthCallbackErrorRedirect />
            <PwaPostVerificationInstall />
            <GoogleAdsRouteTracker />
            <MetaPixelRouteTracker />
            {location.pathname !== "/join" ? <MarketingTrackingConsentBanner /> : null}
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<PwaHomeRoute />} />
                <Route path="/install" element={<PwaInstallPublicPage />} />
                <Route path="/join" element={<Join />} />
                <Route path="/auth" element={<Auth />} />
                <Route path="/privacy" element={<PrivacyCenter />} />
                <Route path="/email-unsubscribe" element={<EmailUnsubscribe />} />
                <Route path="/document-download" element={<DocumentDownload />} />
                <Route path="/home-practice/:token" element={<HomePracticeParent />} />
                <Route path="/organization-document-download" element={<DocumentDownload organization />} />
                <Route path="/organization-ecological-download" element={<DocumentDownload ecological />} />
                <Route path="/session-preparation-docx-download" element={<DocumentDownload preparation />} />
                <Route path="/child-share" element={<ChildShare />} />
                <Route path="/report-share" element={<ReportShare />} />
                <Route path="/pricing" element={<PricingPage />} />
                <Route path="/templates" element={<Navigate to="/helpers" replace />} />

                <Route
                  element={
                    <SubscriptionGate>
                      <TherapistShell />
                    </SubscriptionGate>
                  }
                >
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/settings/profile" element={<ProfileSettings />} />
                  <Route path="/messages" element={<SystemMessagesPage />} />
                  <Route path="/documents" element={<Documents />} />
                  <Route path="/child/demo" element={<DemoChildProfile />} />
                  <Route path="/child/:id" element={<ChildProfile />} />
                  <Route path="/child/:id/preparation/:preparationId/worksheet" element={<PreparationWorksheet />} />
                  <Route path="/helpers" element={<HelperPages />} />
                  <Route path="/calendar" element={<CalendarPage />} />
                  <Route path="/organization" element={<Organizations />} />
                  <Route path="/organization/:organizationId" element={<Organizations />} />
                  <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
                  <Route path="/organization/child/:id" element={<LegacyOrganizationChildRedirect />} />
                  <Route path="/organizations" element={<Navigate to="/organization" replace />} />
                  <Route path="/sharing" element={<SharedWorkspace />} />
                  <Route path="/shared-with-me" element={<SharedWorkspace />} />
                  <Route path="/shared-with-me/:id" element={<SharedWorkspace />} />
                  <Route path="/private-shared-plans" element={<SharedWorkspace />} />
                  <Route path="/private-ecological/:childId" element={<PrivateEcologicalWorkspace />} />
                </Route>

                <Route
                  element={
                    <SubscriptionGate>
                      <AdminRouteGuard>
                        <AdminLayout />
                      </AdminRouteGuard>
                    </SubscriptionGate>
                  }
                >
                  <Route path="/admin" element={<AdminOverview />} />
                  <Route path="/admin/users" element={<AdminUsers />} />
                  <Route path="/admin/therapist/:therapistId" element={<AdminTherapistFolder />} />
                  <Route path="/admin/organizations" element={<AdminOrganizations />} />
                  <Route path="/admin/pricing-licenses" element={<AdminPricingLicenses />} />
                  <Route path="/admin/billing" element={<AdminBilling />} />
                  <Route path="/admin/messages" element={<AdminMessages />} />
                  <Route path="/admin/audit" element={<AdminAudit />} />
                  <Route path="/admin/alerts" element={<AdminAlerts />} />
                  <Route path="/admin/pricing-calculator" element={<AdminPricingCalculator />} />
                  <Route path="/admin/settings" element={<AdminSettings />} />
                  <Route path="/admin/legacy-trial-cleanup" element={<AdminLegacyTrialCleanup />} />
                </Route>

                <Route path="*" element={<NotFound />} />
                </Routes>
            </Suspense>
  </>;
}

// A data router supplies supported transition blocking; descendant routes stay
// unchanged, including the basename and existing auth/subscription boundaries.
const appRouter = createBrowserRouter([{ path: "*", element: <AppRoutes /> }], { basename: getRouterBasename() });

export default App;
