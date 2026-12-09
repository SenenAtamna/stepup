import type { AIInsight, AIReport } from "@/hooks/use-ai-reports";

export type ProgressPanelStatus = "good" | "warning" | "critical" | "neutral";

export function getProgressPanelState(
  reports: readonly AIReport[],
  insights: readonly AIInsight[],
  documentedSessionCount: number,
  sessionCountLoading: boolean,
): {
  latestProgressReport: AIReport | undefined;
  activeInsights: AIInsight[];
  status: ProgressPanelStatus;
} {
  const latestProgressReport = reports.find((report) => {
    if (report.type !== "progress" && report.type !== "summary") return false;
    const content = report.content && typeof report.content === "object"
      ? report.content as Record<string, unknown>
      : {};
    return content.kind !== "parent_snapshot";
  });
  const activeInsights = latestProgressReport
    ? insights.filter((insight) => insight.created_at >= latestProgressReport.created_at)
    : [];
  const reportContent = latestProgressReport?.content && typeof latestProgressReport.content === "object"
    ? latestProgressReport.content as Record<string, unknown>
    : {};
  const reportStatus = reportContent.overall_status;
  const critical = activeInsights.some((insight) => insight.severity === "critical");
  const warning = activeInsights.some((insight) => insight.severity === "warning");
  const status: ProgressPanelStatus = sessionCountLoading
    || documentedSessionCount < 3
    || !latestProgressReport
    ? "neutral"
    : critical || reportStatus === "concerning"
      ? "critical"
      : warning || reportStatus === "moderate"
        ? "warning"
        : reportStatus === "good"
          ? "good"
          : "neutral";
  return { latestProgressReport, activeInsights, status };
}
