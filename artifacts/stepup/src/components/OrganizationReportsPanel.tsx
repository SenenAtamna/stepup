import React, { useCallback, useEffect, useState } from "react";
import { Download, FileText, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";

type ReportType = "summary" | "progress";
type OrganizationReport = {
  id: string;
  type: ReportType;
  title: string;
  content: Record<string, unknown>;
  therapistProfession?: string;
  therapistName?: string;
  createdAt: string;
};

type Props = {
  childId: string;
  childName: string;
  organizationId?: string;
  canGenerate: boolean;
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

function safeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] || character);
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

function downloadWordReport(report: OrganizationReport) {
  const sections = reportText(report)
    .split("\n\n")
    .map((section) => {
      const [heading, ...lines] = section.split("\n");
      return `<h2>${safeHtml(heading)}</h2><p>${safeHtml(lines.join("\n")).replace(/\n/g, "<br/>")}</p>`;
    })
    .join("");
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"/><style>body{font-family:Arial,sans-serif;line-height:1.7;color:#172033;margin:2cm}h1{color:#143b56}h2{font-size:15pt;margin-top:1.4em}p{white-space:pre-wrap}</style></head><body><h1>${safeHtml(report.title)}</h1><p>תיק ארגוני · ${safeHtml(report.therapistProfession || "")} · ${safeHtml(dateLabel(report.createdAt))}</p>${sections}</body></html>`;
  const blob = new Blob([html], { type: "application/msword;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `StepUp-${report.type}-${report.createdAt.slice(0, 10) || "report"}.doc`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function OrganizationReportsPanel({
  childId,
  childName,
  organizationId,
  canGenerate,
}: Props) {
  const [reports, setReports] = useState<OrganizationReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState<ReportType | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const generate = async (type: ReportType) => {
    if (!canGenerate || generating) return;
    setGenerating(type);
    setError(null);
    const result = await invokeApi(
      `school-clinic/children/${childId}/reports`,
      { type: type === "progress" ? "parent_snapshot" : "summary" },
      { organizationId },
    );
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן ליצור את הדוח";
      setError(message);
      showError(message);
    } else {
      await loadReports();
      showSuccess(type === "progress" ? "העדכון להורים נשמר בתיק הארגוני" : "סיכום הטיפול נשמר בתיק הארגוני");
    }
    setGenerating(null);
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
          הדוחות נוצרים רק ממידע שנשמר בתיק הארגוני. הם נשארים נפרדים מהדוחות בתיק הפרטי וזמינים לפי הרשאות הארגון.
        </p>
        {!canGenerate && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-testid="organization-reports-read-only">
            יצירת דוח זמינה למטפל/ת עם שיוך פעיל ומקצוע מוגדר. ניתן לצפות בדוחות הקיימים.
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Button type="button" onClick={() => void generate("summary")} disabled={!canGenerate || Boolean(generating)} data-testid="button-generate-organization-summary">
            {generating === "summary" ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Sparkles className="ml-2 h-4 w-4" />}
            יצירת סיכום טיפול
          </Button>
          <Button type="button" variant="outline" onClick={() => void generate("progress")} disabled={!canGenerate || Boolean(generating)} data-testid="button-generate-organization-parent-update">
            {generating === "progress" ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Sparkles className="ml-2 h-4 w-4" />}
            יצירת עדכון להורים
          </Button>
        </div>
        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="organization-reports-error">{error}</div>}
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
                  <Button type="button" size="sm" variant="outline" onClick={() => downloadWordReport(report)} data-testid={`button-download-organization-report-${report.id}`}>
                    <Download className="ml-2 h-4 w-4" />הורדת Word
                  </Button>
                </div>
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