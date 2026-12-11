export const SESSION_CHART_METRICS = [
  {
    id: "cooperation",
    label: "שיתוף פעולה",
    options: [
      { score: 4, label: "מצוין" },
      { score: 3, label: "טוב" },
      { score: 2, label: "חלקי" },
      { score: 1, label: "נמוך" },
    ],
  },
  {
    id: "focus",
    label: "מיקוד וריכוז",
    options: [
      { score: 4, label: "גבוה" },
      { score: 3, label: "בינוני" },
      { score: 2, label: "נמוך" },
      { score: 1, label: "מוסח" },
    ],
  },
  {
    id: "progress",
    label: "התקדמות במפגש",
    options: [
      { score: 4, label: "משמעותית" },
      { score: 3, label: "מתונה" },
      { score: 2, label: "מינימלית" },
      { score: 1, label: "ללא שינוי" },
    ],
  },
] as const;

export type SessionChartMetric = (typeof SESSION_CHART_METRICS)[number];

export type ChartMetricValueDetails = {
  value: number | null;
  status: "valid" | "missing" | "unknown";
  savedValue?: string;
};

export type UnknownSessionChartMetric = {
  sessionId: string;
  date: string;
  metricLabel: string;
  value: string;
  isLocked: boolean;
};

export function getChartMetricValueDetails(
  observations: string,
  metric: SessionChartMetric,
): ChartMetricValueDetails {
  const escapedLabel = metric.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = String(observations || "").match(
    new RegExp(`\\*\\*${escapedLabel}:\\*\\*[ \\t]*([^\\n]*)`),
  );
  const savedValue = match?.[1]?.trim();
  if (!savedValue || savedValue === "לא צוין") return { value: null, status: "missing" };

  const option = metric.options.find((candidate) => candidate.label === savedValue);
  return option
    ? { value: option.score, status: "valid", savedValue }
    : { value: null, status: "unknown", savedValue };
}

export function getUnknownSessionChartMetrics(
  sessions: readonly {
    id: string;
    date: string;
    observations?: string | null;
    notes?: string | null;
    is_locked?: boolean | null;
  }[],
): UnknownSessionChartMetric[] {
  return sessions.flatMap((session) => {
    const observations = session.observations || session.notes || "";
    return SESSION_CHART_METRICS.flatMap((metric) => {
      const details = getChartMetricValueDetails(observations, metric);
      if (details.status !== "unknown" || !details.savedValue) return [];
      return [{
        sessionId: session.id,
        date: session.date,
        metricLabel: metric.label,
        value: details.savedValue,
        isLocked: Boolean(session.is_locked),
      }];
    });
  });
}

export function replaceSessionChartMetricValue(
  observations: string,
  metricLabel: string,
  value: string,
): string {
  const escapedLabel = metricLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const metricLine = new RegExp(`^\\s*\\*\\*${escapedLabel}:\\*\\*[ \\t]*[^\\n]*$`);
  const lines = String(observations || "").split("\n");
  let replaced = false;
  const updatedLines = lines.map((line) => {
    if (!metricLine.test(line)) return line;
    replaced = true;
    return `**${metricLabel}:** ${value}`;
  });

  if (!replaced) updatedLines.push(`**${metricLabel}:** ${value}`);
  return updatedLines.join("\n").trim();
}
