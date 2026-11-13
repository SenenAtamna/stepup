import type { EcoCandidate, EcoGoal } from "../ecological-types";
import { MAX_GOALS, MAX_SHORT } from "./util";

export type EcoObjective = { candidateId: string; timeline: string; evaluation: string };
/** Long-term goal with optional short-term objectives, all chosen from the approved candidate corpus. */
export type EcoGoalRow = EcoGoal & { objectives?: EcoObjective[] };
const MAX_OBJECTIVES = 30;

export function GoalsEditor({ candidates, goals, overarchingGoals, onChange }: {
  candidates: EcoCandidate[];
  goals: EcoGoalRow[];
  overarchingGoals: Array<{ id: string; label: string; status: string }>;
  onChange: (goals: EcoGoalRow[]) => void;
}) {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const add = (candidateId: string) => { if (goals.length < MAX_GOALS) onChange([...goals, { candidateId, timeline: "", evaluation: "" }]); };
  const update = (i: number, p: Partial<EcoGoalRow>) => onChange(goals.map((g, j) => (j === i ? { ...g, ...p } : g)));
  const grouped = candidates.reduce<Record<string, EcoCandidate[]>>((acc, c) => { (acc[c.domainLabel] ||= []).push(c); return acc; }, {});

  return <div style={{ display: "grid", gap: 14 }}>
    <div>
      <p className="eco-label">המלצות מועמדות ({candidates.length})</p>
      {candidates.length === 0 ? <p className="eco-alert eco-alert-warn" style={{ margin: 0 }} data-testid="empty-candidates">לא נמצאו המלצות תואמות לתחומים ולראיות שבתצפיות שנבחרו.</p>
        : Object.entries(grouped).map(([domain, list]) => <details key={domain} className="eco-section" open>
          <summary><span>{domain}</span><span className="eco-badge">{list.length}</span></summary>
          <div className="eco-section-body" style={{ gap: 10 }}>{list.map((c) => {
            const used = goals.filter((g) => g.candidateId === c.id).length;
            return <div key={c.id} className="eco-source" data-testid={`candidate-${c.id}`}>
              <div className="eco-row" style={{ justifyContent: "space-between" }}>
                <strong>{c.goal}</strong>
                <button type="button" className="eco-btn eco-btn-sm" disabled={goals.length >= MAX_GOALS} onClick={() => add(c.id)} data-testid={`button-add-candidate-${c.id}`}>{used ? `נוספה (${used}) · הוספה נוספת` : "הוספה לתוכנית"}</button>
              </div>
              <dl className="eco-kv">
                <dt>פעילות</dt><dd>{c.activity}</dd>
                <dt>חומרים</dt><dd>{c.materials || "—"}</dd>
                <dt>התאמות</dt><dd>{c.adaptations.join(" · ") || "—"}</dd>
                <dt>מקור</dt><dd className="eco-muted">{c.profession} · {c.source} · גילאי {c.ageMin}-{c.ageMax}</dd>
              </dl>
            </div>;
          })}</div>
        </details>)}
    </div>
    <div>
      <p className="eco-label">מטרות בתוכנית ({goals.length})</p>
      {goals.length === 0 ? <p className="eco-empty" style={{ margin: 0 }}>טרם נוספו מטרות. בחרו המלצות מהרשימה.</p>
        : <div style={{ display: "grid", gap: 10 }}>{goals.map((g, i) => {
          const c = byId.get(g.candidateId);
          return <div key={i} className="eco-goal" data-testid={`goal-row-${i}`}>
            <div className="eco-row" style={{ justifyContent: "space-between" }}>
              <strong>{i + 1}. {c ? c.goal : <span style={{ color: "var(--eco-err)" }}>המלצה {g.candidateId} אינה בטיוטה הנוכחית</span>}</strong>
              <div className="eco-row">
                <button type="button" className="eco-btn eco-btn-ghost eco-btn-sm" disabled={i === 0} aria-label="העברה למעלה" onClick={() => { const n = [...goals]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }} data-testid={`button-goal-up-${i}`}>למעלה</button>
                <button type="button" className="eco-btn eco-btn-ghost eco-btn-sm eco-btn-danger" onClick={() => onChange(goals.filter((_, j) => j !== i))} data-testid={`button-remove-goal-${i}`}>הסרה</button>
              </div>
            </div>
            {c && <p className="eco-muted" style={{ margin: 0 }}>{c.domainLabel} · {c.activity}</p>}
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
                <input id={`timeline-${i}`} className="eco-input" maxLength={MAX_SHORT} value={g.timeline} onChange={(e) => update(i, { timeline: e.target.value })} data-testid={`input-goal-timeline-${i}`} /></div>
              <div><label className="eco-label" htmlFor={`evaluation-${i}`}>דרך הערכה</label>
                <input id={`evaluation-${i}`} className="eco-input" maxLength={MAX_SHORT} value={g.evaluation} onChange={(e) => update(i, { evaluation: e.target.value })} data-testid={`input-goal-evaluation-${i}`} /></div>
            </div>
            <div style={{ borderTop: "1px dashed var(--eco-b)", paddingTop: 8, display: "grid", gap: 8 }} data-testid={`objectives-${i}`}>
              <p className="eco-label" style={{ margin: 0 }}>יעדים לטווח קצר ({(g.objectives || []).length})</p>
              {(g.objectives || []).map((o, k) => {
                const setO = (p: Partial<EcoObjective>) => update(i, { objectives: (g.objectives || []).map((x, m) => m === k ? { ...x, ...p } : x) });
                return <div key={k} className="eco-grid2" style={{ alignItems: "end" }}>
                  <div style={{ gridColumn: "1 / -1" }}><label className="eco-label" htmlFor={`obj-${i}-${k}`}>יעד {k + 1} (מתוך ההמלצות המאושרות)</label>
                    <select id={`obj-${i}-${k}`} className="eco-select" value={o.candidateId} onChange={(e) => setO({ candidateId: e.target.value })} data-testid={`select-objective-${i}-${k}`}>
                      <option value="">בחירת המלצה</option>
                      {candidates.map((c) => <option key={c.id} value={c.id}>{c.domainLabel} · {c.goal}</option>)}
                    </select></div>
                  <div><label className="eco-label" htmlFor={`obj-t-${i}-${k}`}>לוח זמנים</label>
                    <input id={`obj-t-${i}-${k}`} className="eco-input" maxLength={MAX_SHORT} value={o.timeline} onChange={(e) => setO({ timeline: e.target.value })} data-testid={`input-objective-timeline-${i}-${k}`} /></div>
                  <div className="eco-row" style={{ flexWrap: "nowrap" }}><div style={{ flex: 1 }}><label className="eco-label" htmlFor={`obj-e-${i}-${k}`}>דרך הערכה</label>
                    <input id={`obj-e-${i}-${k}`} className="eco-input" maxLength={MAX_SHORT} value={o.evaluation} onChange={(e) => setO({ evaluation: e.target.value })} data-testid={`input-objective-evaluation-${i}-${k}`} /></div>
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
