import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { emptyEcoContext, type EcoPlan, type EcoTransport, type EcoWorkspace } from "../../../../../lib/stepup-catalog/src/ecological-types";
import { EcologicalPanel } from "../../../../../lib/stepup-catalog/src/ecological/EcologicalPanel";

function savedPlan(id: string, version: number, year: string, period: string, label: string): EcoPlan {
  const content = {
    schemaVersion: 1,
    configVersion: 1,
    context: { ...emptyEcoContext(), team: label },
    child: { name: label, age: 5 },
    candidates: [],
    goals: [],
    sources: [],
    environments: [],
    gaps: [],
  } as EcoPlan["content"];
  return {
    id,
    version,
    school_year: year,
    period,
    status: "final",
    created_at: `2026-11-${version === 1 ? "10" : "12"}T10:00:00Z`,
    author_name: "צוות בדיקה",
    content,
  };
}

function makeWorkspace(organizationId: string, childId: string, year: string, period: string): EcoWorkspace {
  const contextLabel = `${organizationId}-${childId}-${year}-${period}`;
  return {
    manager: false,
    canContribute: false,
    profession: null,
    currentUserId: "ecological-comparison-browser-user",
    organizationId,
    child: { name: `ילד בדיקה ${childId}`, age: 5 },
    questionnaire: null,
    domains: [],
    contributions: [],
    plans: [
      savedPlan(`${contextLabel}-old`, 1, year, period, `${contextLabel} קודם`),
      savedPlan(`${contextLabel}-middle`, 2, year, period, `${contextLabel} אמצעי`),
      savedPlan(`${contextLabel}-new`, 3, year, period, `${contextLabel} חדש`),
    ],
    overarchingGoals: [],
    environments: [],
    configVersion: 1,
    team: [],
  };
}

function BrowserFixture() {
  const [organizationId, setOrganizationId] = useState("browser-org-a");
  const [childId, setChildId] = useState("browser-child-a");
  const transport = useMemo<EcoTransport>(() => ({
    load: async (year, period) => makeWorkspace(organizationId, childId, year, period),
    mutate: async () => ({ ok: true }),
    download: async () => {},
    sendDelivery: async (planId) => ({
      id: `delivery-${planId}`,
      planId,
      status: "sent",
      sentAt: "2026-11-12T10:00:00Z",
      expiresAt: "2026-11-19T10:00:00Z",
      attemptCount: 1,
    }),
    revokeDelivery: async (planId) => ({
      id: `delivery-${planId}`,
      planId,
      status: "revoked",
      sentAt: null,
      expiresAt: "2026-11-19T10:00:00Z",
      attemptCount: 1,
    }),
  }), [organizationId, childId]);
  const contextKey = `${organizationId}:${childId}`;

  return <>
    <nav aria-label="הקשר בדיקה">
      <button type="button" data-testid="switch-fixture-child" onClick={() => setChildId("browser-child-b")}>מעבר לילד אחר</button>
      <button type="button" data-testid="switch-fixture-organization" onClick={() => setOrganizationId("browser-org-b")}>מעבר לארגון אחר</button>
    </nav>
    <EcologicalPanel
      key={contextKey}
      userId="ecological-comparison-browser-user"
      organizationId={organizationId}
      childId={childId}
      transport={transport}
    />
  </>;
}

createRoot(document.getElementById("root")!).render(<BrowserFixture />);
