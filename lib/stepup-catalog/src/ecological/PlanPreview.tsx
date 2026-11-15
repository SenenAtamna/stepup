import type { EcoContext, EcoGoal, EcoPlanContent } from "../ecological-types";
import {
  adaptEcologicalCandidateForAge,
  adaptEcologicalGoalForContext,
  adaptEcologicalTextForAge,
  adaptEcologicalTextTree,
  duplicateGoalMeasurementIndexes,
  earlyChildhoodSupportLabels,
  measurementGuidanceForProfession,
  requiresDistinctGoalMeasurements,
} from "../ecological-output-guidance";
import {
  ecologicalProfessionLabel, goalsForEnvironment, observationsForEnvironment, unassignedEnvironmentGoals,
} from "../ecological-plan-layout";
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
  const displayContext = adaptEcologicalTextTree(ctx, content.child.age, content.educationalSettingType);
  const rows = (goals || content.goals) as EcoGoalRow[];
  const displayedGoals = rows.map((goal) =>
    adaptEcologicalGoalForContext(goal, content.child.age, content.educationalSettingType));
  const repeatedGoalMeasures = requiresDistinctGoalMeasurements(content.child.age, content.educationalSettingType)
    ? new Set(duplicateGoalMeasurementIndexes(displayedGoals))
    : new Set<number>();
  const byId = new Map(content.candidates.map((candidate) => [candidate.id, candidate]));
  const overarchingById = new Map([...overarchingGoals, ...(content.overarchingGoals || [])].map((goal) => [goal.id, goal]));

  return <div className="eco-preview eco-fade" data-testid="eco-plan-preview">
    <div>
      <h4>פרטי הילד/ה</h4>
      <p style={{ margin: 0 }}>{content.child.name} · {content.child.age != null ? `גיל ${content.child.age}` : "גיל לא צוין"}</p>
    </div>
    <div>
      <h4>הקשר הישיבה</h4>
      <dl className="eco-kv">{CONTEXT_FIELDS.map((field) => <div key={field.key} style={{ display: "contents" }}>
        <dt>{field.label}</dt>
        <dd data-testid={`preview-context-${field.key}`}>{displayContext[field.key]?.trim() || (field.key === "signOff"
          ? <span className="eco-blank" aria-label="שדה חתימה ריק">&nbsp;</span>
          : <span className="eco-empty">ריק</span>)}</dd>
      </div>)}</dl>
    </div>
    <div>
      <h4>תוכנית לפי סביבות השתתפות</h4>
      {content.environments.map((environment) => {
        const observations = observationsForEnvironment(content, environment).map((observation) => ({
          ...observation,
          values: observation.values.map((item) => ({
            label: adaptEcologicalTextForAge(item.label, content.child.age, content.educationalSettingType),
            value: adaptEcologicalTextForAge(item.value, content.child.age, content.educationalSettingType),
          })),
        }));
        const environmentGoals = goalsForEnvironment(rows, environment.id);
        return <section key={environment.id} className="eco-source" data-testid={`preview-environment-${environment.id}`}>
          <h4>{adaptEcologicalTextForAge(environment.label, content.child.age, content.educationalSettingType)}</h4>
          <h5>חוזקות, השתתפות וצרכים לתמיכה</h5>
          {observations.length
            ? observations.map(({ contribution, professionLabel, values }) => <div key={contribution.id} data-testid={`preview-observation-${environment.id}-${contribution.id}`}>
              <p className="eco-muted" style={{ margin: "4px 0" }}>{contribution.author_name} · {professionLabel} · {formatTime(contribution.created_at)}</p>
              <dl className="eco-kv">{values.map((item, index) => <div key={`${item.label}-${index}`} style={{ display: "contents" }}>
                <dt>{item.label}</dt><dd>{item.value}</dd>
              </div>)}</dl>
            </div>)
            : <p className="eco-empty">לא נאסף מידע מתועד בסביבה זו.</p>}

          <h5>מטרות ויעדים משותפים</h5>
          {!environmentGoals.length && <p className="eco-empty">לא נבחרה לסביבה זו מטרה משותפת.</p>}
          {environmentGoals.map((goal, index) => {
            const sourceGoalIndex = rows.indexOf(goal);
            const sourceCandidate = byId.get(goal.candidateId);
            const candidate = sourceCandidate ? adaptEcologicalCandidateForAge(sourceCandidate, content.child.age, content.educationalSettingType) : undefined;
            const shownGoal = displayedGoals[sourceGoalIndex] || adaptEcologicalGoalForContext(goal, content.child.age, content.educationalSettingType);
            const objectives = (shownGoal.objectives || []).map((objective) => {
              const source = byId.get(objective.candidateId);
              return { objective, candidate: source ? adaptEcologicalCandidateForAge(source, content.child.age, content.educationalSettingType) : undefined };
            });
            const linked = (goal.overarchingGoalIds || []).map((id) =>
                adaptEcologicalTextForAge(overarchingById.get(id)?.label || "מטרת־על שאושרה", content.child.age, content.educationalSettingType));
            const actions = [candidate, ...objectives.map((item) => item.candidate)]
              .filter((item): item is NonNullable<typeof item> => Boolean(item))
              .map((item) => adaptEcologicalCandidateForAge(item, content.child.age, content.educationalSettingType))
              .filter((item, itemIndex, all) => all.findIndex((other) => other.id === item.id) === itemIndex);
            const actionsByProfession = new Map<string, typeof actions>();
            for (const action of actions) {
              const profession = ecologicalProfessionLabel(action.profession);
              actionsByProfession.set(profession, [...(actionsByProfession.get(profession) || []), action]);
            }
            return <article key={`${goal.candidateId}-${index}`} data-testid={`preview-goal-${environment.id}-${index}`}>
              <h5>מטרה משותפת {index + 1}</h5>
              {candidate ? <>
                <p><strong>{candidate.goal}</strong></p>
                <p className="eco-muted">{ecologicalProfessionLabel(candidate.profession)} · {candidate.domainLabel}</p>
                <dl className="eco-kv">
                  <dt>קשר למטרות־על</dt><dd>{linked.join(" · ") || "ללא קישור"}</dd>
                  <dt>פרק זמן</dt><dd>{shownGoal.timeline || "לא צוין"}</dd>
                  <dt>מדד הצלחה והערכה</dt><dd>{repeatedGoalMeasures.has(sourceGoalIndex)
                    ? "נדרש מדד ייחודי על בסיס תיעוד המטרה"
                    : shownGoal.evaluation || "טרם הוגדר"}</dd>
                  {measurementGuidanceForProfession(candidate.profession).length > 0
                    && <><dt>כיווני מדידה לפי המקצוע</dt><dd>{measurementGuidanceForProfession(candidate.profession).join(" · ")}</dd></>}
                </dl>
              </> : <p role="alert">לא נמצאה מטרה מאושרת עבור הבחירה ששמורה בתוכנית.</p>}

              <h5>יעדים מדידים לטווח קצר</h5>
              {objectives.length
                ? <ol>{objectives.map(({ objective, candidate: objectiveCandidate }, objectiveIndex) => <li key={`${objective.candidateId}-${objectiveIndex}`}>
                  {objectiveCandidate?.goal || "לא נבחר יעד מאושר"}
                  <div className="eco-muted">מדד הצלחה: {objective.evaluation || "טרם הוגדר"} · פרק זמן: {objective.timeline || "לא צוין"}</div>
                </li>)}</ol>
                : <p className="eco-empty">לא נוספו יעדים קצרי טווח.</p>}

              <h5>דרכי למידה ופעולה לפי מקצוע רלוונטי</h5>
              {[...actionsByProfession].map(([profession, professionActions]) => <div key={profession}>
                <strong>{profession}</strong>
                <ul>{professionActions.map((action) => <li key={action.id}>
                  {action.activity}
                  {action.materials && <div className="eco-muted">אמצעים: {action.materials}</div>}
                  {action.adaptations.length > 0 && <div className="eco-muted">התאמות: {action.adaptations.join(" · ")}</div>}
                </li>)}</ul>
              </div>)}
              {earlyChildhoodSupportLabels(goal.earlyChildhoodSupportIds, content.child.age, content.educationalSettingType).length > 0 && <div>
                <strong>התאמות סביבתיות שנבחרו</strong>
                <ul>{earlyChildhoodSupportLabels(goal.earlyChildhoodSupportIds, content.child.age, content.educationalSettingType).map((label) => <li key={label}>{label}</li>)}</ul>
              </div>}
            </article>;
          })}
        </section>;
      })}
      {unassignedEnvironmentGoals(rows).length > 0 && <section className="eco-alert eco-alert-warn" data-testid="preview-unassigned-goals">
        <h5>מטרות שטרם שויכו לסביבה</h5>
        <p>הן מוצגות בנפרד; לא הוסק לאיזו סביבה הן שייכות.</p>
        <ul>{unassignedEnvironmentGoals(rows).map((goal, index) => {
          const candidate = byId.get(goal.candidateId);
          return <li key={`${goal.candidateId}-${index}`}>{candidate ? adaptEcologicalCandidateForAge(candidate, content.child.age, content.educationalSettingType).goal : "מטרה שלא נמצאה"}</li>;
        })}</ul>
      </section>}
    </div>
    <div>
      <h4>פערים ותצפיות סותרות</h4>
      {content.gaps.length ? <ul style={{ margin: 0, paddingInlineStart: 18 }}>{content.gaps.map((gap, i) => <li key={i} data-testid={`preview-gap-${i}`}>{adaptEcologicalTextForAge(gap, content.child.age, content.educationalSettingType)}</li>)}</ul> : <p className="eco-empty" style={{ margin: 0 }}>לא זוהו פערים.</p>}
    </div>
    <div>
      <h4>תצפיות המקור ({content.sources.length})</h4>
      {content.sources.map((source) => <details key={source.id} className="eco-muted" data-testid={`preview-source-${source.id}`}>
        <summary>{source.author_name} · {ecologicalProfessionLabel(source.profession)} · גרסה {source.version} · {formatTime(source.created_at)}</summary>
         <ContributionView
           contribution={source}
           environments={content.environments}
           domains={domains}
           childAge={content.child.age}
           settingType={content.educationalSettingType}
         />
      </details>)}
    </div>
    <p className="eco-muted" style={{ margin: 0 }}>ההמלצות נבחרו ממאגר המשאבים המאושר בלבד. המערכת אינה ממלאת חתימות.</p>
  </div>;
}
