// Dev-server-only page for the QA agent: the app's real CSS, toast host and
// gate message, with no sign-in or data.
import React, { useEffect } from "react";
import { createRoot } from "react-dom/client";
import "../src/index.css";
import { AppToaster } from "../src/components/AppToaster";
import { goalRecommendationGateMessage } from "../src/lib/goal-recommendation-gate";
import { showError } from "../src/utils/toast";

const message = goalRecommendationGateMessage(
  {
    code: "selected_profile_domains_incomplete",
    missingAge: false,
    missingDomainIds: ["a", "b", "c", "d"],
    requiresDomainSelection: false,
  },
  {
    a: "ויסות רגשי",
    b: "למידה והשתתפות אקדמית",
    c: "התנהגות, יוזמה ועצמאות",
    d: "עיבוד וויסות חושי",
  },
);

function Fixture() {
  useEffect(() => {
    // Wait for the toast host to subscribe.
    const timer = window.setTimeout(() => showError(message), 100);
    return () => window.clearTimeout(timer);
  }, []);
  return <AppToaster />;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
