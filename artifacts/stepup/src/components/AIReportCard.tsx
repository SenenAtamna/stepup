import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  FileText,
  BrainCircuit,
  TrendingUp,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Calendar,
  Loader2,
  FileDown,
  Printer,
  Sparkles,
  Share2,
  MoreHorizontal,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AIReport } from "@/hooks/use-ai-reports";
import { formatAppDate } from "@/lib/utils";
import { openReportDocx } from "@/utils/iepDocx";
import { generatePDF } from "@/utils/pdf";
import { buildIepPdfData, type IepPdfChild } from "@/utils/iep-pdf";
import { hebrewCategory, hebrewReportKind, hebrewStatus, isArchivedIepReport } from "@/lib/status-labels";
import type { DocumentDelivery } from "@/lib/smartContent";
import { canRetryDocumentDelivery, deliveryStatusLabel } from "@/lib/document-delivery";
import { ReportShareDialog } from "@/components/ReportShareDialog";
import { normalizeAutismWording } from "@/utils/diagnosis";
import { ClinicalWorkDisclaimer } from "@/components/ClinicalWorkDisclaimer";
import { DocxPreviewDialog } from "@/components/DocxPreviewDialog";
import type { DocxPreviewDocument } from "@/lib/docx-preview";
import { showError } from "@/utils/toast";

interface AIReportCardProps {
  report: AIReport;
  onMarkAsRead?: (id: string) => void;
  defaultExpanded?: boolean;
  delivery?: DocumentDelivery;
  onRetryDelivery?: (reportId: string) => Promise<void>;
  /** Author-only control. Recipient views must set readOnly. */
  canShare?: boolean;
  readOnly?: boolean;
  child?: IepPdfChild;
  compact?: boolean;
  hideClinicalDisclaimer?: boolean;
  compactPrivateActions?: boolean;
}

function asList(value: unknown): any[] {
  return Array.isArray(value) ? value : [];
}

