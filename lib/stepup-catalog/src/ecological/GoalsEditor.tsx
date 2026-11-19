import React from "react";
import type { EcoCandidate, EcoContribution, EcoEnvironment, EcoGoal, EcoGoalProposal, EcoProfessionalProfileFallback } from "../ecological-types";
import { ECO_QUESTIONNAIRES } from "../ecological-questionnaires.generated";
import {
  UnifiedGoalSelectionModal,
  type GoalSelectionDetails,
  type GoalSelectionOption,
} from "../UnifiedGoalSelectionModal";
import { matchingApprovedOverarchingGoal, type SmartGoalCandidate, type SmartGoalContext } from "../smart-goal-recommender";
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
const EARLY_CHILDHOOD_DIFFICULTY_MARKERS = /(קושי|מתקשה|קשה|זקוק(?:ה)? לתיווך|זקוק(?:ה)? לעזרה|מאתגר|נמנע|התנגד)/u;

function approvedEnvironmentIds(candidate: EcoCandidate, environments: EcoEnvironment[]): string[] {
  const find = (id: string) => environments.find((environment) => environment.id === id)?.id;
  if (candidate.domainLabel.trim() === "השתתפות במפגש ולמידה בקבוצה") {
    const meeting = find("group_meeting");
    if (meeting) return [meeting];
  }
  const craftOrTabletop = /משחקי שולחן|פעילות שולחן|סדנה|שולחן.{0,20}יצירה|יצירה.{0,20}שולחן/iu
    .test(`${candidate.domainLabel} ${candidate.goal} ${candidate.activity}`);
  if (craftOrTabletop) {
    const matched = [find("workshop_art"), find("table_games")].filter((id): id is string => Boolean(id));
    if (matched.length) return matched;
    const combined = find("workshop_art_and_table_games");
    if (combined) return [combined];
  }
  return [];
}

