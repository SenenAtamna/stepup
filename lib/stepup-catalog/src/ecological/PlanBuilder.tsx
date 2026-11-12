import { useState } from "react";
import type { EcoContext, EcoContribution, EcoDraft, EcoEnvironment, EcoInput, EcoPlan, EcoPlanContent } from "../ecological-types";
import { emptyEcoContext } from "../ecological-types";
import { SourceSelector } from "./SourceSelector";
import { GoalsEditor, type EcoGoalRow } from "./GoalsEditor";
import { ContextEditor } from "./ContextEditor";
import { PlanPreview } from "./PlanPreview";
import { errorMessage } from "./util";

type Mutate = (input: EcoInput) => Promise<EcoDraft | { ok: true }>;

export function PlanBuilder({ contributions, environments, domains, mutate, onSaved, reopen, latestVersion }: {
  contributions: EcoContribution[];
  environments: EcoEnvironment[];
  domains: Array<{ id: string; label: string }>;
  mutate: Mutate;
  onSaved: () => Promise<void>;
  reopen: EcoPlan | null;
  latestVersion: number;
}) {
  const [sourceIds, setSourceIds] = useState<string[]>(() => reopen ? reopen.content.sources.map((s) => s.id) : []);
  const [draft, setDraft] = useState<EcoPlanContent | null>(() => reopen?.content || null);
  const [draftSourceIds, setDraftSourceIds] = useState<string[]>(() => reopen ? reopen.content.sources.map((s) => s.id) : []);
  const [expectedVersion, setExpectedVersion] = useState<number>(reopen ? latestVersion : 0);
  const [context, setContext] = useState<EcoContext>(() => reopen ? { ...emptyEcoContext(), ...reopen.content.context } : emptyEcoContext());
  const [goals, setGoals] = useState<EcoGoalRow[]>(() => reopen ? (reopen.content.goals as EcoGoalRow[]) : []);
  const [busy, setBusy] = useState<"draft" | "save-draft" | "save-final" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [step, setStep] = useState<"sources" | "goals" | "context" | "preview">(reopen ? "goals" : "sources");

  const selectionChanged = draft !== null && (sourceIds.length !== draftSourceIds.length || sourceIds.some((id) => !draftSourceIds.includes(id)));
  const staleSelection = draftSourceIds.some((id) => !contributions.some((entry) => entry.id === id));

  const incompleteObjectives = goals.some((g) => (g.objectives || []).some((o) => !o.candidateId));

  const generate = async () => {
    setBusy("draft"); setError(null); setNotice(null);
    try {
      const res = await mutate({ action: "draft", sourceIds });
      if (!("content" in res)) throw new Error("השרת לא החזיר טיוטה");
      setGoals((current) => draft ? current.filter((goal) => res.content.candidates.some((item) => item.id === goal.candidateId))
        .map((goal) => ({ ...goal, objectives: goal.objectives?.filter((objective) => res.content.candidates.some((item) => item.id === objective.candidateId)) }))
        : res.content.goals);
      setDraft(res.content);
      setDraftSourceIds([...sourceIds]);
      setExpectedVersion(res.expectedVersion);
      setStep("goals");
      setNotice(`נוצרה טיוטה עם ${res.content.candidates.length} המלצות מועמדות. שדות ההקשר נשמרו; מטרות ללא מקור תקף הוסרו. יש לבדוק את הבחירה לפני שמירה.`);
    } catch (e) { setError(errorMessage(e, "יצירת הטיוטה נכשלה")); } finally { setBusy(null); }
  };

  const save = async (status: "draft" | "final") => {
    if (status === "final" && !window.confirm("לשמור כגרסה סופית? שדות חתימה ריקים יישארו ריקים לחתימה ידנית.")) return;
    setBusy(status === "final" ? "save-final" : "save-draft"); setError(null); setNotice(null);
    try {
      await mutate({ action: "plan", expectedVersion, configVersion: draft!.configVersion, sourceIds: draftSourceIds, context, goals, status });
      setExpectedVersion((v) => v + 1);
      setNotice(status === "final" ? "התוכנית נשמרה כגרסה סופית." : "הטיוטה נשמרה כגרסה חדשה.");
      await onSaved();
    } catch (e) { setError(errorMessage(e, "שמירת התוכנית נכשלה")); } finally { setBusy(null); }
  };

  const steps = [
    { id: "sources", label: `1. בחירת תצפיות (${sourceIds.length})` },
    { id: "goals", label: `2. מטרות (${goals.length})`, disabled: !draft },
    { id: "context", label: "3. הקשר וחתימות" },
    { id: "preview", label: "4. תצוגה מקדימה", disabled: !draft },
  ] as const;

  return <div className="eco-card" style={{ display: "grid", gap: 14 }} data-testid="eco-plan-builder">
    <div className="eco-head">
      <div>
        <h3 className="eco-h3">{reopen ? `עריכה מחדש של גרסה ${reopen.version}` : "בניית תוכנית משותפת"}</h3>
        <p className="eco-sub">ההמלצות נבנות מתוך מאגר JSON מאושר על סמך התצפיות שבחרת בלבד.</p>
      </div>
      {draft && <span className="eco-badge">גרסה צפויה {expectedVersion}</span>}
    </div>
    <div className="eco-tabs" role="tablist">
      {steps.map((s) => <button key={s.id} type="button" role="tab" className="eco-tab" aria-selected={step === s.id}
        disabled={"disabled" in s && s.disabled} onClick={() => setStep(s.id)} data-testid={`tab-step-${s.id}`}>{s.label}</button>)}
    </div>

    {step === "sources" && <>
      <SourceSelector contributions={contributions} selected={sourceIds} onChange={setSourceIds} environments={environments} domains={domains} />
      <div className="eco-row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="eco-btn eco-btn-primary" disabled={!sourceIds.length || busy !== null} onClick={() => void generate()} data-testid="button-generate-draft">
          {busy === "draft" ? "יוצר טיוטה..." : draft ? "יצירת טיוטה מחדש" : "יצירת טיוטת המלצות"}
        </button>
      </div>
    </>}

    {selectionChanged && <div className="eco-alert eco-alert-warn" data-testid="status-selection-changed">בחירת התצפיות השתנתה מאז יצירת הטיוטה. יש ליצור טיוטה מחדש לפני שמירה.</div>}
    {staleSelection && <div role="alert" className="eco-alert eco-alert-warn">מקור שנבחר עודכן או אינו מורשה עוד. יש לנקות את הבחירה ולבחור מקורות עדכניים לפני יצירת טיוטה מחדש.
      <button type="button" className="eco-btn eco-btn-sm" onClick={() => { setSourceIds([]); setStep("sources"); }}>בחירת מקורות מחדש</button>
    </div>}
    {draft && draft.gaps.length > 0 && step !== "preview" && <div className="eco-alert eco-alert-warn" data-testid="eco-gaps">
      <div><strong>פערים ותצפיות סותרות</strong><ul style={{ margin: "4px 0 0", paddingInlineStart: 18 }}>{draft.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul></div>
    </div>}

    {step === "goals" && draft && <GoalsEditor candidates={draft.candidates} goals={goals} onChange={setGoals} />}
    {step === "context" && <ContextEditor value={context} onChange={setContext} />}
    {step === "preview" && draft && <PlanPreview content={draft} context={context} goals={goals} domains={domains} />}

    {error && <div className="eco-alert eco-alert-err" role="alert" data-testid="error-plan">{error}</div>}
    {notice && <div className="eco-alert eco-alert-ok" role="status" data-testid="status-plan">{notice}</div>}

    {draft && <div className="eco-row" style={{ justifyContent: "flex-end", borderTop: "1px solid var(--eco-b)", paddingTop: 12 }}>
      <button type="button" className="eco-btn" disabled={busy !== null || selectionChanged || staleSelection || incompleteObjectives} onClick={() => void save("draft")} data-testid="button-save-plan-draft">
        {busy === "save-draft" ? "שומר..." : "שמירה כטיוטה"}
      </button>
      <button type="button" className="eco-btn eco-btn-primary" disabled={busy !== null || selectionChanged || staleSelection || incompleteObjectives || goals.length === 0} onClick={() => void save("final")} data-testid="button-save-plan-final">
        {busy === "save-final" ? "שומר..." : "שמירה כגרסה סופית"}
      </button>
    </div>}
  </div>;
}
