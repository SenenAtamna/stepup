import { ECO_QUESTIONNAIRES } from "./ecological-questionnaires.generated";
import type { EcoContribution, EcoEnvironment, EcoGoal, EcoPlanContent } from "./ecological-types";

const ENVIRONMENT_FIELDS = [
  ["evidence_status", "סוג המידע שנאסף"],
  ["evidence_date", "מועד התצפית או הדיווח"],
  ["evidence_source", "מקור המידע וההקשר"],
  ["participation_description", "השתתפות הילד/ה בסביבה"],
  ["environment_strengths", "חוזקות וגורמים שתומכים בהשתתפות"],
  ["environment_barriers", "מצבים שמקשים על ההשתתפות"],
  ["supports_used", "סיוע או שינוי שניתנו"],
  ["response_to_support", "תגובה לסיוע שניתן"],
] as const;

export type EnvironmentObservation = {
  contribution: EcoContribution;
  professionLabel: string;
  values: Array<{ label: string; value: string }>;
};

function text(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value.filter(Boolean).join(" · ") : value?.trim() || "";
}

export function ecologicalProfessionLabel(profession: string): string {
  return ECO_QUESTIONNAIRES[profession]?.profession || "איש/אשת צוות";
}

export function goalsForEnvironment(goals: EcoGoal[], environmentId: string): EcoGoal[] {
  return goals.filter((goal) => goal.environmentIds?.includes(environmentId));
}

export function unassignedEnvironmentGoals(goals: EcoGoal[]): EcoGoal[] {
  return goals.filter((goal) => !goal.environmentIds?.length);
}

export function observationsForEnvironment(content: EcoPlanContent, environment: EcoEnvironment): EnvironmentObservation[] {
  return content.sources.flatMap((contribution) => {
    const answers = contribution.content.environmentAnswers?.[environment.id] || {};
    const notes = contribution.content.environmentNotes?.[environment.id] || {};
    const values = ENVIRONMENT_FIELDS.flatMap(([id, label]) => {
      const answer = text(answers[id]);
      const note = notes[id]?.trim() || "";
      return [
        ...(answer ? [{ label, value: answer }] : []),
        ...(note && note !== answer ? [{ label: `הערה — ${label}`, value: note }] : []),
      ];
    });
    if (!values.length) return [];
    return [{
      contribution,
      professionLabel: ecologicalProfessionLabel(contribution.profession),
      values,
    }];
  });
}
