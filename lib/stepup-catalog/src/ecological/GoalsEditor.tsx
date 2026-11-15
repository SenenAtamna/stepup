import type { EcoCandidate, EcoEnvironment, EcoGoal } from "../ecological-types";
import { ECO_QUESTIONNAIRES } from "../ecological-questionnaires.generated";
import {
  adaptEcologicalCandidateForAge,
  adaptEcologicalTextForAge,
  EARLY_CHILDHOOD_OUTPUT,
  duplicateGoalMeasurementIndexes,
  isEarlyChildhoodContext,
  measurementExampleNotice,
  measurementExamplesForProfession,
  measurementGuidanceForProfession,
  requiresQuantitativeSuccessIndicators,
} from "../ecological-output-guidance";
import { MAX_GOALS, MAX_SHORT } from "./util";

export type EcoObjective = { candidateId: string; timeline: string; evaluation: string };
/** Long-term goal with optional short-term objectives, all chosen from the approved candidate corpus. */
export type EcoGoalRow = EcoGoal & { objectives?: EcoObjective[] };
const MAX_OBJECTIVES = 30;

export function GoalsEditor({ candidates, goals, environments, overarchingGoals, childAge, settingType, onChange }: {
  candidates: EcoCandidate[];
  goals: EcoGoalRow[];
  environments: EcoEnvironment[];
  overarchingGoals: Array<{ id: string; label: string; status: string }>;
  childAge: number | null;
  settingType?: string;
  onChange: (goals: EcoGoalRow[]) => void;
}) {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const earlyChildhood = isEarlyChildhoodContext(childAge, settingType);
  const duplicateGoalIndexes = new Set(
    earlyChildhood ? duplicateGoalMeasurementIndexes(goals) : [],
  );
  const displayCandidate = (candidate: EcoCandidate) => adaptEcologicalCandidateForAge(candidate, childAge, settingType);
  const add = (candidateId: string) => { if (goals.length < MAX_GOALS) onChange([...goals, { candidateId, timeline: "", evaluation: "", environmentIds: [], earlyChildhoodSupportIds: [] }]); };
  const update = (i: number, p: Partial<EcoGoalRow>) => onChange(goals.map((g, j) => (j === i ? { ...g, ...p } : g)));
  const grouped = candidates.reduce<Record<string, EcoCandidate[]>>((acc, c) => {
    const domain = displayCandidate(c).domainLabel;
    (acc[domain] ||= []).push(c);
    return acc;
  }, {});

  return <div style={{ display: "grid", gap: 14 }}>
    <div>
      <p className="eco-label">המלצות מועמדות ({candidates.length})</p>
      {candidates.length === 0 ? <p className="eco-alert eco-alert-warn" style={{ margin: 0 }} data-testid="empty-candidates">לא נמצאו המלצות תואמות לתחומים ולראיות שבתצפיות שנבחרו.</p>
        : Object.entries(grouped).map(([domain, list]) => <details key={domain} className="eco-section" open>
          <summary><span>{domain}</span><span className="eco-badge">{list.length}</span></summary>
          <div className="eco-section-body" style={{ gap: 10 }}>{list.map((c) => {
            const shown = displayCandidate(c);
            const measurementGuidance = c.measurementGuidance?.length
              ? c.measurementGuidance
              : measurementGuidanceForProfession(c.profession);
            const used = goals.filter((g) => g.candidateId === c.id).length;
            return <div key={c.id} className="eco-source" data-testid={`candidate-${c.id}`}>
              <div className="eco-row" style={{ justifyContent: "space-between" }}>
                <strong>{shown.goal}</strong>
                <button type="button" className="eco-btn eco-btn-sm" disabled={goals.length >= MAX_GOALS} onClick={() => add(c.id)} data-testid={`button-add-candidate-${c.id}`}>{used ? `נוספה (${used}) · הוספה נוספת` : "הוספה לתוכנית"}</button>
              </div>
              <dl className="eco-kv">
                <dt>פעילות</dt><dd>{shown.activity}</dd>
                <dt>חומרים</dt><dd>{shown.materials || "—"}</dd>
                <dt>התאמות</dt><dd>{shown.adaptations.join(" · ") || "—"}</dd>
                {measurementGuidance.length > 0 && <><dt>כיווני מדידה</dt><dd>{measurementGuidance.join(" · ")}</dd></>}
                 <dt>תחום מקצועי</dt><dd className="eco-muted">{ECO_QUESTIONNAIRES[c.profession]?.profession || "איש/אשת צוות"} · גילאים {c.ageMin}-{c.ageMax}</dd>
              </dl>
            </div>;
          })}</div>
        </details>)}
    </div>
    <div>
      <p className="eco-label">מטרות בתוכנית ({goals.length})</p>
      {earlyChildhood && <div className="eco-alert eco-alert-warn" data-testid="distinct-goal-measurements">
        <strong>מדד הצלחה נפרד לכל מטרה</strong>
        <p style={{ margin: "4px 0" }}>{EARLY_CHILDHOOD_OUTPUT.goal_measurement_rules.notice}</p>
        <p style={{ margin: 0 }}>כיוונים אפשריים: {EARLY_CHILDHOOD_OUTPUT.goal_measurement_rules.dimensions.join(" · ")}. יש לבחור רק מדד שניתן לבסס על תיעוד בפועל.</p>
      </div>}
      {requiresQuantitativeSuccessIndicators(settingType) && <div className="eco-alert eco-alert-warn" data-testid="kindergarten-smart-goal-requirements">
        <strong>לפני אישור התוכנית</strong>
        <p style={{ margin: "4px 0 0" }}>לכל מטרה נדרש לפחות יעד קצר אחד ומדד מספרי מבוסס תיעוד. אפשר למדוד משך, תדירות או הצלחה מתוך מספר הזדמנויות. יש לציין גם תקופת יעד.</p>
        <p style={{ margin: "4px 0 0" }}>יוצגו רק דרכי פעולה ממקצועות שנבחרו מתוך ההמלצות המאושרות; אין צורך להוסיף מקצוע שאינו רלוונטי.</p>
      </div>}
      {goals.length === 0 ? <p className="eco-empty" style={{ margin: 0 }}>טרם נוספו מטרות. בחרו המלצות מהרשימה.</p>
        : <div style={{ display: "grid", gap: 10 }}>{goals.map((g, i) => {
          const c = byId.get(g.candidateId);
          const shown = c ? displayCandidate(c) : null;
          const measurementGuidance = c?.measurementGuidance?.length
            ? c.measurementGuidance
            : c ? measurementGuidanceForProfession(c.profession) : [];
          const selectedSupportIds = g.earlyChildhoodSupportIds ?? [];
          return <div key={i} className="eco-goal" data-testid={`goal-row-${i}`}>
            <div className="eco-row" style={{ justifyContent: "space-between" }}>
              <strong>{i + 1}. {shown ? shown.goal : <span style={{ color: "var(--eco-err)" }}>המלצה {g.candidateId} אינה בטיוטה הנוכחית</span>}</strong>
              <div className="eco-row">
                <button type="button" className="eco-btn eco-btn-ghost eco-btn-sm" disabled={i === 0} aria-label="העברה למעלה" onClick={() => { const n = [...goals]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }} data-testid={`button-goal-up-${i}`}>למעלה</button>
                <button type="button" className="eco-btn eco-btn-ghost eco-btn-sm eco-btn-danger" onClick={() => onChange(goals.filter((_, j) => j !== i))} data-testid={`button-remove-goal-${i}`}>הסרה</button>
              </div>
            </div>
            {shown && <p className="eco-muted" style={{ margin: 0 }}>{shown.domainLabel} · {shown.activity}</p>}
            <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 6 }}>
              <legend className="eco-label">באילו סביבות תחול המטרה?</legend>
              <div className="eco-row" style={{ justifyContent: "flex-start" }}>
                {environments.map((environment) => <label key={environment.id} className="eco-row" style={{ justifyContent: "flex-start", gap: 5 }}>
                  <input type="checkbox" checked={(g.environmentIds ?? []).includes(environment.id)} onChange={(event) => update(i, {
                    environmentIds: event.target.checked
                      ? [...new Set([...(g.environmentIds ?? []), environment.id])]
                      : (g.environmentIds ?? []).filter((id) => id !== environment.id),
                  })} data-testid={`checkbox-goal-environment-${i}-${environment.id}`} />
                  <span>{environment.label}</span>
                </label>)}
              </div>
              {!(g.environmentIds ?? []).length && <p className="eco-muted" style={{ color: "var(--eco-warn)", margin: 0 }}>יש לבחור לפחות סביבה אחת לפני שמירת התוכנית כגרסה סופית.</p>}
            </fieldset>
            <div style={{ display: "grid", gap: 7 }}>
              <p className="eco-label" style={{ margin: 0 }}>קישור למטרות־על מאושרות</p>
              {overarchingGoals.length ? overarchingGoals.map((goal) => <label key={goal.id} className="eco-row" style={{ justifyContent: "flex-start", alignItems: "flex-start" }}>
                <input type="checkbox" checked={(g.overarchingGoalIds ?? []).includes(goal.id)} onChange={(event) => update(i, {
                  overarchingGoalIds: event.target.checked
                    ? [...new Set([...(g.overarchingGoalIds ?? []), goal.id])]
                    : (g.overarchingGoalIds ?? []).filter((id) => id !== goal.id),
                })} data-testid={`checkbox-eco-overarching-${i}-${goal.id}`} />
                <span>{goal.label}{goal.status !== "פעילה" && <small className="eco-muted"> · {goal.status}</small>}</span>
              </label>) : <p className="eco-muted" style={{ margin: 0 }}>אין מטרות־על מאושרות לשנה הזו. הקישור אופציונלי ולא משפיע על המלצות מאגר המשאבים.</p>}
            </div>
            <div className="eco-grid2">
              <div><label className="eco-label" htmlFor={`timeline-${i}`}>לוח זמנים</label>
                <input id={`timeline-${i}`} className="eco-input" maxLength={MAX_SHORT} value={adaptEcologicalTextForAge(g.timeline, childAge, settingType)} onChange={(e) => update(i, { timeline: e.target.value })} data-testid={`input-goal-timeline-${i}`} /></div>
              <div><label className="eco-label" htmlFor={`evaluation-${i}`}>דרך הערכה</label>
                <input id={`evaluation-${i}`} className="eco-input" maxLength={MAX_SHORT} value={adaptEcologicalTextForAge(g.evaluation, childAge, settingType)} onChange={(e) => update(i, { evaluation: e.target.value })} data-testid={`input-goal-evaluation-${i}`} />
                {measurementGuidance.length > 0 && <p className="eco-muted" style={{ margin: "4px 0 0" }} data-testid={`measurement-guidance-${i}`}>
                  כיווני מדידה מתוך קובץ המקצוע: {measurementGuidance.join(" · ")}. יש להגדיר ערכים לפי תיעוד בפועל בלבד.
                </p>}
                 {duplicateGoalIndexes.has(i) && <p className="eco-alert eco-alert-err" role="alert" style={{ margin: "4px 0 0" }} data-testid={`duplicate-goal-measurement-${i}`}>
                   מדד זהה כבר מופיע במטרה קודמת. יש להתאים מדד נפרד לתחום ולתיעוד של מטרה זו.
                 </p>}
                {earlyChildhood && c && measurementExamplesForProfession(c.profession).length > 0 && <details className="eco-section" style={{ marginTop: 6 }} data-testid={`measurement-examples-${i}`}>
                  <summary>דוגמאות לניסוח מדד — להמחשה בלבד</summary>
                  <div className="eco-section-body" style={{ display: "grid", gap: 6 }}>
                    <p className="eco-muted" style={{ margin: 0 }}>{measurementExampleNotice()}</p>
                    <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                      {measurementExamplesForProfession(c.profession).map((example) => <li key={example}>{adaptEcologicalTextForAge(example, childAge, settingType)}</li>)}
                    </ul>
                  </div>
                </details>}
              </div>
            </div>
            {earlyChildhood && <details className="eco-section" data-testid={`early-childhood-supports-${i}`}>
              <summary>התאמות אפשריות לגיל הרך</summary>
              <div className="eco-section-body" style={{ display: "grid", gap: 8 }}>
                <p className="eco-muted" style={{ margin: 0 }}>{EARLY_CHILDHOOD_OUTPUT.support_selection_note}</p>
                {EARLY_CHILDHOOD_OUTPUT.support_options.map((support) => <label key={support.id} className="eco-row" style={{ justifyContent: "flex-start" }}>
                  <input type="checkbox" checked={selectedSupportIds.includes(support.id)} onChange={(event) => update(i, {
                    earlyChildhoodSupportIds: event.target.checked
                      ? [...new Set([...selectedSupportIds, support.id])]
                      : selectedSupportIds.filter((id) => id !== support.id),
                  })} data-testid={`checkbox-early-support-${i}-${support.id}`} />
                  <span>{support.label}</span>
                </label>)}
              </div>
            </details>}
            <div style={{ borderTop: "1px dashed var(--eco-b)", paddingTop: 8, display: "grid", gap: 8 }} data-testid={`objectives-${i}`}>
              <p className="eco-label" style={{ margin: 0 }}>יעדים לטווח קצר ({(g.objectives || []).length})</p>
              {(g.objectives || []).map((o, k) => {
                const setO = (p: Partial<EcoObjective>) => update(i, { objectives: (g.objectives || []).map((x, m) => m === k ? { ...x, ...p } : x) });
                const objectiveCandidate = byId.get(o.candidateId);
                const objectiveGuidance = objectiveCandidate?.measurementGuidance?.length
                  ? objectiveCandidate.measurementGuidance
                  : objectiveCandidate ? measurementGuidanceForProfession(objectiveCandidate.profession) : [];
                return <div key={k} className="eco-grid2" style={{ alignItems: "end" }}>
                  <div style={{ gridColumn: "1 / -1" }}><label className="eco-label" htmlFor={`obj-${i}-${k}`}>יעד {k + 1} (מתוך ההמלצות המאושרות)</label>
                    <select id={`obj-${i}-${k}`} className="eco-select" value={o.candidateId} onChange={(e) => setO({ candidateId: e.target.value })} data-testid={`select-objective-${i}-${k}`}>
                      <option value="">בחירת המלצה</option>
                       {candidates.map((c) => {
                         const shownOption = displayCandidate(c);
                         return <option key={c.id} value={c.id}>{shownOption.domainLabel} · {shownOption.goal}</option>;
                       })}
                    </select></div>
                  <div><label className="eco-label" htmlFor={`obj-t-${i}-${k}`}>לוח זמנים</label>
                    <input id={`obj-t-${i}-${k}`} className="eco-input" maxLength={MAX_SHORT} value={adaptEcologicalTextForAge(o.timeline, childAge, settingType)} onChange={(e) => setO({ timeline: e.target.value })} data-testid={`input-objective-timeline-${i}-${k}`} /></div>
                  <div className="eco-row" style={{ flexWrap: "nowrap" }}><div style={{ flex: 1 }}><label className="eco-label" htmlFor={`obj-e-${i}-${k}`}>דרך הערכה</label>
                    <input id={`obj-e-${i}-${k}`} className="eco-input" maxLength={MAX_SHORT} value={adaptEcologicalTextForAge(o.evaluation, childAge, settingType)} onChange={(e) => setO({ evaluation: e.target.value })} data-testid={`input-objective-evaluation-${i}-${k}`} />
                    {objectiveGuidance.length > 0 && <p className="eco-muted" style={{ margin: "4px 0 0" }}>כיווני מדידה: {objectiveGuidance.join(" · ")}</p>}
                     {earlyChildhood && objectiveCandidate && measurementExamplesForProfession(objectiveCandidate.profession).length > 0 && <details className="eco-section" style={{ marginTop: 6 }}>
                       <summary>דוגמאות לניסוח מדד — להמחשה בלבד</summary>
                       <div className="eco-section-body" style={{ display: "grid", gap: 6 }}>
                         <p className="eco-muted" style={{ margin: 0 }}>{measurementExampleNotice()}</p>
                         <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                           {measurementExamplesForProfession(objectiveCandidate.profession).map((example) => <li key={example}>{adaptEcologicalTextForAge(example, childAge, settingType)}</li>)}
                         </ul>
                       </div>
                     </details>}
                  </div>
                    <button type="button" className="eco-btn eco-btn-ghost eco-btn-sm eco-btn-danger" onClick={() => update(i, { objectives: (g.objectives || []).filter((_, m) => m !== k) })} data-testid={`button-remove-objective-${i}-${k}`}>הסרה</button></div>
                  {!o.candidateId && <p className="eco-muted" style={{ color: "var(--eco-warn)", margin: 0, gridColumn: "1 / -1" }}>יש לבחור המלצה מאושרת ליעד זה.</p>}
                </div>;
              })}
              <button type="button" className="eco-btn eco-btn-sm" style={{ justifySelf: "start" }} disabled={!candidates.length || (g.objectives || []).length >= MAX_OBJECTIVES}
                onClick={() => update(i, { objectives: [...(g.objectives || []), { candidateId: "", timeline: "", evaluation: "" }] })} data-testid={`button-add-objective-${i}`}>הוספת יעד לטווח קצר</button>
            </div>
          </div>;
        })}</div>}
      {goals.length >= MAX_GOALS && <p className="eco-muted">הגעתם למגבלת {MAX_GOALS} שורות.</p>}
    </div>
  </div>;
}
