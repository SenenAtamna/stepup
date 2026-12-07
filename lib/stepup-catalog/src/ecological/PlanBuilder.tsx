import { useRef, useState } from "react";
import { useEcoEditor } from "./UnsavedChanges";
import type { EcoApprovedGoalOption, EcoContext, EcoContribution, EcoDraft, EcoEnvironment, EcoGoalProposal, EcoInput, EcoPlan, EcoPlanContent } from "../ecological-types";
import { emptyEcoContext } from "../ecological-types";
import { SourceSelector } from "./SourceSelector";
import { GoalsEditor, type EcoGoalRow } from "./GoalsEditor";
import { ContextEditor } from "./ContextEditor";
import { PlanPreview } from "./PlanPreview";
import { errorMessage } from "./util";
import {
  adaptEcologicalTextForAge,
  duplicateGoalMeasurementIndexes,
  isEarlyChildhoodContext,
  requiresDistinctGoalMeasurements,
} from "../ecological-output-guidance";

type Mutate = (input: EcoInput) => Promise<EcoDraft | { ok: true }>;

export function PlanBuilder({ contributions, environments, domains, overarchingGoals, goalProposals = [], goalHistoryOptions = [], mutate, onSaved, reopen, latestVersion, childAge, settingType, privateScope = false }: {
  contributions: EcoContribution[];
  environments: EcoEnvironment[];
  domains: Array<{ id: string; label: string }>;
  overarchingGoals: Array<{ id: string; label: string; status: string }>;
  goalProposals?: EcoGoalProposal[];
  goalHistoryOptions?: EcoApprovedGoalOption[];
  mutate: Mutate;
  onSaved: () => Promise<void>;
  reopen: EcoPlan | null;
  latestVersion: number;
  childAge: number | null;
  settingType?: string;
  privateScope?: boolean;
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
  const snapshot = JSON.stringify({ sourceIds, draft, draftSourceIds, context, goals });
  const baseline = useRef(snapshot);
  const liveSnapshot = useRef(snapshot);
  liveSnapshot.current = snapshot;
  const operation = useRef(false);

  const selectionChanged = draft !== null && (sourceIds.length !== draftSourceIds.length || sourceIds.some((id) => !draftSourceIds.includes(id)));
  const staleSelection = draftSourceIds.some((id) => !contributions.some((entry) => entry.id === id));

  const incompleteObjectives = goals.some((g) => (g.objectives || []).some((o) => !o.candidateId));
  const goalsMissingThreeObjectives = goals.some((goal) => (goal.objectives || []).length !== 3);
  const requiresThreeObjectives = isEarlyChildhoodContext(draft?.child.age ?? childAge, draft?.educationalSettingType ?? settingType);
  const goalsMissingEnvironment = goals.some((goal) => !goal.environmentIds?.length);
  const goalsMissingTimeline = requiresThreeObjectives && goals.some((goal) =>
    !goal.timeline.trim() || (goal.objectives || []).some((objective) => !objective.timeline.trim()));
  const goalsMissingEvaluation = goals.some((goal) =>
    !goal.evaluation.trim() || (goal.objectives || []).some((objective) => !objective.evaluation.trim()));
  const duplicateGoalMeasures = requiresDistinctGoalMeasurements(childAge, settingType)
    ? duplicateGoalMeasurementIndexes(goals)
    : [];
  const goalsHaveDuplicateMeasures = duplicateGoalMeasures.length > 0;

  const generate = async () => {
    if (operation.current) return;
    operation.current = true;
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
      setNotice(`נוצרה טיוטה עם ${res.content.candidates.filter((candidate) => !candidate.parentCandidateId).length} המלצות מועמדות. שדות ההקשר נשמרו; מטרות ללא מקור תקף הוסרו. יש לבדוק את הבחירה לפני שמירה.`);
    } catch (e) { setError(errorMessage(e, "יצירת הטיוטה נכשלה")); } finally { operation.current = false; setBusy(null); }
  };

  const save = async (status: "draft" | "final") => {
    if (operation.current) throw new Error("פעולה כבר מתבצעת. יש להמתין ולנסות שוב.");
    if (!draft || selectionChanged || staleSelection || incompleteObjectives || (status === "final" && (
      goalsMissingEnvironment || goalsMissingTimeline || goalsMissingEvaluation || goalsHaveDuplicateMeasures
      || (requiresThreeObjectives && goalsMissingThreeObjectives)
    ))) {
      throw new Error("יש ליצור טיוטה מהמקורות העדכניים ולבדוק את המטרות והיעדים לפני שמירה. ניתן להישאר בעריכה.");
    }
    if (status === "final" && !window.confirm("לשמור כגרסה סופית? שדות חתימה ריקים יישארו ריקים לחתימה ידנית.")) return;
    operation.current = true;
    setBusy(status === "final" ? "save-final" : "save-draft"); setError(null); setNotice(null);
    try {
      await mutate({ action: "plan", expectedVersion, configVersion: draft!.configVersion, sourceIds: draftSourceIds, context, goals, status });
      setExpectedVersion((v) => v + 1);
      baseline.current = snapshot;
      setNotice(status === "final" ? "התוכנית נשמרה כגרסה סופית." : "הטיוטה נשמרה כגרסה חדשה.");
      await onSaved();
    } catch (e) { setError(errorMessage(e, "שמירת התוכנית נכשלה")); throw e; } finally { operation.current = false; setBusy(null); }
  };
  useEcoEditor("plan", {
    dirty: () => liveSnapshot.current !== baseline.current,
    save: () => save("draft"),
    discard: () => {
      const value = JSON.parse(baseline.current);
      liveSnapshot.current = baseline.current;
      setSourceIds(value.sourceIds); setDraft(value.draft); setDraftSourceIds(value.draftSourceIds);
      setContext(value.context); setGoals(value.goals);
    },
  }, snapshot + busy);

  const steps = [
    { id: "sources", label: `1. בחירת תצפיות (${sourceIds.length})` },
    { id: "goals", label: `2. מטרות (${goals.length})`, disabled: !draft },
    { id: "context", label: "3. הקשר וחתימות" },
    { id: "preview", label: "4. תצוגה מקדימה", disabled: !draft },
  ] as const;

  return <div className="eco-card" style={{ display: "grid", gap: 14 }} data-testid="eco-plan-builder">
    <div className="eco-head">
      <div>
          <h3 className="eco-h3">{reopen ? `עריכה מחדש של גרסה ${reopen.version}` : privateScope ? "בניית תל״א אקולוגית פרטית" : "בניית תוכנית משותפת"}</h3>
        <p className="eco-sub">ההמלצות נבנות מתוך מאגר JSON מאושר על סמך התצפיות שבחרת בלבד.</p>
      </div>
      {draft && <span className="eco-badge">גרסה צפויה {expectedVersion}</span>}
    </div>
    <div className="eco-tabs eco-step-tabs" role="tablist" aria-label="שלבי בניית התוכנית">
      {steps.map((s) => <button key={s.id} type="button" role="tab" className="eco-tab" aria-selected={step === s.id}
        disabled={"disabled" in s && s.disabled} onClick={() => setStep(s.id)} data-testid={`tab-step-${s.id}`}>{s.label}</button>)}
    </div>

    {step === "sources" && <>
      <section className="eco-criteria" aria-labelledby="eco-criteria-title" data-testid="eco-plan-criteria">
        <h4 id="eco-criteria-title">{privateScope ? "מה צריך כדי לבנות תל״א אקולוגית פרטית?" : "מה צריך כדי לבנות תוכנית משותפת?"}</h4>
        <ol>
          <li>לפחות תצפית אחת שמורה לילד/ה, לשנת הלימודים ולתקופה שנבחרו.</li>
          <li>{privateScope ? "בעל/ת התיק מסמן/ת את התצפיות שייכללו. כל תצפית נשמרת בנפרד תחת המקצוע והאדם שתיעדו אותה." : "מסמנים את התצפיות שרוצים לשלב. כל תצפית נשמרת בנפרד תחת המקצוע והאדם שתיעדו אותה."}</li>
          <li>{privateScope ? "המערכת מציעה התאמות מתוך מאגר ה־JSON המאושר בלבד, לפי גיל הילד/ה והתחומים שנבחרו. פערים או מידע חסר מוצגים לבדיקה." : "המערכת מציעה התאמות מתוך מאגר ה־JSON המאושר בלבד, לפי גיל הילד/ה והתחומים שתועדו. פערים או מידע חסר מוצגים לבדיקה."}</li>
          <li>{privateScope ? "בעל/ת התיק בודק/ת ובוחר/ת מטרות. לשמירה כגרסה סופית נדרשים גם תאריך ישיבה וצוות." : "המנהל/ת בודק/ת ובוחר/ת מטרות. לשמירה כגרסה סופית נדרשים גם תאריך ישיבה וצוות."}</li>
        </ol>
        <p>המערכת לא ממציאה תצפיות, מטרות או חתימות, ולא מאשרת תוכנית במקומך.</p>
      </section>
       <SourceSelector contributions={contributions} selected={sourceIds} onChange={setSourceIds} environments={environments} domains={domains} childAge={childAge} settingType={settingType} goalOptions={goalHistoryOptions} />
      <div className="eco-generate-actions">
        {!sourceIds.length && <p id="eco-draft-disabled-reason" className="eco-muted" role="status" data-testid="draft-disabled-reason">
          {contributions.length === 0
            ? "הכפתור יופעל אחרי שאיש/ת צוות משויך/ת או הגננת שהוגדרה ישמרו תצפית לתקופה הזו."
            : "כדי להמשיך, סמנו לפחות תצפית שמורה אחת מהרשימה."}
        </p>}
        <button type="button" className="eco-btn eco-btn-primary" disabled={!sourceIds.length || busy !== null}
          aria-describedby={!sourceIds.length ? "eco-draft-disabled-reason" : undefined}
          onClick={() => void generate()} data-testid="button-generate-draft">
          {busy === "draft" ? "יוצר טיוטה..." : draft ? "יצירת טיוטה מחדש" : "יצירת טיוטת המלצות"}
        </button>
      </div>
    </>}

    {selectionChanged && <div className="eco-alert eco-alert-warn" data-testid="status-selection-changed">בחירת התצפיות השתנתה מאז יצירת הטיוטה. יש ליצור טיוטה מחדש לפני שמירה.</div>}
    {staleSelection && <div role="alert" className="eco-alert eco-alert-warn">מקור שנבחר עודכן או אינו מורשה עוד. יש לנקות את הבחירה ולבחור מקורות עדכניים לפני יצירת טיוטה מחדש.
      <button type="button" className="eco-btn eco-btn-sm" onClick={() => { setSourceIds([]); setStep("sources"); }}>בחירת מקורות מחדש</button>
    </div>}
    {draft && draft.gaps.length > 0 && step !== "preview" && <div className="eco-alert eco-alert-warn" data-testid="eco-gaps">
       <div><strong>פערים ותצפיות סותרות</strong><ul style={{ margin: "4px 0 0", paddingInlineStart: 18 }}>{draft.gaps.map((g, i) => <li key={i}>{adaptEcologicalTextForAge(g, draft.child.age, draft.educationalSettingType)}</li>)}</ul></div>
    </div>}

    {step === "goals" && draft && <GoalsEditor candidates={draft.candidates} goals={goals} environments={draft.environments} overarchingGoals={overarchingGoals} goalProposals={goalProposals} childAge={draft.child.age} settingType={draft.educationalSettingType} sources={draft.sources} profileFallbacks={draft.professionalProfileFallbacks} onChange={setGoals} />}
     {step === "context" && <ContextEditor value={context} onChange={setContext} childAge={draft?.child.age ?? childAge} settingType={draft?.educationalSettingType ?? settingType} />}
    {step === "preview" && draft && <PlanPreview content={draft} context={context} goals={goals} domains={domains} overarchingGoals={overarchingGoals} />}

    {error && <div className="eco-alert eco-alert-err" role="alert" data-testid="error-plan">{error}</div>}
    {notice && <div className="eco-alert eco-alert-ok" role="status" data-testid="status-plan">{notice}</div>}
    {draft && step === "goals" && goals.length > 0 && goalsMissingEvaluation && <p className="eco-alert eco-alert-warn" role="status" data-testid="evaluation-required">
      לפני שמירה כגרסה סופית יש למלא מדד הערכה לכל מטרה ולכל יעד קצר שנוסף. אפשר לשמור טיוטה גם לפני השלמת המדדים.
    </p>}
    {draft && step === "goals" && goals.length > 0 && goalsMissingTimeline && <p className="eco-alert eco-alert-warn" role="status" data-testid="timeline-required">
      לפני שמירה כגרסה סופית יש לציין לוח זמנים לכל מטרה ולכל אחד משלושת היעדים הקצרים.
    </p>}
    {draft && step === "goals" && goalsHaveDuplicateMeasures && <p className="eco-alert eco-alert-warn" role="status" data-testid="duplicate-goal-evaluations">
      לפני שמירה כגרסה סופית יש לנסח מדד הצלחה ייחודי לכל מטרה. אפשר לשמור טיוטה גם בזמן העריכה.
    </p>}
    {draft && step === "goals" && requiresThreeObjectives
      && goalsMissingThreeObjectives && <p className="eco-alert eco-alert-warn" role="status" data-testid="three-objectives-required">
        לפני שמירה כגרסה סופית נדרשים בדיוק שלושה יעדים קצרים לכל מטרה, ולכל אחד מדד הצלחה ולוח זמנים. נוסחים חדשים שנמצאים בבדיקה אינם נחשבים מאושרים.
      </p>}

    {draft && <div className="eco-row" style={{ justifyContent: "flex-end", borderTop: "1px solid var(--eco-b)", paddingTop: 12 }}>
      <button type="button" className="eco-btn" disabled={busy !== null || selectionChanged || staleSelection || incompleteObjectives} onClick={() => void save("draft").catch(() => {})} data-testid="button-save-plan-draft">
        {busy === "save-draft" ? "שומר..." : "שמירה כטיוטה"}
      </button>
        <button type="button" className="eco-btn eco-btn-primary" disabled={busy !== null || selectionChanged || staleSelection || incompleteObjectives || goalsMissingEnvironment || goalsMissingTimeline || goalsMissingEvaluation || goalsHaveDuplicateMeasures || (requiresThreeObjectives && goalsMissingThreeObjectives) || goals.length === 0} onClick={() => void save("final").catch(() => {})} data-testid="button-save-plan-final">
        {busy === "save-final" ? "שומר..." : "שמירה כגרסה סופית"}
      </button>
    </div>}
  </div>;
}
