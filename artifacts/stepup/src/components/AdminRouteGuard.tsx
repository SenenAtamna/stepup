import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/components/AuthProvider";
import { useTherapist } from "@/hooks/use-therapist";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export const AdminRouteGuard = ({ children }: { children: React.ReactNode }) => {
  const { user, loading: authLoading } = useAuth();
  const { therapist, loading: therapistLoading, refreshing, error, refetch } = useTherapist();
  const [retryError, setRetryError] = React.useState(false);
  const [retryBusy, setRetryBusy] = React.useState(false);

  if (authLoading || therapistLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50" dir="rtl">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return <Navigate to="/auth" replace />;

  // A failed DB lookup is unknown authorization, not a non-admin result.
  if (error || !therapist) {
    const retry = async () => {
      setRetryError(false);
      setRetryBusy(true);
      try {
        const result = await refetch();
        setRetryError(Boolean(result.error));
      } catch {
        setRetryError(true);
      } finally {
        setRetryBusy(false);
      }
    };
    return (
      <div className="min-h-screen flex items-center justify-center p-6" dir="rtl">
        <div className="max-w-md text-center space-y-4">
          <AlertCircle className="w-10 h-10 mx-auto text-muted-foreground" />
          <h1 className="text-xl font-bold">לא ניתן לאמת הרשאת מנהל</h1>
          <p className="text-muted-foreground">הגישה נחסמה עד שניתן יהיה לאמת את ההרשאה מול המערכת.</p>
          {retryError && <p role="alert" className="text-sm text-destructive">האימות נכשל. נסה שוב.</p>}
          <Button onClick={retry} disabled={refreshing || retryBusy} data-testid="retry-admin-profile">
            <RefreshCw className="w-4 h-4 ml-2" />
            נסה שוב
          </Button>
        </div>
      </div>
    );
  }

  // Authorization derives only from the server-controlled profile row.
  const isAdmin = therapist?.isAdmin === true;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;

  return <>{children}</>;
};
