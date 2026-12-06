import React from "react";
import { Navigate } from "react-router-dom";
import PageLoader from "@/components/PageLoader";
import { isStandalonePwa } from "@/lib/pwa";
import Index from "@/pages/Index";

export default function PwaHomeRoute() {
  if (isStandalonePwa()) {
    return (
      <>
        <PageLoader />
        <Navigate to="/dashboard" replace />
      </>
    );
  }

  return <Index />;
}
