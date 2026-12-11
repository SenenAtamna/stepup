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
  unknownValue?: string;
};

export type MetricSeriesSummary = {
  validCount: number;
  startDate: string | null;
  endDate: string | null;
};

export const SESSION_METRIC_LABELS = [
  { metric: "שיתוף פעולה", sourceLabel: "שיתוף פעולה" },
  { metric: "מיקוד", sourceLabel: "מיקוד וריכוז" },
  { metric: "התקדמות", sourceLabel: "התקדמות במפגש" },
] as const;

export type UnknownSessionMetricValue = {
  metric: (typeof SESSION_METRIC_LABELS)[number]["metric"];
  originalValue: string;
};

/** Return only the exact stored text for unrecognized values; unknowns never score. */
export function getUnknownSessionMetricValues(observations: string): UnknownSessionMetricValue[] {
  return SESSION_METRIC_LABELS.flatMap(({ metric, sourceLabel }) => {
    const details = getMetricValueDetails(observations, sourceLabel);
    return details.status === "unknown" && details.unknownValue
      ? [{ metric, originalValue: details.unknownValue }]
      : [];
  });
}

export function getMetricSeriesSummary<Key extends string>(
  points: readonly {
    date: string;
    metricDetails: Partial<Record<Key, MetricValueDetails>>;
  }[],
  metricKey: Key,
): MetricSeriesSummary {
  const validPoints = points.filter((point) => {
    const details = point.metricDetails[metricKey];
    return details?.status === "valid" && Number.isFinite(details.value);
  });

  return {
    validCount: validPoints.length,
    startDate: validPoints[0]?.date ?? null,
    endDate: validPoints[validPoints.length - 1]?.date ?? null,
  };
}

export function getMetricValueDetails(obs: string, label: string): MetricValueDetails {
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = String(obs || "").match(new RegExp(`\\*\\*${escapedLabel}:\\*\\*[ \\t]*([^\\n]*)`));
  const val = match?.[1]?.trim();
  if (!val || val === "לא צוין") return { value: null, status: "missing" };

  const value = METRIC_WEIGHTS[label]?.[val];
  return value === undefined
    ? { value: null, status: "unknown", unknownValue: val }
    : { value, status: "valid" };
}

export function getMetricValue(obs: string, label: string): number | null {
  return getMetricValueDetails(obs, label).value;
}
