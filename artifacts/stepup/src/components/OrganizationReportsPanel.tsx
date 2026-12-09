import React, { useCallback, useEffect, useState } from "react";
import { Download, FileText, Loader2, Mail, RefreshCw, RotateCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { invokeApi } from "@/lib/apiClient";
import { buildExportFilename } from "@/lib/export-filename";
import { deliverDocxDocument } from "@/lib/docx-delivery";
import { showError, showSuccess } from "@/utils/toast";
import { startAIGenerationJob } from "@/lib/smartContent";

type ReportType = "summary" | "progress";
type DeliveryStatus = "pending" | "processing" | "sent" | "failed" | "expired" | "revoked" | "redeemed";
type OrganizationDocumentDelivery = {
  id: string;
  reportId: string;
  status: DeliveryStatus;
  sentAt: string | null;
  expiresAt: string | null;
  attemptCount: number;
};
type OrganizationReport = {
  id: string;
  type: ReportType;
  title: string;
  content: Record<string, unknown>;
  therapistProfession?: string;
  therapistName?: string;
  createdAt: string;
  documentReady?: boolean;
  canRetryDelivery?: boolean;
  delivery?: OrganizationDocumentDelivery | null;
};

type Props = {
  childId: string;
  childName: string;
  organizationId?: string;
  canGenerate: boolean;
  documentedSessionCount?: number;
  sessionCountLoading?: boolean;
};

function asText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const record = item as Record<string, unknown>;
        return [record.description, record.text, record.title]
          .find((part) => typeof part === "string") as string | undefined || "";
      }
      return "";
    }).filter(Boolean).join("\n");
  }
  return "";
}

function dateLabel(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf())
    ? value
    : new Intl.DateTimeFormat("he-IL", { dateStyle: "medium" }).format(parsed);
}

function reportText(report: OrganizationReport): string {
  const fields = [
    ["סיכום", report.content.summary],
    ["התקדמות", report.content.progress],
    ["חוזקות והצלחות", report.content.strengths_and_successes],
    ["המלצות", report.content.recommendations],
    ["הצעה לתרגול בבית", report.content.home_tip || report.content.homeTip],
  ] as const;
  return fields
    .map(([label, value]) => {
      const text = asText(value);
      return text ? `${label}\n${text}` : "";
    })
    .filter(Boolean)
    .join("\n\n");
}

function deliveryLabel(status?: DeliveryStatus) {
  switch (status) {
    case "pending": return "שליחת הקישור המאובטח ממתינה";
    case "processing": return "שליחת הקישור המאובטח מתבצעת";
    case "sent": return "הקישור המאובטח נשלח לדוא״ל חשבון המטפל/ת";
    case "redeemed": return "הקישור נפתח";
    case "expired": return "תוקף הקישור פג";
    case "revoked": return "הקישור בוטל";
    case "failed": return "שליחת הקישור נכשלה";
    default: return "שליחת הקישור לא נרשמה";
  }
}

function canRetryDelivery(report: OrganizationReport) {
  return Boolean(
    report.canRetryDelivery
    && (!report.delivery || ["failed", "expired", "revoked"].includes(report.delivery.status)),
  );
}

function reportDeliveryLabel(report: OrganizationReport) {
  if (!report.canRetryDelivery && !report.delivery) {
    return "קישור הדוא״ל זמין רק ליוצר/ת הדוח";
  }
  return deliveryLabel(report.delivery?.status);
}

