// Development-only Vite entry. Not imported by the production application.
// In-memory records, no Supabase client and no production database writes.
import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { EcologicalPanel } from "@workspace/stepup-catalog/ecological-panel";
import { ECO_QUESTIONNAIRES, KINDERGARTEN_ENVIRONMENTS } from "@workspace/stepup-catalog/ecological-questionnaires";
import { emptyEcoContext, type EcoContribution, type EcoPlan, type EcoTransport, type EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import { STEPUP_LOGO_SRC } from "../src/components/BrandMark";

const records: EcoContribution[] = [];
const plans: EcoPlan[] = [];
function App() {
  const [actor, setActor] = useState("teacher");
  const transport = useMemo<EcoTransport>(() => {
    const own = () => records.filter((r) => actor === "manager" || r.author_id === actor);
    return {
      async load(year, period): Promise<EcoWorkspace> {
        const profession = actor === "teacher" ? "kindergarten_teacher" : "occupational_therapist";
        return { manager: actor === "manager", canContribute: actor !== "manager", profession,
          currentUserId: actor, organizationId: "fixture", child: { name: "ילד בדיקה מבודד", age: 6 },
          questionnaire: actor !== "manager" ? ECO_QUESTIONNAIRES[profession] : null,
          domains: actor === "therapist" ? [{ id: "ot_sensory_regulation", label: "ויסות חושי" }] : [],
          contributions: own().filter((r) => r.school_year === year && r.period === period),
          plans: plans.filter((r) => r.school_year === year && r.period === period),
          environments: KINDERGARTEN_ENVIRONMENTS, configVersion: 0, team: [] };
      },
      async mutate(year, period, input) {
        if (input.action === "contribution") {
          const current = records.find((r) => r.author_id === actor && r.school_year === year && r.period === period);
          if ((current?.version || 0) !== input.expectedVersion) throw new Error("גרסה השתנתה");
          if (current) records.splice(records.indexOf(current), 1);
          records.push({ id: `${actor}-${input.expectedVersion + 1}`, organization_id: "fixture", child_id: "fixture-child",
            author_id: actor, author_name: actor === "teacher" ? "גננת בדיקה" : "מרפאה בעיסוק בדיקה",
            profession: actor === "teacher" ? "kindergarten_teacher" : "occupational_therapist", version: input.expectedVersion + 1,
            school_year: year, period, created_at: new Date().toISOString(), content: structuredClone(input.content) });
          return { ok: true };
        }
        if (actor !== "manager") throw new Error("אסור");
        if (input.action === "draft") return { expectedVersion: plans[0]?.version || 0, content: {
          schemaVersion: 1, configVersion: 0, context: emptyEcoContext(), goals: [],
          // Actual approved JSON activity text; this harness does not simulate AI.
          candidates: [{ id: "fixture-approved-ot", profession: "occupational_therapist", domainId: "ot_sensory_regulation",
            domainLabel: "ויסות חושי ומוכנות לישיבה ולמידה", goal: "אפשרות לתנועה עדינה תוך כדי שמירה על קשב למורה",
            activity: "התאמת ישיבה דינמית", materials: "כרית פיתה קוצנית, גומיית כוח ברגלי הכיסא, כדור פיזיו לישיבה",
            adaptations: [], source: "approved JSON fixture", ageMin: 4, ageMax: 12,
            evidenceContributionIds: input.sourceIds.filter((id) => id.startsWith("therapist")) }],
          sources: structuredClone(records.filter((r) => input.sourceIds.includes(r.id))),
          environments: KINDERGARTEN_ENVIRONMENTS, child: { name: "ילד בדיקה מבודד", age: 6 },
          gaps: ["בדיקת ממשק מבודדת — לא הופעל AI ולא נשמר מידע אמיתי."] } };
        if (input.action === "plan") {
          const draft = await this.mutate(year, period, { action: "draft", sourceIds: input.sourceIds });
          if (!("content" in draft)) throw new Error("Missing fixture content");
          if ((plans[0]?.version || 0) !== input.expectedVersion) throw new Error("גרסה השתנתה");
          plans.unshift({ id: `plan-${plans.length + 1}`, version: plans.length + 1, school_year: year, period,
            status: input.status, created_at: new Date().toISOString(), author_name: "מנהלת בדיקה",
            content: { ...draft.content, context: structuredClone(input.context), goals: structuredClone(input.goals) } });
          return { ok: true };
        }
        throw new Error("Not part of fixture journey");
      },
      async download() {
        const response = await fetch("./ecological-fixture.docx");
        if (!response.ok) throw new Error("Run ecological DOCX fixture test first");
        const blob = await response.blob(); const url = URL.createObjectURL(blob);
        const a = document.createElement("a"); a.href = url; a.download = "StepUp-ecological-fixture.docx"; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      async sendDelivery(planId) {
        return { id: "fixture-delivery", planId, status: "sent", sentAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), attemptCount: 1 };
      },
      async revokeDelivery(planId) {
        return { id: "fixture-delivery", planId, status: "revoked", sentAt: null,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), attemptCount: 1 };
      },
    };
  }, [actor]);
  return <main style={{ maxWidth: 1100, margin: "20px auto", fontFamily: "Arial" }}>
    <h1>בדיקת ממשק מבודדת — ללא נתוני אמת</h1>
    <label>תפקיד בדיקה <select value={actor} onChange={(event) => setActor(event.target.value)}>
      <option value="teacher">גננת</option><option value="therapist">מרפאה בעיסוק</option><option value="manager">מנהלת</option>
    </select></label>
    <EcologicalPanel key={actor} organizationId="fixture" childId="fixture-child" transport={transport} logoSrc={STEPUP_LOGO_SRC} />
  </main>;
}
createRoot(document.getElementById("root")!).render(<App />);
