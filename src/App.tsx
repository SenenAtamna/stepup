import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./components/AuthProvider";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import ChildProfile from "./pages/ChildProfile";
import HelperPages from "./pages/HelperPages";
import CalendarPage from "./pages/Calendar";
import PricingPage from "./pages/Pricing";
import NotFound from "./pages/NotFound";
import { AdminRouteGuard } from "./components/AdminRouteGuard";
import AdminLayout from "./components/AdminLayout";
import AdminOverview from "./pages/admin/AdminOverview";
import AdminUsers from "./pages/admin/AdminUsers";
import AdminOrganizations from "./pages/admin/AdminOrganizations";
import AdminBilling from "./pages/admin/AdminBilling";
import AdminMessages from "./pages/admin/AdminMessages";
import AdminAudit from "./pages/admin/AdminAudit";
import AdminAlerts from "./pages/admin/AdminAlerts";
import AdminPricingCalculator from "./pages/admin/AdminPricingCalculator";
import AdminSettings from "./pages/admin/AdminSettings";
import AdminAITraining from "./pages/admin/AdminAITraining";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <div dir="rtl" className="min-h-screen font-sans">
          <Sonner dir="rtl" position="top-right" />
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/child/:id" element={<ChildProfile />} />
              <Route path="/helpers" element={<HelperPages />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/pricing" element={<PricingPage />} />
              <Route path="/admin" element={
                <AdminRouteGuard>
                  <AdminLayout><AdminOverview /></AdminLayout>
                </AdminRouteGuard>
              } />
              <Route path="/admin/users" element={
                <AdminRouteGuard>
                  <AdminLayout><AdminUsers /></AdminLayout>
                </AdminRouteGuard>
              } />
              <Route path="/admin/organizations" element={
                <AdminRouteGuard>
                  <AdminLayout><AdminOrganizations /></AdminLayout>
                </AdminRouteGuard>
              } />
              <Route path="/admin/billing" element={
                <AdminRouteGuard>
                  <AdminLayout><AdminBilling /></AdminLayout>
                </AdminRouteGuard>
              } />
              <Route path="/admin/messages" element={
                <AdminRouteGuard>
                  <AdminLayout><AdminMessages /></AdminLayout>
                </AdminRouteGuard>
              } />
              <Route path="/admin/audit" element={
                <AdminRouteGuard>
                  <AdminLayout><AdminAudit /></AdminLayout>
                </AdminRouteGuard>
              } />
              <Route path="/admin/alerts" element={
                <AdminRouteGuard>
                  <AdminLayout><AdminAlerts /></AdminLayout>
                </AdminRouteGuard>
              } />
              <Route path="/admin/pricing-calculator" element={
                <AdminRouteGuard>
                  <AdminLayout><AdminPricingCalculator /></AdminLayout>
                </AdminRouteGuard>
              } />
              <Route path="/admin/settings" element={
                <AdminRouteGuard>
                  <AdminLayout><AdminSettings /></AdminLayout>
                </AdminRouteGuard>
              } />
              <Route path="/admin/ai-training" element={
                <AdminRouteGuard>
                  <AdminLayout><AdminAITraining /></AdminLayout>
                </AdminRouteGuard>
              } />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
        </div>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
