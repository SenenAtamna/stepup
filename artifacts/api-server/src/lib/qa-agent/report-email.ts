import { isEmailDeliveryDisabled, sendEmailViaProvider } from "../email-delivery";
import type { QaActionRecord, QaAgentSummary } from "./types";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeReportText(value: string): string {
  return value
    .replace(/https?:\/\/\S+/giu, "[כתובת הוסרה]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu, "[כתובת הוסרה]")
    .replace(/\beyJ[a-zA-Z0-9_-]{16,}(?:\.[a-zA-Z0-9_-]+){0,2}\b/gu, "[ערך רגיש הוסר]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/giu, "[מזהה הוסר]")
    .slice(0, 500);
}

function formatJerusalemDate(value: string): string {
  return new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatDuration(startedAt: string, finishedAt: string): number {
  return Math.max(0, new Date(finishedAt).getTime() - new Date(startedAt).getTime());
}

function rowForAction(action: QaActionRecord): string {
  const status = action.status === "confirmed" ? "אושר" : "נכשל";
  return `<tr><td>${escapeHtml(safeReportText(action.module))}</td><td>${escapeHtml(safeReportText(action.action))}</td><td>${status}</td><td>${action.durationMs} ms</td><td>${escapeHtml(safeReportText(action.confirmation))}</td><td>${escapeHtml(safeReportText(action.error ?? ""))}</td></tr>`;
}

export function buildQaAgentSummaryEmail(summary: QaAgentSummary): {
  subject: string;
  html: string;
  text: string;
  metrics: {
    confirmedActions: number;
    failedActions: number;
    verifiedFiles: number;
    cleanupStatus: string;
    durationMs: number;
  };
} {
  const confirmedActions = summary.actions.filter((action) => action.status === "confirmed").length;
  const failedActions = summary.actions.filter((action) => action.status === "failed").length;
  const verifiedFiles = summary.actions.filter((action) => action.fileVerified).length;
  const success = failedActions === 0 && summary.cleanup.status === "confirmed";
  const title = success ? "✓ הפעולות אושרו" : "✗ נמצאו כשלים טכניים";
  const durationMs = formatDuration(summary.startedAt, summary.finishedAt);
  const cleanupStatus = [
    `Storage: ${summary.cleanup.storage}`,
    `DB: ${summary.cleanup.database}`,
    `Auth: ${summary.cleanup.auth}`,
  ].join(" · ");
  const tableRows = summary.actions.length
    ? summary.actions.map(rowForAction).join("")
    : '<tr><td colspan="6">לא נרשמו פעולות</td></tr>';
  const errorItems = summary.actions
    .filter((action) => action.status === "failed")
    .map((action) => `<li>${escapeHtml(safeReportText(action.module))} — ${escapeHtml(safeReportText(action.action))}: ${escapeHtml(safeReportText(action.error ?? "כשל לא מפורט"))}</li>`)
    .join("");
  const cleanupErrors = summary.cleanup.errors
    .map((error) => `<li>${escapeHtml(safeReportText(error))}</li>`)
    .join("");
  const subject = `${success ? "QA אושר" : "QA נכשל"} — ${summary.runId}`;
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"></head><body style="margin:0;background:#f3f6fa;color:#17253a;font-family:Arial,sans-serif;direction:rtl;text-align:right"><main style="max-width:820px;margin:24px auto;padding:28px;background:#fff;border-radius:14px"><h1>${title}</h1><p>מזהה ריצה: <bdi dir="ltr">${escapeHtml(summary.runId)}</bdi></p><p>התחלה: ${escapeHtml(formatJerusalemDate(summary.startedAt))}<br>סיום: ${escapeHtml(formatJerusalemDate(summary.finishedAt))}</p><h2>סיכום</h2><ul><li>פעולות שאושרו: ${confirmedActions}</li><li>פעולות שנכשלו: ${failedActions}</li><li>קבצים שאומתו פיזית: ${verifiedFiles}</li><li>ניקוי Storage ו-DB: ${escapeHtml(cleanupStatus)}</li><li>משך הריצה: ${durationMs} ms</li></ul><h2>אישורים טכניים</h2><div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;text-align:right"><thead><tr><th>מודול</th><th>פעולה</th><th>סטטוס</th><th>משך</th><th>אישור</th><th>שגיאה</th></tr></thead><tbody>${tableRows}</tbody></table></div>${errorItems || cleanupErrors ? `<h2>שגיאות</h2><ul>${errorItems}${cleanupErrors}</ul>` : ""}</main></body></html>`;
  const text = [
    title,
    `מזהה ריצה: ${summary.runId}`,
    `התחלה: ${formatJerusalemDate(summary.startedAt)}`,
    `סיום: ${formatJerusalemDate(summary.finishedAt)}`,
    `פעולות שאושרו: ${confirmedActions}; פעולות שנכשלו: ${failedActions}`,
    `קבצים שאומתו פיזית: ${verifiedFiles}`,
    `ניקוי Storage ו-DB: ${cleanupStatus}`,
    `משך הריצה: ${durationMs} ms`,
    "אישורים טכניים:",
    ...summary.actions.map((action) =>
      `${action.status === "confirmed" ? "אושר" : "נכשל"} | ${safeReportText(action.module)} | ${safeReportText(action.action)} | ${action.durationMs} ms | ${safeReportText(action.confirmation)}${action.error ? ` | שגיאה: ${safeReportText(action.error)}` : ""}`,
    ),
    ...summary.cleanup.errors.map((error) => `שגיאת ניקוי: ${safeReportText(error)}`),
  ].join("\n");
  return {
    subject,
    html,
    text,
    metrics: { confirmedActions, failedActions, verifiedFiles, cleanupStatus, durationMs },
  };
}

export async function sendQaAgentSummaryEmail(
  summary: QaAgentSummary,
): Promise<{ status: "sent" | "disabled" | "missing_configuration"; metrics: ReturnType<typeof buildQaAgentSummaryEmail>["metrics"] }> {
  const report = buildQaAgentSummaryEmail(summary);
  if (isEmailDeliveryDisabled()) return { status: "disabled", metrics: report.metrics };

  const recipient = process.env.QA_REPORT_EMAIL_TO?.trim() || process.env.ADMIN_NOTIFICATION_EMAIL?.trim();
  const sender = process.env.MAIL_FROM?.trim();
  if (!recipient || !sender) {
    return { status: "missing_configuration", metrics: report.metrics };
  }
  if (process.env.EMAIL_DELIVERY_TEST_MODE === "1" && !process.env.EMAIL_DELIVERY_CAPTURE_FILE) {
    throw new Error("דוח QA במצב בדיקה דורש EMAIL_DELIVERY_CAPTURE_FILE כדי למנוע שליחת מייל אמיתי");
  }

  const response = await sendEmailViaProvider({
    method: "POST",
    headers: { "Idempotency-Key": `qa-agent-summary/${summary.runId}` },
    body: {
      from: sender,
      to: [recipient],
      subject: report.subject,
      html: report.html,
      text: report.text,
    },
  });
  if (!response.ok) throw new Error(`שליחת דוח QA נכשלה (HTTP ${response.status})`);
  return { status: "sent", metrics: report.metrics };
}
