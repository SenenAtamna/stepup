import React, { Suspense, lazy } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./components/AuthProvider";
import { AdminRouteGuard } from "./components/AdminRouteGuard";
import AdminLayout from "./components/AdminLayout";
import PageLoader from "./components/PageLoader";
import SubscriptionGate from "./components/SubscriptionGate";
import { RouteErrorBoundary } from "./components/RouteErrorBoundary";
import { queryClient } from "./lib/query";

// Lazy load pages for code splitting
const Index = lazy(() => import("./pages/Index"));
const Auth = lazy(() => import("./pages/Auth"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const ChildProfile = lazy(() => import("./pages/ChildProfile"));
const HelperPages = lazy(() => import("./pages/HelperPages"));
const CalendarPage = lazy(() => import("./pages/Calendar"));
const PricingPage = lazy(() => import("./pages/Pricing"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Templates = lazy(() => import("./pages/Templates"));

// Lazy load admin pages
const AdminOverview = lazy(() => import("./pages/admin/AdminOverview"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminOrganizations = lazy(() => import("./pages/admin/AdminOrganizations"));
const AdminBilling = lazy(() => import("./pages/admin/AdminBilling"));
const AdminMessages = lazy(() => import("./pages/admin/AdminMessages"));
const AdminAudit = lazy(() => import("./pages/admin/AdminAudit"));
const AdminAlerts = lazy(() => import("./pages/admin/AdminAlerts"));
const AdminPricingCalculator = lazy(() => import("./pages/admin/AdminPricingCalculator"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));
const AdminAITraining = lazy(() => import("./pages/admin/AdminAITraining"));

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <div dir="rtl" className="min-h-screen font-sans">
          <Sonner dir="rtl" position="top-right" />
          <BrowserRouter>
            <RouteErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<Index />} />
                <Route path="/auth" element={<Auth />} />
                <Route path="/dashboard" element={<SubscriptionGate><Dashboard /></SubscriptionGate>} />
                <Route path="/child/:id" element={<SubscriptionGate><ChildProfile /></SubscriptionGate>} />
                <Route path="/helpers" element={<SubscriptionGate><HelperPages /></SubscriptionGate>} />
                <Route path="/calendar" element={<SubscriptionGate><CalendarPage /></SubscriptionGate>} />
                <Route path="/pricing" element={<PricingPage />} />
                <Route path="/templates" element={<SubscriptionGate><Templates /></SubscriptionGate>} />
                <Route path="/admin" element={
                  <SubscriptionGate><AdminRouteGuard>
                    <AdminLayout><AdminOverview /></AdminLayout>
                  </AdminRouteGuard></SubscriptionGate>
                } />
                <Route path="/admin/users" element={
                  <SubscriptionGate><AdminRouteGuard>
                    <AdminLayout><AdminUsers /></AdminLayout>
                  </AdminRouteGuard></SubscriptionGate>
                } />
                <Route path="/admin/organizations" element={
                  <SubscriptionGate><AdminRouteGuard>
                    <AdminLayout><AdminOrganizations /></AdminLayout>
                  </AdminRouteGuard></SubscriptionGate>
                } />
                <Route path="/admin/billing" element={
                  <SubscriptionGate><AdminRouteGuard>
                    <AdminLayout><AdminBilling /></AdminLayout>
                  </AdminRouteGuard></SubscriptionGate>
                } />
                <Route path="/admin/messages" element={
                  <SubscriptionGate><AdminRouteGuard>
                    <AdminLayout><AdminMessages /></AdminLayout>
                  </AdminRouteGuard></SubscriptionGate>
                } />
                <Route path="/admin/audit" element={
                  <SubscriptionGate><AdminRouteGuard>
                    <AdminLayout><AdminAudit /></AdminLayout>
                  </AdminRouteGuard></SubscriptionGate>
                } />
                <Route path="/admin/alerts" element={
                  <SubscriptionGate><AdminRouteGuard>
                    <AdminLayout><AdminAlerts /></AdminLayout>
                  </AdminRouteGuard></SubscriptionGate>
                } />
                <Route path="/admin/pricing-calculator" element={
                  <SubscriptionGate><AdminRouteGuard>
                    <AdminLayout><AdminPricingCalculator /></AdminLayout>
                  </AdminRouteGuard></SubscriptionGate>
                } />
                <Route path="/admin/settings" element={
                  <SubscriptionGate><AdminRouteGuard>
                    <AdminLayout><AdminSettings /></AdminLayout>
                  </AdminRouteGuard></SubscriptionGate>
                } />
                <Route path="/admin/ai-training" element={
                  <SubscriptionGate><AdminRouteGuard>
                    <AdminLayout><AdminAITraining /></AdminLayout>
                  </AdminRouteGuard></SubscriptionGate>
                } />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
            </RouteErrorBoundary>
          </BrowserRouter>
        </div>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;

