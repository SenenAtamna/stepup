import type { Child } from "@/lib/models";

export type GettingStartedStepId = "patient" | "profile" | "goal";

export interface GettingStartedStep {
  id: GettingStartedStepId;
  complete: boolean;
  childId?: string;
}

function hasText(value: string | null | undefined): boolean {
  return Boolean(value?.trim());
}

function hasClinicalProfileDetails(child: Child): boolean {
  return [
    child.diagnosis,
    child.background,
    child.initialObservation,
    child.sensoryStatus,
    child.sensoryNotes,
    child.motorGrossStatus,
    child.motorGrossNotes,
    child.motorFineStatus,
    child.motorFineNotes,
    child.socialStatus,
    child.socialNotes,
    child.cognitiveStatus,
    child.cognitiveNotes,
    child.adlStatus,
    child.adlNotes,
    child.strengths,
    child.adaptations,
  ].some(hasText);
}

function hasTreatmentGoal(child: Child): boolean {
  return Array.isArray(child.yearlyGoals)
    && child.yearlyGoals.some((goal) => hasText(goal?.description));
}

/**
 * Keep setup progress grounded in records the therapist already saved.
 * A single answered profile field is enough to count as started; the app does
 * not require therapists to complete every optional clinical question.
 */
export function getGettingStartedSteps(children: readonly Child[]): GettingStartedStep[] {
  const profileChild = children.find(hasClinicalProfileDetails) ?? children[0];
  const goalChild = children.find(hasTreatmentGoal) ?? profileChild;
  return [
    {
      id: "patient",
      complete: children.length > 0,
      childId: children[0]?.id,
    },
    {
      id: "profile",
      complete: children.some(hasClinicalProfileDetails),
      childId: profileChild?.id,
    },
    {
      id: "goal",
      complete: children.some(hasTreatmentGoal),
      childId: goalChild?.id,
    },
  ];
}
