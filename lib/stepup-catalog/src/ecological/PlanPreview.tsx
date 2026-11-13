import type { EcoContext, EcoGoal, EcoPlanContent } from "../ecological-types";
import { CONTEXT_FIELDS, formatTime } from "./util";
import type { EcoGoalRow } from "./GoalsEditor";
import { ContributionView } from "./ContributionView";
export { PlanComparison } from "./PlanComparison";

export function PlanPreview({ content, context, goals, domains, overarchingGoals = [] }: {
  content: EcoPlanContent;
  context?: EcoContext;
  goals?: EcoGoal[];
  domains: Array<{ id: string; label: string }>;
  overarchingGoals?: Array<{ id: string; label: string; status: string }>;
}) {
  const ctx = context || content.context;
  const rows = (goals || content.goals) as EcoGoalRow[];
  const byId = new Map(content.candidates.map((c) => [c.id, c]));
  const overarchingById = new Map([...overarchingGoals, ...(content.overarchingGoals || [])].map((goal) => [goal.id, goal]));
  const sourceName = (id: string) => content.sources.find((s) => s.id === id);
  return <div className="eco-preview eco-fade" data-testid="eco-plan-preview">
    <div>
      <h4>פרטי הילד/ה</h4>
      <p style={{ margin: 0 }}>{content.child.name} · {content.child.age != null ? `גיל ${content.child.age}` : "גיל לא צוין"}</p>
    </div>
    <div>
      <h4>הקשר הישיבה</h4>
      <dl className="eco-kv">{CONTEXT_FIELDS.map((f) => <div key={f.key} style={{ display: "contents" }}>
        <dt>{f.label}</dt>
        <dd data-testid={`preview-context-${f.key}`}>{ctx[f.key]?.trim() || (f.key === "signOff"
          ? <span className="eco-blank" aria-label="שדה חתימה ריק">&nbsp;</span>
          : <span className="eco-empty">ריק</span>)}</dd>
      </div>)}</dl>
    </div>
    <div>
      <h4>סביבות הגן</h4>
      <div className="eco-row">{content.environments.length ? content.environments.map((e) => <span key={e.id} className="eco-badge">{e.label}</span>) : <span className="eco-empty">לא הוגדרו</span>}</div>
    </div>
    <div>
      <h4>מטרות ({rows.length})</h4>
      {rows.length === 0 ? <p className="eco-empty" style={{ margin: 0 }}>לא נבחרו מטרות.</p> : <div style={{ overflowX: "auto" }}>
        <table className="eco-table"><thead><tr>
          <th>#</th><th>תחום</th><th>מטרה</th><th>מטרות־על מקושרות</th><th>פעילות</th><th>חומרים</th><th>התאמות</th><th>לוח זמנים</th><th>הערכה</th><th>מקור</th>
        </tr></thead><tbody>{rows.map((g, i) => {
          const c = byId.get(g.candidateId);
          return <tr key={`${g.candidateId}-${i}`} data-testid={`preview-goal-${i}`}>
              <td>{i + 1}</td>
            {c ? <>
              <td>{c.domainLabel}<div className="eco-muted">{c.profession}</div></td>
              <td>{c.goal}</td>
              <td>{(g.overarchingGoalIds || []).map((id) => overarchingById.get(id)?.label || "מטרת־על שאושרה").join(" · ") || <span className="eco-empty">ללא קישור</span>}</td>
              <td>{c.activity}</td><td>{c.materials}</td>
              <td>{c.adaptations.length ? <ul style={{ margin: 0, paddingInlineStart: 16 }}>{c.adaptations.map((a) => <li key={a}>{a}</li>)}</ul> : <span className="eco-empty">אין</span>}</td>
            </> : <td colSpan={6} style={{ color: "var(--eco-err)" }}>מועמד/ת {g.candidateId} אינו/ה זמין/ה בטיוטה</td>}
            <td>{g.timeline || <span className="eco-empty">ריק</span>}</td>
            <td>{g.evaluation || <span className="eco-empty">ריק</span>}</td>
            <td className="eco-muted">{c ? <>{c.source}<br />גילאי {c.ageMin}-{c.ageMax}<br />ראיות: {c.evidenceContributionIds.map((id) => sourceName(id)?.author_name || id).join(", ") || "אין"}</> : ""}</td>
          </tr>;
        }).flatMap((row, i) => [row, ...(rows[i].objectives || []).map((o, k) => {
          const oc = byId.get(o.candidateId);
          return <tr key={`obj-${i}-${k}`} data-testid={`preview-objective-${i}-${k}`} style={{ background: "var(--eco-soft)" }}>
            <td>{i + 1}.{k + 1}</td>
            {oc ? <>
               <td>יעד קצר טווח<div className="eco-muted">{oc.domainLabel}</div></td>
               <td>{oc.goal}</td><td>—</td><td>{oc.activity}</td><td>{oc.materials}</td><td>{oc.adaptations.join(" · ") || "אין"}</td>
             </> : <td colSpan={6} style={{ color: "var(--eco-err)" }}>יעד ללא המלצה זמינה ({o.candidateId || "לא נבחר"})</td>}
            <td>{o.timeline || <span className="eco-empty">ריק</span>}</td>
            <td>{o.evaluation || <span className="eco-empty">ריק</span>}</td>
            <td className="eco-muted">{oc ? oc.source : ""}</td>
          </tr>;
        })])}</tbody></table>
      </div>}
    </div>
    <div>
      <h4>פערים ותצפיות סותרות</h4>
      {content.gaps.length ? <ul style={{ margin: 0, paddingInlineStart: 18 }}>{content.gaps.map((g, i) => <li key={i} data-testid={`preview-gap-${i}`}>{g}</li>)}</ul> : <p className="eco-empty" style={{ margin: 0 }}>לא זוהו פערים.</p>}
    </div>
    <div>
      <h4>תצפיות מקור ({content.sources.length})</h4>
      {content.sources.map((s) => <details key={s.id} className="eco-muted" data-testid={`preview-source-${s.id}`}>
        <summary>{s.author_name} · {s.profession} · גרסה {s.version} · {formatTime(s.created_at)}</summary>
        {Object.keys(s.content.domainEvidence || {}).length > 0 && <> · תחומים: {Object.keys(s.content.domainEvidence).map((d) => domains.find((x) => x.id === d)?.label || d).join(", ")}</>}
        <ContributionView contribution={s} environments={content.environments} domains={domains} />
      </details>)}
    </div>
    <p className="eco-muted" style={{ margin: 0 }}>מקור: המלצות נבחרו מתוך מאגר JSON מאושר בלבד, על סמך התצפיות שסומנו. המערכת אינה ממלאת חתימות.</p>
  </div>;
}
