import {
  validatePlanDocumentContent,
  type PlanDocumentContent,
} from "@workspace/stepup-catalog/plan-documents";

export type PrivateSharedPlanType = "shared_tahi" | "shared_tala";
export type PrivateSharedPlanStatus = "draft" | "submitted";
const schemaByType = {
  shared_tahi: "tachi_inclusion_plan",
  shared_tala: "shared_ecological_tala",
} as const;
const TAHI_DOMAINS = [
  "לימודי",
  "שפתי / תקשורתי",
  "רגשי / התנהגותי",
  "חברתי",
  "מוטורי / חושי",
  "כישורי חיים והתארגנות",
];

export function validatePrivateSharedPlanContent(
  planType: PrivateSharedPlanType,
  status: PrivateSharedPlanStatus,
  input: unknown,
): { ok: true; content: PlanDocumentContent } | { ok: false; error: string } {
  const validated = validatePlanDocumentContent(schemaByType[planType], input, {
    requireComplete: status === "submitted",
    allowIncomplete: status === "draft",
  });
  if (!validated.ok) return validated;

  if (status === "submitted" && planType === "shared_tala") {
    const goals = validated.content.repeatSections?.shared_ecological_goals ?? [];
    if (!goals.length) {
      return { ok: false, error: "בתל״א משותפת יש להוסיף לפחות מטרה אקולוגית אחת לפני שליחה." };
    }
  }
  if (status === "submitted" && planType === "shared_tahi") {
    const domains = validated.content.repeatSections?.functional_profile
      ?.map((row) => row.values.functional_domain)
      .filter((domain): domain is string => typeof domain === "string") ?? [];
    if (domains.length !== TAHI_DOMAINS.length
        || TAHI_DOMAINS.some((domain) => domains.filter((value) => value === domain).length !== 1)) {
      return { ok: false, error: "בתח״י יש להציג כל אחד מששת תחומי התפקוד בדיוק פעם אחת." };
    }
  }
  return validated;
}
