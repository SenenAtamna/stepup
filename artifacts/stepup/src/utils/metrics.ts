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

export type MetricValueDetails = {
  value: number | null;
  status: "valid" | "missing" | "unknown";
};

export function getMetricValueDetails(obs: string, label: string): MetricValueDetails {
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = String(obs || "").match(new RegExp(`\\*\\*${escapedLabel}:\\*\\*[ \\t]*([^\\n]*)`));
  const val = match?.[1]?.trim();
  if (!val || val === "לא צוין") return { value: null, status: "missing" };

  const value = METRIC_WEIGHTS[label]?.[val];
  return value === undefined
    ? { value: null, status: "unknown" }
    : { value, status: "valid" };
}

export function getMetricValue(obs: string, label: string): number | null {
  return getMetricValueDetails(obs, label).value;
}
