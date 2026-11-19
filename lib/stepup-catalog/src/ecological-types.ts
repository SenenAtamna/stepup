/** Independent from the legacy single-profession IEP contract. */
export type EcoField = {
  readonly [key: string]: unknown;
  id: string; label: string; type: string; required: boolean;
  options?: readonly string[]; exclusive_options?: readonly string[];
  dynamic_options?: string; placeholder?: string;
};
export type EcoQuestionnaire = {
  readonly [key: string]: unknown;
  profession_key: string; profession: string; title: string; version: number;
  sections: readonly {
    section_id: string; section_title: string; repeat_for_environments?: boolean;
    fields: readonly EcoField[];
  }[];
};
export type EcoAnswers = Record<string, string | string[]>;
export type EcoContributionContent = {
  answers: EcoAnswers;
  notes: Record<string, string>;
  environmentAnswers: Record<string, EcoAnswers>;
  environmentNotes: Record<string, Record<string, string>>;
  /** Explicit professional domain selection with observed evidence; not inferred from options. */
  domainEvidence: Record<string, string>;
  /** Optional progress labels keyed by approved goal candidate ID. */
  goalProgressStatuses?: Record<string, string>;
};
export type EcoContribution = {
  id: string; organization_id: string; child_id: string; school_year: string; period: string;
  author_id: string; author_name: string; profession: string; version: number;
  created_at: string; content: EcoContributionContent;
};
export type EcoEnvironment = { id: string; label: string };
export type EcoContext = {
  institution: string; meetingDate: string; meetingDetails: string;
  documentsUsed: string; childWishes: string; parentRequests: string;
  team: string; signOff: string; formativeEvaluation: string;
  continuationRecommendations: string; disagreements: string;
  accessibilityPhysical: string; accessibilityFurniture: string;
  accessibilityTrips: string; accessibilityAssistiveTech: string;
  evaluationDate: string; evaluationTeam: string;
  accessibilityRecommendations: string; communityReferrals: string;
};
export type EcoCandidate = {
  id: string; profession: string; domainId: string; domainLabel: string;
  goal: string; activity: string; materials: string; adaptations: string[];
  /** Short-term objective rows are stored as candidates but belong under this professional goal. */
  parentCandidateId?: string;
  /** Approved selection details when the source JSON includes them. */
  objectives?: string[];
  indicators?: string[];
  strategies?: string[];
  timeline?: string;
  /** Profession-specific measurement prompts from approved JSON; older saved plans may omit them. */
  measurementGuidance?: string[];
  source: string; ageMin: number; ageMax: number;
  evidenceContributionIds: string[];
};
export type EcoProfessionalProfileFallback = {
  /** The saved professional contribution this profile was explicitly linked to. */
  sourceId: string;
  profession: string;
  strengths: string[];
  supportFocuses: string[];
  homeRecommendations: string[];
};
/** Individual organization goals shown only to a manager as reviewable inputs for the shared plan. */
export type EcoGoalProposal = {
  id: string;
  planId: string;
  schoolYear: string;
  period: string;
  profession: string;
  therapistName: string;
  description: string;
  category: string;
  approvedGoalId?: string;
  environmentLabel?: string;
  overarchingGoalId?: string;
  objectives: string[];
  indicators: string;
  strategies: string;
  accommodations: string[];
  timeline: string;
};
export type EcoObjective = { candidateId: string; timeline: string; evaluation: string };
export type EcoGoal = EcoObjective & {
  /** Explicit manager selection; old saved plans may not contain this field. */
  environmentIds?: string[];
  /** Explicit selection of an approved early-childhood support option. */
  earlyChildhoodSupportIds?: string[];
  objectives?: EcoObjective[];
  overarchingGoalIds?: string[];
};
export type EcoPlanContent = {
  schemaVersion: 1;
  configVersion: number;
  /** Explicit organization setting; optional for older saved plans. */
  educationalSettingType?: string;
  context: EcoContext;
  goals: EcoGoal[];
  /** Server-built exact JSON source content. Not accepted from client. */
  candidates: EcoCandidate[];
  sources: EcoContribution[];
  environments: EcoEnvironment[];
  /** Snapshot of manager-approved child-level goals used for explicit alignment. */
  overarchingGoals?: Array<{ id: string; label: string; status: string }>;
  /** Small, scoped snapshots from profiles linked to selected professional sources. */
  professionalProfileFallbacks?: EcoProfessionalProfileFallback[];
  child: { name: string; age: number | null };
  gaps: string[];
};
export type EcoPlan = {
  id: string; version: number; school_year: string; period: string;
  status: "draft" | "final"; created_at: string; author_name: string;
  content: EcoPlanContent;
};
export type EcoApprovedGoalOption = { value: string; label: string };

