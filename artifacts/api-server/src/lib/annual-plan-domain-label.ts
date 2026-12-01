const DOMAIN_LABELS: Record<string, string> = {
  emotional_regulation: "ויסות רגשי",
  cognitive_executive: "תפקוד קוגניטיבי וניהולי",
  communication_language: "תקשורת ושפה",
  social_participation_play: "השתתפות חברתית ומשחק",
  sensory_processing: "עיבוד חושי",
  motor_function: "תפקוד מוטורי",
  adaptive_daily_living: "תפקודי יום-יום ועצמאות",
  learning_academic_participation: "למידה והשתתפות אקדמית",
  behavior_initiative_independence: "התנהגות, יוזמה ועצמאות",
  health_safety: "בריאות ובטיחות",
  motor_gross: "מוטוריקה גסה",
  motor_fine: "מוטוריקה עדינה",
  sensory: "עיבוד חושי",
  social: "חברתי",
};

export function displayAnnualPlanDomainLabel(value: string): string {
  const normalized = value.trim().toLocaleLowerCase("en-US").replace(/[\s-]+/g, "_");
  if (!normalized) return "";
  if (DOMAIN_LABELS[normalized]) return DOMAIN_LABELS[normalized];
  return /^[a-z0-9_]+$/i.test(normalized) ? "תחום מקצועי" : value.trim();
}
