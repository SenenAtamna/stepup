const METRIC_WEIGHTS: Record<string, Record<string, number>> = {
  "שיתוף פעולה": {
    "מצוין": 4,
    "טוב": 3,
    "חלקי": 2,
    "נמוך": 1,
  },
  "מיקוד": {
    "גבוה": 4,
    "בינוני": 3,
    "נמוך": 2,
    "מוסח": 1,
  },
  "מיקוד וריכוז": {
    "גבוה": 4,
    "בינוני": 3,
    "נמוך": 2,
    "מוסח": 1,
  },
  "התקדמות במפגש": {
    "משמעותית": 4,
    "מתונה": 3,
    "מינימלית": 2,
    "ללא שינוי": 1,
  },
};

export function getMetricValue(obs: string, label: string): number | null {
  const match = String(obs || "").match(new RegExp(`\\*\\*${label}:\\*\\*\\s*([^\\n]+)`));
  const val = match?.[1]?.trim();
  if (!val || val === "לא צוין") return null;
  return METRIC_WEIGHTS[label]?.[val] ?? null;
}