export function OrganizationReportsPanel({
  childId,
  childName,
  organizationId,
  canGenerate,
  documentedSessionCount = 0,
  sessionCountLoading = false,
}: Props) {
  const [reports, setReports] = useState<OrganizationReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState<ReportType | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [backgroundJobId, setBackgroundJobId] = useState("");

  const loadReports = useCallback(async () => {
    setLoading(true);
    const result = await invokeApi(`school-clinic/children/${childId}/reports`, {}, {
      method: "GET",
      organizationId,
    });
    if (result.error || result.data?.error) {
      setReports([]);
      setError(result.data?.error || result.error?.message || "לא ניתן לטעון את הדוחות");
    } else {
      setReports(Array.isArray(result.data?.reports) ? result.data.reports : []);
      setError(null);
    }
    setLoading(false);
  }, [childId, organizationId]);

  useEffect(() => { void loadReports(); }, [loadReports]);
  useEffect(() => {
    const refreshOnJobCompletion = () => void loadReports();
    window.addEventListener("stepup:ai-job-completed", refreshOnJobCompletion);
    return () => window.removeEventListener("stepup:ai-job-completed", refreshOnJobCompletion);
  }, [loadReports]);

  const generate = async (type: ReportType) => {
    if (!canGenerate || generating || sessionCountLoading) return;
    if (documentedSessionCount < 1) {
      const message = "יש לתעד לפחות מפגש אחד לפני הפקת דוח";
      setError(message);
      showError(message);
      return;
    }
    setGenerating(type);
    setError(null);
    const result = await startAIGenerationJob({
      operation: "organization_report",
      childId,
      organizationId,
      input: { type: type === "progress" ? "parent_snapshot" : "summary" },
    });
    if (!result.ok || !result.jobId) {
      const message = result.error || "לא ניתן להתחיל את יצירת הדוח ברקע.";
      setError(message);
      showError(message);
    } else {
      setBackgroundJobId(result.jobId);
      showSuccess("יצירת הדוח התחילה ברקע. נעדכן כשהוא יהיה מוכן.");
    }
    setGenerating(null);
  };

  const downloadWordReport = async (report: OrganizationReport) => {
    if (downloading) return;
    setDownloading(report.id);
    try {
      const result = await invokeApi(
        `school-clinic/children/${childId}/reports/${report.id}/docx`,
        {},
        { method: "GET", organizationId },
      );
      if (result.error || result.data?.error || typeof result.data?.signedUrl !== "string") {
        throw new Error(result.data?.error || result.error?.message || "לא ניתן להוריד את הדוח");
      }
      const response = await fetch(result.data.signedUrl);
      if (!response.ok) throw new Error("הורדת הדוח נכשלה");
      const blob = await response.blob();
      const title = report.type === "progress" ? "דוח התקדמות" : "סיכום טיפול";
      deliverDocxDocument({
        blob,
        fileName: buildExportFilename(title, childName, "docx"),
        title,
      });
    } catch (downloadError) {
      const message = downloadError instanceof Error ? downloadError.message : "לא ניתן להוריד את הדוח";
      setError(message);
      showError(message);
    } finally {
      setDownloading(null);
    }
  };

  const retryEmail = async (report: OrganizationReport) => {
    if (!canGenerate || retrying) return;
    setRetrying(report.id);
    const result = await invokeApi(
      `school-clinic/children/${childId}/reports/${report.id}/retry-email`,
      {},
      { method: "POST", organizationId },
    );
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשלוח מחדש את הקישור";
      setError(message);
      showError(message);
    } else {
      await loadReports();
      showSuccess("נשלח קישור מאובטח לדוא״ל חשבון המטפל/ת");
    }
    setRetrying(null);
  };

  return (
    <Card className="border-none bg-white shadow-sm" data-testid="organization-reports-panel">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="flex items-center gap-2 text-lg">
          <FileText className="h-5 w-5 text-primary" />
          סיכומים ודוחות · {childName}
        </CardTitle>
        <Button type="button" variant="outline" size="sm" onClick={() => void loadReports()} disabled={loading} data-testid="button-refresh-organization-reports">
          {loading ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <RefreshCw className="ml-2 h-4 w-4" />}
          רענון
        </Button>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm leading-6 text-slate-600">
          הדוחות נוצרים רק ממידע שנשמר בתיק הארגוני. הם נשארים נפרדים מהדוחות בתיק הפרטי וזמינים לפי הרשאות הארגון. קישור Word מאובטח נשלח לדוא״ל של המטפל/ת שיצר/ה את הדוח.
        </p>
        {!canGenerate && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-testid="organization-reports-read-only">
            יצירת דוח זמינה למטפל/ת עם שיוך פעיל ומקצוע מוגדר. ניתן לצפות בדוחות הקיימים.
          </div>
        )}
        {sessionCountLoading ? (
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600" role="status" data-testid="organization-report-session-count-loading">
            טוען את מספר המפגשים המתועדים…
          </p>
        ) : documentedSessionCount === 0 ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" role="status" data-testid="organization-report-session-count-empty">
            כדי ליצור סיכום טיפול או עדכון להורים, יש לתעד קודם לפחות מפגש אחד.
          </p>
        ) : documentedSessionCount < 3 ? (
          <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm leading-6 text-blue-900" role="status" data-testid="organization-report-session-count-limited">
            הדוח יתבסס על {documentedSessionCount} {documentedSessionCount === 1 ? "מפגש מתועד" : "מפגשים מתועדים"} בלבד, ללא מסקנות על מגמה לאורך זמן.
          </p>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Button type="button" onClick={() => void generate("summary")} disabled={!canGenerate || Boolean(generating) || sessionCountLoading || documentedSessionCount < 1} data-testid="button-generate-organization-summary">
            {generating === "summary" ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Sparkles className="ml-2 h-4 w-4" />}
            יצירת סיכום טיפול
          </Button>
          <Button type="button" variant="outline" onClick={() => void generate("progress")} disabled={!canGenerate || Boolean(generating) || sessionCountLoading || documentedSessionCount < 1} data-testid="button-generate-organization-parent-update">
            {generating === "progress" ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Sparkles className="ml-2 h-4 w-4" />}
            יצירת עדכון להורים
          </Button>
        </div>
        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="organization-reports-error">{error}</div>}
        {backgroundJobId && (
          <div role="status" className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm leading-6 text-sky-900" data-testid="organization-report-background-status">
            הדוח נוצר ברקע. אפשר להמשיך לעבוד או לצאת מהמסך; נעדכן כשהוא יהיה מוכן.
          </div>
        )}
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />טוען דוחות...</div>
        ) : reports.length === 0 ? (
          <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500" data-testid="organization-reports-empty">עדיין לא נוצרו דוחות בתיק הארגוני.</p>
        ) : (
          <div className="space-y-4">
            {reports.map((report) => (
              <article key={report.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4" data-testid={`organization-report-${report.id}`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="font-semibold text-slate-900">{report.title}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {report.type === "progress" ? "עדכון להורים" : "סיכום טיפול"}
                      {" · "}{dateLabel(report.createdAt)}
                      {report.therapistName ? ` · ${report.therapistName}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => void downloadWordReport(report)} disabled={downloading === report.id || !report.documentReady} data-testid={`button-download-organization-report-${report.id}`}>
                      {downloading === report.id ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Download className="ml-2 h-4 w-4" />}
                      הורדת Word
                    </Button>
                    {canGenerate && canRetryDelivery(report) && (
                      <Button type="button" size="sm" variant="outline" onClick={() => void retryEmail(report)} disabled={retrying === report.id || !report.documentReady} data-testid={`button-retry-organization-report-email-${report.id}`}>
                        {retrying === report.id ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <RotateCw className="ml-2 h-4 w-4" />}
                        שליחת קישור מאובטח
                      </Button>
                    )}
                  </div>
                </div>
                <p className="mt-2 flex items-center gap-1 text-xs text-slate-500" data-testid={`organization-report-delivery-status-${report.id}`}>
                  <Mail className="h-3.5 w-3.5" />{reportDeliveryLabel(report)}
                </p>
                {reportText(report) ? (
                  <div className="mt-4 space-y-3">
                    {reportText(report).split("\n\n").map((section, index) => {
                      const [heading, ...lines] = section.split("\n");
                      return (
                        <div key={`${report.id}-section-${index}`}>
                          <p className="text-sm font-semibold text-slate-800">{heading}</p>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{lines.join("\n")}</p>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">הדוח נשמר, אך אין בו תוכן להצגה.</p>
                )}
              </article>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}