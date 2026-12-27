export interface GoalRecommendationGateDetails {
  code: "selected_profile_domains_incomplete";
  missingAge: boolean;
  missingDomainIds: string[];
  requiresDomainSelection: boolean;
}

export class GoalRecommendationGateError extends Error implements GoalRecommendationGateDetails {
  readonly code = "selected_profile_domains_incomplete" as const;
  readonly missingAge: boolean;
  readonly missingDomainIds: string[];
  readonly requiresDomainSelection: boolean;

  constructor(input: {
    message: string;
    missingAge: boolean;
    missingDomainIds: string[];
    requiresDomainSelection: boolean;
  }) {
    super(input.message);
    this.name = "GoalRecommendationGateError";
    this.missingAge = input.missingAge;
    this.missingDomainIds = input.missingDomainIds;
    this.requiresDomainSelection = input.requiresDomainSelection;
  }
}

export function isGoalRecommendationGateError(
  error: unknown,
): error is Error & GoalRecommendationGateDetails {
  return error instanceof Error
    && (error as Error & { code?: unknown }).code === "selected_profile_domains_incomplete"
    && typeof (error as Error & { missingAge?: unknown }).missingAge === "boolean"
    && Array.isArray((error as Error & { missingDomainIds?: unknown }).missingDomainIds)
    && typeof (error as Error & { requiresDomainSelection?: unknown }).requiresDomainSelection === "boolean";
}

export function goalRecommendationGateMessage(
  error: GoalRecommendationGateDetails,
  domainLabels: Readonly<Record<string, string>>,
): string {
  if (error.missingAge) {
    return "חסר גיל תקין. עדכנו את גיל הילד/ה בפרטי התיק כדי להמשיך.";
  }
  if (error.requiresDomainSelection) {
    return "יש לבחור לפחות תחום תפקודי אחד כדי לקבל המלצות.";
  }
  const labels = error.missingDomainIds
    .flatMap((id) => domainLabels[id] ? [domainLabels[id]] : [])
    .join(", ");
  return labels
    ? `עדיין חסר מענה או הערה ב: ${labels}. בחרו תחום בסרגל השאלון כדי להשלים אותו.`
    : "נדרש להשלים מענה או הערה בתחום שנבחר. בדקו גם שבחירת המקצוע תואמת לפרופיל.";
}
