import React, { Suspense } from "react";
import { Outlet } from "react-router-dom";
import DashboardLayout from "@/components/DashboardLayout";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { ContentLoader } from "@/components/PageLoader";
import { useTherapist } from "@/hooks/use-therapist";

/**
 * Persistent therapist chrome. Child routes render through <Outlet /> so
 * moving between dashboard / child / helpers does not remount the sidebar
 * or drop in-progress UI state in the shell.
 */
export default function TherapistShell() {
  const { therapist, refetch } = useTherapist();

  return (
    <DashboardLayout therapist={therapist} onProfileUpdate={refetch}>
      <RouteErrorBoundary>
        <Suspense fallback={<ContentLoader />}>
          <Outlet />
        </Suspense>
      </RouteErrorBoundary>
    </DashboardLayout>
  );
}
