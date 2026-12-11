import React, { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import DashboardLayout from "@/components/DashboardLayout";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import PageLoader, { ContentLoader } from "@/components/PageLoader";
import { useTherapist } from "@/hooks/use-therapist";
import { AlertCircle, LogOut, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { withTimeout } from "@/lib/async-timeout";
import TrialWelcomeDialog from "@/components/TrialWelcomeDialog";
import { needsProfessionalProfileCompletion } from "@/lib/profile-completion";
import { TherapistSystemMessagesRealtimeSync } from "@/hooks/use-therapist-system-messages";
import { useChildren } from "@/hooks/use-children";
import { WhatsNewEmailOptInPrompt } from "@/components/WhatsNewEmailOptInPrompt";
import { useAuth } from "@/components/AuthProvider";

function InitialRouteReady({ onReady }: { onReady: () => void }) {
  React.useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

/**
 * Persistent therapist chrome. Child routes render through <Outlet /> so
 * moving between dashboard / child / helpers does not remount the sidebar
 * or drop in-progress UI state in the shell.
 */
export default function TherapistShell() {
  const { therapist, loading, refreshing, error, refetch } = useTherapist();
  const location = useLocation();
  const isDashboardRoute = location.pathname === "/dashboard";
  const isOrganizationRoute = location.pathname.startsWith("/organization");
  // Private children are needed only for the private dashboard, never for organization routes.
  const {
    data: privateChildren = [],
    isLoading: privateChildrenLoading,
  } = useChildren(isDashboardRoute && !isOrganizationRoute);
  const { user } = useAuth();
  const [action, setAction] = React.useState<"retry" | "signout" | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [initialRouteReady, setInitialRouteReady] = React.useState(false);
  const [trialWelcomeShownUserId, setTrialWelcomeShownUserId] = React.useState<string | null>(null);
  const trialWelcomeSessionKey = therapist?.id
    ? `stepup:trial-welcome-shown:v1:${therapist.id}`
    : null;
  const trialWelcomeShownThisSession =
    Boolean(therapist?.id && trialWelcomeShownUserId === therapist.id) ||
    (() => {
      if (!trialWelcomeSessionKey) return false;
      try {
        return window.sessionStorage.getItem(trialWelcomeSessionKey) === "1";
      } catch {
        return false;
      }
    })();
  const markTrialWelcomeShown = React.useCallback(() => {
    if (!therapist?.id) return;
    setTrialWelcomeShownUserId(therapist.id);
    try {
      window.sessionStorage.setItem(`stepup:trial-welcome-shown:v1:${therapist.id}`, "1");
    } catch {
      // State still suppresses the second prompt for this mounted visit.
    }
  }, [therapist?.id]);
  const markInitialRouteReady = React.useCallback(() => {
    setInitialRouteReady(true);
  }, []);

  const retry = async () => {
    setAction("retry");
    setActionError(null);
    try {
      const result = await refetch();
      if (result.error) setActionError("טעינת הפרופיל נכשלה. אפשר לנסות שוב.");
    } catch {
      setActionError("טעינת הפרופיל נכשלה. אפשר לנסות שוב.");
    } finally {
      setAction(null);
    }
  };

  const signOut = async () => {
    setAction("signout");
    setActionError(null);
    try {
      const { error: signOutError } = await withTimeout(
        supabase.auth.signOut(),
        10_000,
        "ההתנתקות ארכה זמן רב מדי",
      );
      if (signOutError) throw signOutError;
    } catch {
      setActionError("ההתנתקות נכשלה. אפשר לנסות שוב.");
    } finally {
      setAction(null);
    }
  };

  if (loading) return <PageLoader />;

  if (error || !therapist) {
    return (
      <div dir="rtl" className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="max-w-md text-center space-y-4">
          <AlertCircle className="w-12 h-12 mx-auto text-muted-foreground" />
          <h1 className="text-xl font-bold">לא ניתן לטעון את הפרופיל</h1>
          <p className="text-muted-foreground">בדוק את החיבור ונסה שוב. פרטי החשבון שלך לא שונו.</p>
          {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
          <div className="flex justify-center gap-3">
            <Button onClick={retry} disabled={action !== null || refreshing} data-testid="retry-profile">
              <RefreshCw className="w-4 h-4 ml-2" />
              נסה שוב
            </Button>
            <Button variant="outline" onClick={signOut} disabled={action !== null} data-testid="signout-profile">
              <LogOut className="w-4 h-4 ml-2" />
              התנתקות
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <TherapistSystemMessagesRealtimeSync userId={therapist.id} />
      <DashboardLayout therapist={therapist} onProfileUpdate={refetch}>
        <RouteErrorBoundary>
          <Suspense fallback={initialRouteReady ? <ContentLoader /> : <PageLoader />}>
            <>
              <Outlet />
              {!initialRouteReady && <InitialRouteReady onReady={markInitialRouteReady} />}
            </>
          </Suspense>
        </RouteErrorBoundary>
      </DashboardLayout>
      <WhatsNewEmailOptInPrompt
        userId={therapist.id}
        emailVerified={Boolean(user?.email_confirmed_at || user?.confirmed_at)}
        isAdmin={Boolean(therapist.isAdmin)}
        hasRealChild={privateChildren.length > 0}
        isDashboardRoute={isDashboardRoute}
        trialWelcomeShownThisSession={trialWelcomeShownThisSession}
        childrenLoading={privateChildrenLoading}
      />
      {!needsProfessionalProfileCompletion(therapist) && (
        <TrialWelcomeDialog therapist={therapist} onShown={markTrialWelcomeShown} />
      )}
    </>
  );
}
