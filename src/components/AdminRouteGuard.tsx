import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/components/AuthProvider";
import { useTherapist } from "@/hooks/use-therapist";
import { Loader2 } from "lucide-react";

export const AdminRouteGuard = ({ children }: { children: React.ReactNode }) => {
  const { user, loading: authLoading } = useAuth();
  const { therapist, loading: therapistLoading } = useTherapist();
  const navigate = useNavigate();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    console.log("[AdminRouteGuard] Auth loading:", authLoading, "Therapist loading:", therapistLoading);
    console.log("[AdminRouteGuard] User:", user?.id, "Therapist isAdmin:", therapist?.isAdmin);
    
    if (!authLoading && !therapistLoading) {
      setChecked(true);
      if (!user) {
        console.log("[AdminRouteGuard] No user, redirecting to /auth");
        navigate("/auth");
        return;
      }

      // Primary check: profile from useTherapist
      // Fallback check: user_metadata from auth signup
      const isAdminFromProfile = therapist?.isAdmin === true;
      const isAdminFromMeta = user.user_metadata?.is_admin === true;
      const isAdmin = isAdminFromProfile || isAdminFromMeta;

      console.log("[AdminRouteGuard] isAdmin from profile:", isAdminFromProfile, "from metadata:", isAdminFromMeta, "final:", isAdmin);

      if (!isAdmin) {
        console.log("[AdminRouteGuard] Not admin, redirecting to /dashboard");
        navigate("/dashboard");
      } else {
        console.log("[AdminRouteGuard] Admin confirmed, allowing access");
      }
    }
  }, [authLoading, therapistLoading, user, therapist, navigate]);

  if (authLoading || therapistLoading || !checked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50" dir="rtl">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  // Double-check admin status before rendering
  const isAdmin = therapist?.isAdmin === true || user?.user_metadata?.is_admin === true;
  if (!user || !isAdmin) {
    return null;
  }

  return <>{children}</>;
};
