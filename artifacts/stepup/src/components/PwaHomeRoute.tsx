import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import PageLoader from "@/components/PageLoader";
import { isStandalonePwa } from "@/lib/pwa";
import Index from "@/pages/Index";

export default function PwaHomeRoute() {
  const location = useLocation();

  if (new URLSearchParams(location.search).get("install") === "1") {
    return <Navigate to="/install" replace />;
  }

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
