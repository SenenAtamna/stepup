export const METRIC_WEIGHTS: Record<string, number> = {
  'מצוין': 4, 'גבוה': 4, 'חיונית': 4, 'משמעותית': 4,
  'טוב': 3, 'בינוני': 3, 'רגועה': 3, 'מתונה': 3,
  'חלקי': 2, 'נמוך': 2, 'חסרת שקט': 2, 'מינימלית': 2,
  'מוסח': 1, 'עייפות': 1, 'ללא שינוי': 1
};

export function getMetricValue(obs: string, label: string): number | null {
  const match = String(obs || "").match(new RegExp(`\\*\\*${label}:\\*\\*\\s*([^\\n]+)`));
  const val = match?.[1]?.trim();
  if (!val || val === "לא צוין") return null;
  return METRIC_WEIGHTS[val] ?? null;
}
