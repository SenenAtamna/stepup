/**
 * Authoritative entitlement defaults shared by the API and web dashboard.
 *
 * Keep this package dependency-free so both server and browser code can use
 * the same value without coupling either application to the other.
 */
export const DEFAULT_FREE_CHILD_LIMIT = 3;

/**
 * The API returns this message when a free account reaches its active-patient
 * limit, and the dashboard uses the same copy for its pre-submit warning.
 */
export function getFreeChildLimitMessage(limit = DEFAULT_FREE_CHILD_LIMIT): string {
  return `החשבון החינמי מוגבל לעד ${limit} מטופלים פעילים. לשימוש ביותר מטופלים, פנו למנהל המערכת.`;
}

export {
  inferGoalEnvironmentIds,
  matchingApprovedOverarchingGoal,
  recommendSmartGoals,
  type SmartGoalCandidate,
  type SmartGoalContext,
  type SmartGoalObservation,
  type SmartGoalRecommendation,
  type SmartOverarchingGoal,
} from "./smart-goal-recommender";
export {
  UnifiedGoalSelectionModal,
  type GoalSelectionDetails,
  type GoalSelectionOption,
} from "./UnifiedGoalSelectionModal";