const typeConfig = {
  iep: {
    icon: <BrainCircuit className="w-4 h-4" />,
    label: "תל\"א",
    color: "bg-violet-50 text-violet-700 border-violet-200",
  },
  iep_archive: {
    icon: <BrainCircuit className="w-4 h-4" />,
    label: "תל\"א (היסטוריה)",
    color: "bg-slate-100 text-slate-500 border-slate-200",
  },
  progress: {
    icon: <TrendingUp className="w-4 h-4" />,
    label: "סיכום טיפול",
    color: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  alert: {
    icon: <AlertTriangle className="w-4 h-4" />,
    label: "התראה",
    color: "bg-rose-50 text-rose-700 border-rose-200",
  },
  summary: {
    icon: <FileText className="w-4 h-4" />,
    label: "סיכום",
    color: "bg-sky-50 text-sky-700 border-sky-200",
  },
};

const AIReportCard: React.FC<AIReportCardProps> = ({
  report,
  onMarkAsRead,
  defaultExpanded = false,
  delivery,
  onRetryDelivery,
  canShare = false,
  readOnly = false,
  child,
  compact = false,
  hideClinicalDisclaimer = false,
  compactPrivateActions = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [downloadingDocx, setDownloadingDocx] = useState(false);
  const [docxPreviewDocument, setDocxPreviewDocument] = useState<DocxPreviewDocument | null>(null);
  const [printingPdf, setPrintingPdf] = useState(false);
  const [retryingDelivery, setRetryingDelivery] = useState(false);
  const config = (isArchivedIepReport(report) ? typeConfig.iep_archive : typeConfig[report.type]) ?? typeConfig.summary;
  const content = normalizeAutismWording((report.content || {}) as Record<string, any>) as Record<string, any>;
  const isIepReport = report.type === "iep" || isArchivedIepReport(report);
  const kindLabel = hebrewReportKind(
    isArchivedIepReport(report) ? "iep_archive" : report.type,
    content.kind,
  );
  const canDownloadDocx =
    isIepReport ||
    isArchivedIepReport(report) ||
    report.type === "progress" ||
    report.type === "summary";
  const canPrintPdf = !readOnly && isIepReport && Boolean(child?.name);
  const listItemClass = compactPrivateActions ? "mr-4 list-disc marker:text-current" : "";
  const listItemText = (value: string) => compactPrivateActions ? value : `• ${value}`;

  const handleOpenDocx = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (downloadingDocx) return;
    setDownloadingDocx(true);
    try {
      const preview = await openReportDocx(report.id, child?.name, kindLabel);
      if (preview) setDocxPreviewDocument(preview);
    } finally {
      setDownloadingDocx(false);
    }
  };

  const printPdf = async () => {
    if (!child || printingPdf) return;
    setPrintingPdf(true);
    try {
      await generatePDF(
        "iep",
        buildIepPdfData(content, child),
        "תל״א",
        child.name,
      );
    } catch {
      showError("לא ניתן להפיק PDF כרגע.");
    } finally {
      setPrintingPdf(false);
    }
  };

  const retryDelivery = async () => {
    if (!onRetryDelivery || retryingDelivery) return;
    setRetryingDelivery(true);
    try {
      await onRetryDelivery(report.id);
    } catch {
      // The owning delivery handler already reports the failure to the user.
    } finally {
      setRetryingDelivery(false);
    }
  };

  const renderContent = () => {
    const strengths = asList(content.strengths_and_successes);
    const recommendations = asList(content.recommendations);
    const parentRecommendations = asList(content.parent_recommendations);
    const goals = asList(content.goals);
    const trends = asList(content.trends);
    const goalAnalysis = asList(content.goal_analysis);
    const possibleCauses = asList(content.possible_causes);
    const strategyChanges = asList(content.strategy_changes);
    const adaptations = asList(content.environmental_adaptations);

    if (
      (report.type === "iep" || report.type === "iep_archive" || isArchivedIepReport(report)) &&
      (goals.length > 0 || content.summary)
    ) {
      return (
        <div className="space-y-3">
          {child?.diagnosis && (
            <p className="text-[10px] md:text-xs text-slate-500">
              <span className="font-semibold">אבחנה:</span>{" "}
              {normalizeAutismWording(child.diagnosis)}
            </p>
          )}
          {content.school_year && (
            <div className="text-[10px] md:text-xs font-semibold text-slate-500">
              שנת לימודים: {content.school_year}
            </div>
          )}
          {content.summary && (
            <div>
              <p className="text-[10px] md:text-xs font-bold text-slate-700 mb-1">
                רקע ותקציר
              </p>
              <p className="text-xs md:text-sm text-slate-700 leading-relaxed">
                {content.summary}
              </p>
            </div>
          )}
          {strengths.length > 0 && (
            <div className="bg-emerald-50 rounded-xl p-3 border border-emerald-100">
              <p className="text-[10px] md:text-xs font-semibold text-emerald-800 mb-1 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> חוזקות והצלחות
              </p>
              <ul className="text-[10px] md:text-xs text-emerald-700 space-y-0.5">
                {strengths.map((s: string, i: number) => (
                  <li key={i} className={listItemClass}>{listItemText(s)}</li>
                ))}
              </ul>
            </div>
          )}
          {content.present_level && (
            <div>
              <p className="text-[10px] md:text-xs font-bold text-slate-700 mb-1">
                תפקוד נוכחי לפי תחומים
              </p>
              <p className="text-xs md:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                {content.present_level}
              </p>
            </div>
          )}
          {goals.length > 0 && (
            <>
              <p className="text-[10px] md:text-xs font-bold text-slate-700">
                מטרות שנתיות
              </p>
              <div className="space-y-2">
                {goals.map((goal: any, idx: number) => (
                  <div
                    key={goal.id || idx}
                    className="bg-white rounded-xl p-3 border border-slate-100"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10px] font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                        מטרה {idx + 1}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {hebrewCategory(goal.category)}
                      </span>
                    </div>
                    <p className="text-xs md:text-sm font-medium text-slate-800 mb-1.5">
                      {goal.description}
                    </p>
                    {asList(goal.indicators).length > 0 && (
                      <div className="text-[10px] md:text-xs text-slate-500 mb-1">
                        <span className="font-semibold">אינדיקטורים:</span>{" "}
                        {asList(goal.indicators).join(", ")}
                      </div>
                    )}
                    {asList(goal.strategies).length > 0 && (
                      <div className="text-[10px] md:text-xs text-slate-500">
                        <span className="font-semibold">אסטרטגיות:</span>{" "}
                        {asList(goal.strategies).join(", ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          {recommendations.length > 0 && (
            <div className="bg-slate-50 rounded-xl p-3">
              <p className="text-[10px] md:text-xs font-semibold text-slate-700 mb-1">
                המלצות מקצועיות
              </p>
              <ul className="text-[10px] md:text-xs text-slate-600 space-y-0.5">
                {recommendations.map((r: string, i: number) => (
                  <li key={i} className={listItemClass}>{listItemText(r)}</li>
                ))}
              </ul>
            </div>
          )}
          {parentRecommendations.length > 0 && (
            <div className="bg-pink-50 rounded-xl p-3">
              <p className="text-[10px] md:text-xs font-semibold text-pink-700 mb-1">
                המלצות להורים/בית
              </p>
              <ul className="text-[10px] md:text-xs text-slate-600 space-y-0.5">
                {parentRecommendations.map((r: string, i: number) => (
                  <li key={i} className={listItemClass}>{listItemText(r)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      );
    }

    if (report.type === "progress" && content.kind === "parent_snapshot") {
      return (
        <div className="space-y-3">
          {child?.diagnosis && (
            <p className="text-[10px] md:text-xs text-slate-500">
              <span className="font-semibold">אבחנה:</span>{" "}
              {normalizeAutismWording(child.diagnosis)}
            </p>
          )}
          {content.summary && (
            <p className="text-xs md:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
              {content.summary}
            </p>
          )}
          {content.homeTip && (
            <div className="bg-amber-50 rounded-xl p-3 border border-amber-100">
              <p className="text-[10px] md:text-xs font-semibold text-amber-800 mb-1">
                טיפ קטן לבית
              </p>
              <p className="text-[10px] md:text-xs text-amber-700">{content.homeTip}</p>
            </div>
          )}
          {strengths.length > 0 && (
            <div className="bg-emerald-50 rounded-xl p-3 border border-emerald-100">
              <p className="text-[10px] md:text-xs font-semibold text-emerald-800 mb-1 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> נקודות אור
              </p>
              <ul className="text-[10px] md:text-xs text-emerald-700 space-y-0.5">
                {strengths.map((s: string, i: number) => (
                  <li key={i} className={listItemClass}>{listItemText(s)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      );
    }

    if (report.type === "progress" && (goalAnalysis.length > 0 || content.summary)) {
      return (
        <div className="space-y-3">
          {child?.diagnosis && (
            <p className="text-[10px] md:text-xs text-slate-500">
              <span className="font-semibold">אבחנה:</span>{" "}
              {normalizeAutismWording(child.diagnosis)}
            </p>
          )}
          {content.summary && (
            <p className="text-xs md:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
              {content.summary}
            </p>
          )}
          {content.homeTip && (
            <div className="bg-amber-50 rounded-xl p-3 border border-amber-100">
              <p className="text-[10px] md:text-xs font-semibold text-amber-800 mb-1">
                טיפ קטן לבית
              </p>
              <p className="text-[10px] md:text-xs text-amber-700">{content.homeTip}</p>
            </div>
          )}
          {strengths.length > 0 && (
            <div className="bg-emerald-50 rounded-xl p-3 border border-emerald-100">
              <p className="text-[10px] md:text-xs font-semibold text-emerald-800 mb-1 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> נקודות אור והצלחות בתקופה זו
              </p>
              <ul className="text-[10px] md:text-xs text-emerald-700 space-y-0.5">
                {strengths.map((s: string, i: number) => (
                  <li key={i} className={listItemClass}>{listItemText(s)}</li>
                ))}
              </ul>
            </div>
          )}
          {trends.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {trends.map((t: string, i: number) => (
                <Badge
                  key={i}
                  variant="secondary"
                  className="text-[10px] bg-emerald-50 text-emerald-700"
                >
                  {t}
                </Badge>
              ))}
            </div>
          )}
          <div className="space-y-2">
            {goalAnalysis.map((ga: any, idx: number) => (
              <div
                key={idx}
                className={`bg-white rounded-xl p-3 border ${
                  ga.status === "achieved"
                    ? "border-green-200"
                    : ga.status === "stagnant"
                    ? "border-amber-200"
                    : "border-slate-100"
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      ga.status === "achieved"
                        ? "bg-green-500"
                        : ga.status === "progressing"
                        ? "bg-blue-500"
                        : ga.status === "stagnant"
                        ? "bg-amber-500"
                        : "bg-slate-400"
                    }`}
                  />
                  <p className="text-xs md:text-sm font-medium text-slate-800">
                    {ga.goal_description}
                    {hebrewStatus(ga.status) ? (
                      <span className="text-[10px] text-slate-400 font-normal mr-2">
                        {hebrewStatus(ga.status)}
                      </span>
                    ) : null}
                  </p>
                </div>
                {ga.evidence && (
                  <p className="text-[10px] md:text-xs text-slate-500 mb-1">
                    {ga.evidence}
                  </p>
                )}
                {ga.recommendation && (
                  <p className="text-[10px] md:text-xs text-primary">
                    <span className="font-semibold">המלצה:</span> {ga.recommendation}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (report.type === "alert") {
      return (
        <div className="space-y-3">
          {possibleCauses.length > 0 && (
            <div>
              <p className="text-[10px] md:text-xs font-semibold text-slate-700 mb-1">
                סיבות אפשריות
              </p>
              <ul className="text-[10px] md:text-xs text-slate-600 space-y-0.5">
                {possibleCauses.map((c: string, i: number) => (
                  <li key={i} className={listItemClass}>{listItemText(c)}</li>
                ))}
              </ul>
            </div>
          )}
          {strategyChanges.length > 0 && (
            <div className="space-y-2">
              {strategyChanges.map((sc: any, i: number) => (
                <div key={i} className="bg-white rounded-xl p-3 border border-slate-100">
                  <p className="text-[10px] text-slate-400 line-through mb-0.5">
                    {sc.current}
                  </p>
                  <p className="text-xs md:text-sm font-medium text-slate-800 mb-1">
                    {sc.suggested}
                  </p>
                  <p className="text-[10px] md:text-xs text-slate-500">
                    {sc.rationale}
                  </p>
                </div>
              ))}
            </div>
          )}
          {adaptations.length > 0 && (
            <div className="bg-slate-50 rounded-xl p-3">
              <p className="text-[10px] md:text-xs font-semibold text-slate-700 mb-1">
                התאמות סביבתיות
              </p>
              <ul className="text-[10px] md:text-xs text-slate-600 space-y-0.5">
                {adaptations.map((a: string, i: number) => (
                  <li key={i} className={listItemClass}>{listItemText(a)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="text-xs md:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
        {content.summary || content.answer || content.insight || JSON.stringify(content, null, 2)}
      </div>
    );
  };

  const shareAction = !readOnly && canShare ? (
    <ReportShareDialog
      reportId={report.id}
      childId={report.child_id}
      reportTitle={report.title}
      trigger={<Button variant="outline" size="sm" className="min-h-10 min-w-0 whitespace-normal text-center leading-tight gap-1 px-2 text-[10px] md:text-xs" onClick={(event) => event.stopPropagation()} data-testid={`button-share-report-${report.id}`}><Share2 className="w-3 h-3" />שיתוף</Button>}
    />
  ) : null;
  const wordAction = !readOnly && canDownloadDocx ? (
    <Button
      variant="outline"
      size="sm"
      className="min-w-0 whitespace-normal text-center leading-tight h-9 gap-1 px-2 text-[10px] md:text-xs text-violet-700 border-violet-200 hover:bg-violet-50"
      onClick={handleOpenDocx}
      disabled={downloadingDocx}
      title="הורדת קובץ Word"
      data-testid={`button-download-report-word-${report.id}`}
    >
      {downloadingDocx ? <Loader2 className="w-3 h-3 animate-spin" /> : <FileDown className="w-3 h-3" />}
      הורדת Word
    </Button>
  ) : null;
  const canRetry = !readOnly && canDownloadDocx && delivery && canRetryDocumentDelivery(delivery.status) && Boolean(onRetryDelivery);
  const moreActions = canPrintPdf || canRetry;
  const overflowAction = moreActions ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9 shrink-0"
          aria-label="פעולות נוספות למסמך"
          data-testid={`button-report-more-${report.id}`}
          onClick={(event) => event.stopPropagation()}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="text-right" onClick={(event) => event.stopPropagation()}>
        {canPrintPdf && <DropdownMenuItem onSelect={() => void printPdf()} disabled={printingPdf}>
          <Printer className="ml-2 h-4 w-4" />{printingPdf ? "מכינים PDF..." : "הדפסת PDF"}
        </DropdownMenuItem>}
        {canRetry && <DropdownMenuItem onSelect={() => void retryDelivery()} disabled={retryingDelivery}>
          {retryingDelivery ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}שליחה מחדש
        </DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null;
  const expandAction = (
    <Button
      variant="ghost"
      size="icon"
      className="h-7 w-7 text-slate-400"
      onClick={(event) => {
        event.stopPropagation();
        setExpanded(!expanded);
      }}
      aria-label={expanded ? "סגירת המסמך" : "פתיחת המסמך"}
    >
      {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
    </Button>
  );
  const unreadMarker = !report.is_read ? (
    <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="מסמך לא נקרא" data-testid={`report-unread-marker-${report.id}`} />
  ) : null;

  const actionButtons = compactPrivateActions ? (
    <div className="flex w-full flex-wrap items-center justify-start gap-1 sm:w-auto sm:justify-end" data-testid={`report-actions-private-${report.id}`}>
      {shareAction}
      {wordAction}
      {overflowAction}
    </div>
  ) : (
    <div className="flex w-full flex-wrap items-center justify-start gap-1 sm:w-auto sm:justify-end">
      {unreadMarker}
      {shareAction}
      {wordAction}
      {canPrintPdf && (
        <Button
          variant="outline"
          size="sm"
          className="min-w-0 whitespace-normal text-center leading-tight h-9 gap-1 px-2 text-[10px] md:text-xs text-primary border-primary/30 hover:bg-primary/5"
          onClick={(event) => { event.stopPropagation(); void printPdf(); }}
          disabled={printingPdf}
          title="הדפסת או הורדת PDF"
          aria-label="הדפסת או הורדת PDF"
        >
          {printingPdf ? <Loader2 className="w-3 h-3 animate-spin" /> : <Printer className="w-3 h-3" />}
          הדפסת PDF
        </Button>
      )}
      {canRetry && (
        <Button
          variant="outline"
          size="sm"
          className="min-w-0 whitespace-normal text-center leading-tight h-9 px-2 text-[10px] md:text-xs"
          onClick={(event) => { event.stopPropagation(); void retryDelivery(); }}
          disabled={retryingDelivery}
        >
          {retryingDelivery ? <Loader2 className="w-3 h-3 animate-spin" /> : "שליחה מחדש"}
        </Button>
      )}
      {expandAction}
    </div>
  );

  if (compact) {
    return (
      <div className="rounded-xl border bg-white text-right" dir="rtl" data-testid={`report-row-${report.id}`}>
        <div className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
          <button type="button" className="min-w-0 flex-1 text-right" onClick={() => setExpanded(!expanded)}>
            <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-900">
              {compactPrivateActions && unreadMarker}
              <span className="truncate">{report.title}</span>
            </p>
            <p className="text-[11px] text-slate-500">{kindLabel} · {formatAppDate(report.created_at)}</p>
          </button>
          {actionButtons}
        </div>
        {expanded && (
          <div className="border-t px-3 py-3">
            {renderContent()}
          </div>
        )}
        <DocxPreviewDialog
          document={docxPreviewDocument}
          onClose={() => setDocxPreviewDocument(null)}
        />
      </div>
    );
  }

  return (
    <Card
      className={`border shadow-sm transition-all hover:shadow-md text-right ${
        !report.is_read ? "ring-1 ring-primary/10" : "opacity-80"
      }`}
      dir="rtl"
    >
      <CardHeader
        className="pb-2 p-3 md:p-4 cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <div className={`p-1.5 rounded-lg shrink-0 ${config.color}`}>
              {config.icon}
            </div>
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 break-words text-xs md:text-sm font-bold text-slate-900 sm:truncate">
                {compactPrivateActions && unreadMarker}
                <span className="min-w-0 truncate">{report.title}</span>
              </CardTitle>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <Badge variant="outline" className="text-[9px] md:text-[10px] h-5">
                  {kindLabel}
                </Badge>
                <span className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {formatAppDate(report.created_at)}
                </span>
                {report.ai_model?.includes("fallback") && (
                  <Badge className="text-[9px] bg-amber-50 text-amber-600 border-amber-200 h-5">
                    חלקי
                  </Badge>
                )}
                {canDownloadDocx && delivery && deliveryStatusLabel(delivery.status) && (
                  <Badge variant="outline" className="text-[9px] md:text-[10px] h-5">
                    {deliveryStatusLabel(delivery.status)}
                  </Badge>
                )}
              </div>
            </div>
          </div>
          {actionButtons}
        </div>
      </CardHeader>
      {expanded && (
        <CardContent className="pt-0 p-3 md:p-4">
          <ScrollArea className="max-h-[400px]">
            {renderContent()}
          </ScrollArea>
          {!hideClinicalDisclaimer && <ClinicalWorkDisclaimer className="mt-3" />}
          {!readOnly && !report.is_read && onMarkAsRead && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-[10px] md:text-xs gap-1 text-slate-500 hover:text-primary mt-3"
              onClick={() => onMarkAsRead(report.id)}
            >
              <CheckCircle2 className="w-3 h-3" />
              סמן כנקרא
            </Button>
          )}
        </CardContent>
      )}
      <DocxPreviewDialog
        document={docxPreviewDocument}
        onClose={() => setDocxPreviewDocument(null)}
      />
    </Card>
  );
};

export default AIReportCard;