export function GoalsEditor({
  candidates, goals, environments, overarchingGoals, childAge, settingType, sources = [],
  profileFallbacks = [], goalProposals = [], onChange,
}: {
  candidates: EcoCandidate[];
  goals: EcoGoalRow[];
  environments: EcoEnvironment[];
  overarchingGoals: Array<{ id: string; label: string; status: string }>;
  childAge: number | null;
  settingType?: string;
  sources?: EcoContribution[];
  profileFallbacks?: EcoProfessionalProfileFallback[];
  goalProposals?: EcoGoalProposal[];
  onChange: (goals: EcoGoalRow[]) => void;
}) {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const earlyChildhood = isEarlyChildhoodContext(childAge, settingType);
  const objectiveLimit = earlyChildhood ? 3 : MAX_OBJECTIVES;
  const duplicateGoalIndexes = new Set(
    earlyChildhood ? duplicateGoalMeasurementIndexes(goals) : [],
  );
  const displayCandidate = (candidate: EcoCandidate) => adaptEcologicalCandidateForAge(candidate, childAge, settingType);
  const update = (i: number, p: Partial<EcoGoalRow>) => onChange(goals.map((g, j) => (j === i ? { ...g, ...p } : g)));
  const parentOf = (candidate: EcoCandidate) => {
    if (candidate.parentCandidateId) return candidate.parentCandidateId;
    if (candidate.profession !== "kindergarten_teacher" || !candidate.activity.startsWith("יעד ")) return undefined;
    return candidates.find((parent) =>
      parent.profession === candidate.profession
      && parent.domainId === candidate.domainId
      && parent.activity.startsWith("מטרה שנתית"),
    )?.id;
  };
  const objectiveCandidates = (candidate: EcoCandidate) => {
    const explicitChildren = candidates.filter((item) => parentOf(item) === candidate.id);
    return explicitChildren.length
      ? explicitChildren
      : candidates.filter((item) =>
        !parentOf(item)
        && item.id !== candidate.id
        && item.profession === candidate.profession
        && item.domainId === candidate.domainId,
      );
  };
  const recommendationCandidates = candidates.filter((candidate) => !parentOf(candidate));
  const smartCandidates: SmartGoalCandidate[] = recommendationCandidates.map((candidate) => {
    const sameProfessionDomain = objectiveCandidates(candidate);
    return {
      id: candidate.id,
      profession: candidate.profession,
      domain: displayCandidate(candidate).domainLabel,
      goal: displayCandidate(candidate).goal,
      minAge: candidate.ageMin,
      maxAge: candidate.ageMax,
      tags: [candidate.domainId],
      environments: approvedEnvironmentIds(candidate, environments),
      overarchingGoalIds: (() => {
        const match = matchingApprovedOverarchingGoal(candidate.domainLabel, overarchingGoals);
        return match ? [match.id] : [];
      })(),
      objectives: candidate.objectives?.length
        ? candidate.objectives
        : sameProfessionDomain.slice(0, 8).map((item) => displayCandidate(item).goal),
      indicators: candidate.indicators,
      strategies: candidate.strategies?.length
        ? candidate.strategies
        : [candidate.activity, candidate.materials].filter(Boolean),
      accommodations: candidate.adaptations,
    };
  });
  const professionOptions: GoalSelectionOption[] = [...new Set(candidates.map((candidate) => candidate.profession))]
    .map((key) => ({ id: key, label: ECO_QUESTIONNAIRES[key]?.profession || key }));
  const supportFocusesByProfession = profileFallbacks.reduce<Record<string, string[]>>((result, profile) => {
    result[profile.profession] = [...(result[profile.profession] ?? []), ...profile.supportFocuses];
    return result;
  }, {});
  const observations: SmartGoalContext["observations"] = sources.flatMap((source) =>
    Object.entries(source.content.environmentNotes ?? {}).flatMap(([environmentId, notes]) => {
      const text = Object.values(notes ?? {}).join(" ");
      if (!EARLY_CHILDHOOD_DIFFICULTY_MARKERS.test(text)) return [];
      const environment = environments.find((item) => item.id === environmentId);
      return environment ? [{ environment: environment.id, documentsDifficulty: true }] : [];
    }),
  );
  const activeOverarchingGoals: GoalSelectionOption[] = overarchingGoals
    .filter((goal) => !["לא פעילה", "מבוטלת", "ארכיון", "inactive", "archived"].includes(goal.status.trim().toLocaleLowerCase("he-IL")))
    .map((goal) => ({ id: goal.id, label: goal.label, status: goal.status }));
  const handleSelectGoal = (selection: GoalSelectionDetails) => {
    if (goals.length >= MAX_GOALS || goals.some((goal) => goal.candidateId === selection.candidate.id)) return;
    const candidate = candidates.find((item) => item.id === selection.candidate.id);
    if (!candidate) return;
    const objectiveIds = selection.objectives.flatMap((objective) => {
      const matching = objectiveCandidates(candidate).find((item) =>
        item.goal === objective,
      );
      return matching ? [{
        candidateId: matching.id,
        timeline: selection.timeline,
        evaluation: matching.indicators?.[0] ?? "",
      }] : [];
    }).slice(0, objectiveLimit);
    const next: EcoGoalRow = {
      candidateId: candidate.id,
      timeline: selection.timeline,
      evaluation: selection.successIndicator,
      environmentIds: [selection.environmentId],
      overarchingGoalIds: selection.overarchingGoalId ? [selection.overarchingGoalId] : [],
      objectives: objectiveIds,
      earlyChildhoodSupportIds: [],
    };
    onChange([...goals, next]);
  };
  const proposalCandidate = (proposal: EcoGoalProposal) => candidates.find((candidate) =>
    !parentOf(candidate)
    && candidate.goal.trim() === proposal.description.trim()
    && (ECO_QUESTIONNAIRES[candidate.profession]?.profession || candidate.profession)
      .trim().toLocaleLowerCase("he-IL") === proposal.profession.trim().toLocaleLowerCase("he-IL"),
  );
  const proposalObjectives = (proposal: EcoGoalProposal, candidate: EcoCandidate) =>
    (proposal.objectives ?? []).flatMap((objective) => {
      const matching = objectiveCandidates(candidate).find((item) =>
        item.goal.trim() === objective.trim(),
      );
      return matching ? [{
        candidateId: matching.id,
        timeline: proposal.timeline,
        evaluation: matching.indicators?.[0] ?? "",
      }] : [];
    }).slice(0, objectiveLimit);
  const acceptProposal = (proposal: EcoGoalProposal) => {
    const candidate = proposalCandidate(proposal);
    if (!candidate || goals.length >= MAX_GOALS || goals.some((goal) => goal.candidateId === candidate.id)) return;
    const objectiveRows = proposalObjectives(proposal, candidate);
    if (!proposal.indicators.trim() || objectiveRows.length === 0) return;
    const proposalEnvironment = proposal.environmentLabel
      ? environments.find((environment) => environment.label.trim() === proposal.environmentLabel?.trim())
      : undefined;
    const mappedOverarching = matchingApprovedOverarchingGoal(candidate.domainLabel, activeOverarchingGoals);
    onChange([...goals, {
      candidateId: candidate.id,
      timeline: proposal.timeline || "עד הערכת אמצע שנה (ינואר 2027)",
      evaluation: proposal.indicators,
      environmentIds: proposalEnvironment
        ? [proposalEnvironment.id]
        : approvedEnvironmentIds(candidate, environments),
      overarchingGoalIds: proposal.overarchingGoalId && activeOverarchingGoals.some((goal) => goal.id === proposal.overarchingGoalId)
        ? [proposal.overarchingGoalId]
        : mappedOverarching ? [mappedOverarching.id] : [],
      objectives: objectiveRows,
      earlyChildhoodSupportIds: [],
    }]);
  };

  return <div style={{ display: "grid", gap: 14 }}>
    <div>
      <p className="eco-label">המלצות מועמדות ({recommendationCandidates.length})</p>
      {recommendationCandidates.length === 0
        ? <p className="eco-alert eco-alert-warn" style={{ margin: 0 }} data-testid="empty-candidates">לא נמצאו המלצות תואמות לתחומים ולראיות שבתצפיות שנבחרו.</p>
        : <UnifiedGoalSelectionModal
          candidates={smartCandidates}
          context={{
            age: childAge,
            settingType,
            supportFocuses: [],
            observations,
            activeOverarchingGoalIds: activeOverarchingGoals.map((goal) => goal.id),
          }}
          supportFocusesByProfession={supportFocusesByProfession}
          environments={environments}
          overarchingGoals={activeOverarchingGoals}
          professions={professionOptions}
          sharedPlan
          triggerLabel="בחירת מטרה מאושרת"
          disabled={goals.length >= MAX_GOALS}
          onSelect={handleSelectGoal}
        />}
      {activeOverarchingGoals.length === 0 && <p className="eco-muted" role="status">אין מטרות־על פעילות לקישור. אפשר לבחור מטרה, והקישור יושלם לאחר אישור מטרות־על.</p>}
      {goalProposals.length > 0 && <details className="eco-section" data-testid="eco-individual-goal-proposals">
        <summary><span>הצעות ממטרות אישיות לבדיקה</span><span className="eco-badge">{goalProposals.length}</span></summary>
        <div className="eco-section-body" style={{ gap: 10 }}>
          <p className="eco-muted" style={{ margin: 0 }}>הצעה תתווסף רק אם הניסוח קיים בדיוק במאגר המאושר לתוכנית האקולוגית. ההוספה היא לטיוטה בלבד וממתינה לאישור מנהלת הארגון.</p>
          {goalProposals.map((proposal) => {
            const candidate = proposalCandidate(proposal);
            const alreadyAdded = Boolean(candidate && goals.some((goal) => goal.candidateId === candidate.id));
            const objectiveRows = candidate ? proposalObjectives(proposal, candidate) : [];
            const missingApprovedDetails = !proposal.indicators.trim() || objectiveRows.length === 0;
            return <div className="eco-source" key={proposal.id} data-testid={`eco-goal-proposal-${proposal.id}`}>
              <div className="eco-row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <strong>{proposal.description}</strong>
                  <p className="eco-muted" style={{ margin: "4px 0 0" }}>{proposal.therapistName} · {proposal.profession} · {proposal.schoolYear} · {proposal.period}</p>
                  {proposal.category && <p className="eco-muted" style={{ margin: "4px 0 0" }}>תחום: {proposal.category}</p>}
                  {!candidate && <p className="eco-alert eco-alert-warn" role="status" style={{ margin: "8px 0 0" }}>המטרה אינה מופיעה בניסוח זה במאגר המטרות המאושר לתוכנית האקולוגית; לא ניתן להוסיף אותה.</p>}
                  {candidate && missingApprovedDetails && <p className="eco-alert eco-alert-warn" role="status" style={{ margin: "8px 0 0" }}>לא ניתן להוסיף לפני שיש יעד קצר מאושר ומדד הצלחה.</p>}
                </div>
                <button
                  type="button"
                  className="eco-btn eco-btn-sm"
                  disabled={!candidate || missingApprovedDetails || alreadyAdded || goals.length >= MAX_GOALS}
                  onClick={() => acceptProposal(proposal)}
                  data-testid={`button-review-eco-goal-proposal-${proposal.id}`}
                >
                  {alreadyAdded ? "נוספה לטיוטה" : "הוספה לטיוטה לבדיקה"}
                </button>
              </div>
              {(proposal.environmentLabel || proposal.objectives.length || proposal.indicators) && <p className="eco-muted" style={{ margin: "8px 0 0" }}>
                {[proposal.environmentLabel ? `סביבה: ${proposal.environmentLabel}` : "",
                  proposal.objectives.length ? `יעדים: ${proposal.objectives.join(" · ")}` : "",
                  proposal.indicators ? `מדד: ${proposal.indicators}` : ""].filter(Boolean).join(" · ")}
              </p>}
            </div>;
          })}
        </div>
      </details>}
    </div>
    <div>
      <p className="eco-label">מטרות בתוכנית ({goals.length})</p>
      {earlyChildhood && <div className="eco-alert eco-alert-warn" data-testid="distinct-goal-measurements">
        <strong>מדד הצלחה נפרד לכל מטרה</strong>
        <p style={{ margin: "4px 0" }}>{EARLY_CHILDHOOD_OUTPUT.goal_measurement_rules.notice}</p>
        <p style={{ margin: 0 }}>כיוונים אפשריים: {EARLY_CHILDHOOD_OUTPUT.goal_measurement_rules.dimensions.join(" · ")}. יש לבחור רק מדד שניתן לבסס על תיעוד בפועל.</p>
      </div>}
      {(earlyChildhood || requiresQuantitativeSuccessIndicators(settingType)) && <div className="eco-alert eco-alert-warn" data-testid="kindergarten-smart-goal-requirements">
        <strong>לפני אישור התוכנית</strong>
        <p style={{ margin: "4px 0 0" }}>לכל מטרה נדרשים בדיוק שלושה יעדים קצרים מדורגים, ולכל אחד מדד מספרי מבוסס תיעוד ולוח זמנים. יש להתאים את הניסוח והמדדים לילד/ה ולבסס אותם על תיעוד בפועל.</p>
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
              <p className="eco-label" style={{ margin: 0 }}>
                יעדים לטווח קצר ({(g.objectives || []).length}{earlyChildhood ? " מתוך 3" : ""})
              </p>
              {(g.objectives || []).map((o, k) => {
                const setO = (p: Partial<EcoObjective>) => update(i, { objectives: (g.objectives || []).map((x, m) => m === k ? { ...x, ...p } : x) });
                const objectiveCandidate = byId.get(o.candidateId);
                const objectiveGuidance = objectiveCandidate?.measurementGuidance?.length
                  ? objectiveCandidate.measurementGuidance
                  : objectiveCandidate ? measurementGuidanceForProfession(objectiveCandidate.profession) : [];
                return <div key={k} className="eco-grid2" style={{ alignItems: "end" }}>
                  <div style={{ gridColumn: "1 / -1" }}><label className="eco-label" htmlFor={`obj-${i}-${k}`}>יעד {k + 1} (מתוך ההמלצות המאושרות)</label>
                    <select id={`obj-${i}-${k}`} className="eco-select" value={o.candidateId} onChange={(e) => {
                      const selectedCandidate = c
                        ? objectiveCandidates(c).find((item) => item.id === e.target.value)
                        : undefined;
                      setO({
                        candidateId: e.target.value,
                        evaluation: selectedCandidate?.indicators?.[0] ?? "",
                      });
                    }} data-testid={`select-objective-${i}-${k}`}>
                      <option value="">בחירת המלצה</option>
                       {c ? objectiveCandidates(c).map((candidateOption) => {
                         const shownOption = displayCandidate(candidateOption);
                         return <option key={candidateOption.id} value={candidateOption.id}>{shownOption.goal}</option>;
                       }) : null}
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
              <button type="button" className="eco-btn eco-btn-sm" style={{ justifySelf: "start" }} disabled={!c || !objectiveCandidates(c).length || (g.objectives || []).length >= objectiveLimit}
                onClick={() => update(i, { objectives: [...(g.objectives || []), { candidateId: "", timeline: "", evaluation: "" }] })} data-testid={`button-add-objective-${i}`}>הוספת יעד לטווח קצר</button>
            </div>
          </div>;
        })}</div>}
      {goals.length >= MAX_GOALS && <p className="eco-muted">הגעתם למגבלת {MAX_GOALS} שורות.</p>}
    </div>
  </div>;
}