/** Goals are selectable only from a saved, finalized shared plan. */
export function approvedEcologicalGoalOptions(
  plans: EcoPlan[],
  includeHistory = false,
): EcoApprovedGoalOption[] {
  const finalized = plans
    .filter((plan) => plan.status === "final")
    .sort((left, right) => right.version - left.version || right.created_at.localeCompare(left.created_at));
  const selectedPlans = includeHistory ? finalized : finalized.slice(0, 1);
  const options = new Map<string, EcoApprovedGoalOption>();
  for (const plan of selectedPlans) {
    const candidates = new Map((plan.content?.candidates ?? []).map((candidate) => [candidate.id, candidate]));
    for (const goal of plan.content?.goals ?? []) {
      const candidate = candidates.get(goal.candidateId);
      if (!candidate || !candidate.goal.trim()) continue;
      options.set(candidate.id, {
        value: candidate.id,
        label: [candidate.domainLabel, candidate.goal].filter(Boolean).join(" · "),
      });
    }
  }
  return [...options.values()];
}
export type EcoWorkspace = {
  progress?: EcoProgressEntry[];
  manager: boolean; canContribute: boolean; profession: string | null;
  currentUserId: string; organizationId: string;
  child: { name: string; age: number | null };
  educationalSettingType?: string;
  questionnaire: EcoQuestionnaire | null;
  domains: Array<{ id: string; label: string }>;
  contributions: EcoContribution[]; plans: EcoPlan[];
  overarchingGoals: Array<{ id: string; label: string; status: string }>;
  goalProposals?: EcoGoalProposal[];
  environments: EcoEnvironment[]; configVersion: number;
  team: Array<{ id: string; name: string; profession: string; teacher: boolean }>;
};
export type EcoInput =
  | { action: "progress"; entryId: string; planId: string; goalIndex: number; objectiveIndex: number | null; observedOn: string; note: string }
  | { action: "contribution"; expectedVersion: number; content: EcoContributionContent }
  | { action: "draft"; sourceIds: string[] }
  | { action: "plan"; expectedVersion: number; configVersion: number; sourceIds: string[]; context: EcoContext; goals: EcoGoal[]; status: "draft" | "final" }
  | { action: "configuration"; expectedVersion: number; environments: EcoEnvironment[] }
  | { action: "teacher"; userId: string; enabled: boolean };
export type EcoDraft = { content: EcoPlanContent; expectedVersion: number };
export type EcoDelivery = {
  id: string;
  planId: string;
  status: "pending" | "processing" | "sent" | "failed" | "expired" | "revoked" | "redeemed";
  sentAt: string | null;
  expiresAt: string;
  attemptCount: number;
};
/** Append-only observations; indexes address the immutable approved snapshot. */
export type EcoProgressEntry = {
  id: string; organization_id: string; child_id: string; plan_id: string; plan_version: number;
  goal_index: number; objective_index: number | null; candidate_id: string;
  observed_on: string; note: string; author_id: string; author_name: string; created_at: string;
};
export type EcoTransport = {
  load: (schoolYear: string, period: string) => Promise<EcoWorkspace>;
  mutate: (schoolYear: string, period: string, input: EcoInput) => Promise<EcoDraft | { ok: true }>;
  download: (planId: string, schoolYear: string, period: string) => Promise<void>;
  sendDelivery: (planId: string, schoolYear: string, period: string) => Promise<EcoDelivery>;
  revokeDelivery: (planId: string, schoolYear: string, period: string) => Promise<EcoDelivery>;
};
export const emptyEcoContext = (): EcoContext => ({
  institution: "", meetingDate: "", meetingDetails: "", documentsUsed: "",
  childWishes: "", parentRequests: "", team: "", signOff: "",
  formativeEvaluation: "", continuationRecommendations: "", disagreements: "",
  accessibilityPhysical: "", accessibilityFurniture: "", accessibilityTrips: "",
  accessibilityAssistiveTech: "", evaluationDate: "", evaluationTeam: "",
  accessibilityRecommendations: "", communityReferrals: "",
});
export const emptyEcoContribution = (): EcoContributionContent => ({
  answers: {}, notes: {}, environmentAnswers: {}, environmentNotes: {}, domainEvidence: {}, goalProgressStatuses: {},
});
