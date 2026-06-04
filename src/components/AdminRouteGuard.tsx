import React, { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/components/AuthProvider";
import { useTherapist } from "@/hooks/use-therapist";
import { Loader2 } from "lucide-react";

export const AdminRouteGuard = ({ children }: { children: React.ReactNode }) => {
  const { user, loading: authLoading } = useAuth();
  const { therapist, loading: therapistLoading } = useTherapist();
  const navigate = useNavigate();

  useEffect(() => {
    if (!authLoading && !therapistLoading) {
      if (!user) {
        navigate("/auth");
      } else if (!therapist?.isAdmin) {
        navigate("/dashboard");
      }
    }
  }, [authLoading, therapistLoading, user, therapist, navigate]);

  if (authLoading || therapistLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50" dir="rtl">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user || !therapist?.isAdmin) {
    return null;
  }

  return <>{children}</>;
};
