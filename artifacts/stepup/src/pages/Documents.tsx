import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Download, FileText, Loader2, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePrivateDocuments } from "@/hooks/use-ai-reports";
import type { AIReport } from "@/hooks/use-ai-reports";
import type { DocxPreviewDocument } from "@/lib/docx-preview";
import { formatAppDate } from "@/lib/utils";
import { hebrewReportKind, isArchivedIepReport } from "@/lib/status-labels";
import { openReportDocx } from "@/utils/iepDocx";
import { DocxPreviewDialog } from "@/components/DocxPreviewDialog";

type ReportTypeFilter = "all" | AIReport["type"];

function localDateKey(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function documentKind(document: { report: AIReport }): string {
  const { report } = document;
  return hebrewReportKind(
    isArchivedIepReport(report) ? "iep_archive" : report.type,
    (report.content as { kind?: string } | null)?.kind,
  );
}

export default function Documents() {
  const {
    data: documents = [],
    isLoading,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = usePrivateDocuments();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<ReportTypeFilter>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [previewDocument, setPreviewDocument] = useState<DocxPreviewDocument | null>(null);

  const filteredDocuments = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase("he");
    return documents.filter(({ report, child }) => {
      const matchesSearch =
        !normalizedSearch ||
        child.name.toLocaleLowerCase("he").includes(normalizedSearch) ||
        report.title.toLocaleLowerCase("he").includes(normalizedSearch);
      const matchesType =
        typeFilter === "all" ||
        (typeFilter === "iep_archive"
          ? isArchivedIepReport(report)
          : report.type === typeFilter && !isArchivedIepReport(report));
      const date = localDateKey(report.created_at);
      const matchesFrom = !fromDate || date >= fromDate;
      const matchesTo = !toDate || date <= toDate;
      return matchesSearch && matchesType && matchesFrom && matchesTo;
    });
  }, [documents, search, typeFilter, fromDate, toDate]);

  const handleDownload = async (reportId: string, childName: string, label: string) => {
    if (downloadingId) return;
    setDownloadingId(reportId);
    try {
      const preview = await openReportDocx(reportId, childName, label);
      if (preview) setPreviewDocument(preview);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5" dir="rtl">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">מסמכים</h1>
        <p className="text-sm text-slate-500">
          תל״אות, סיכומים ועדכונים שנוצרו בתיקים הפרטיים שלך.
        </p>
      </header>

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
          <label className="relative sm:col-span-2 xl:col-span-1">
            <span className="sr-only">חיפוש לפי שם מטופל או כותרת מסמך</span>
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="חיפוש לפי מטופל או מסמך"
              className="pr-9"
              data-testid="documents-search"
            />
          </label>

          <div>
            <label htmlFor="documents-type-filter" className="sr-only">סינון לפי סוג מסמך</label>
            <Select value={typeFilter} onValueChange={(value) => setTypeFilter(value as ReportTypeFilter)}>
              <SelectTrigger id="documents-type-filter" aria-label="סינון לפי סוג מסמך">
                <SelectValue placeholder="כל סוגי המסמכים" />
              </SelectTrigger>
              <SelectContent dir="rtl">
                <SelectItem value="all">כל סוגי המסמכים</SelectItem>
                <SelectItem value="iep">תל״א</SelectItem>
                <SelectItem value="iep_archive">תל״א (היסטוריה)</SelectItem>
                <SelectItem value="progress">סיכום טיפול ועדכון</SelectItem>
                <SelectItem value="summary">סיכום</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <label className="space-y-1 text-xs text-slate-500">
            נוצרו מתאריך
            <Input
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
              aria-label="מסמכים מתאריך"
              className="text-sm text-slate-800"
            />
          </label>
          <label className="space-y-1 text-xs text-slate-500">
            עד תאריך
            <Input
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
              aria-label="מסמכים עד תאריך"
              className="text-sm text-slate-800"
            />
          </label>
        </CardContent>
      </Card>

      {isLoading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500" role="status">
            <Loader2 className="h-5 w-5 animate-spin" />
            טוען מסמכים...
          </CardContent>
        </Card>
      ) : isError && documents.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 py-12 text-center" role="alert">
            <p className="font-semibold text-slate-800">לא ניתן לטעון את המסמכים כרגע.</p>
            <p className="text-sm text-slate-500">בדוק/י את החיבור והרשאות הגישה ונסה/י שוב.</p>
            <Button variant="outline" onClick={() => void refetch()}>ניסיון חוזר</Button>
          </CardContent>
        </Card>
      ) : (
        filteredDocuments.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-14 text-center text-slate-500">
              <FileText className="mx-auto mb-3 h-10 w-10 text-slate-300" />
              <p className="font-medium text-slate-700">
                {documents.length
                  ? "לא נמצאו מסמכים שמתאימים לחיפוש ולסינון."
                  : hasNextPage
                    ? "לא נמצאו מסמכים פרטיים בעמודים שנטענו."
                    : "עדיין לא נוצרו מסמכים בתיקים הפרטיים."}
              </p>
              {documents.length > 0 && (
                <Button
                  variant="link"
                  className="mt-1"
                  onClick={() => {
                    setSearch("");
                    setTypeFilter("all");
                    setFromDate("");
                    setToDate("");
                  }}
                >
                  ניקוי החיפוש והסינון
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <section className="space-y-2" aria-label="רשימת מסמכים">
            <p className="text-xs text-slate-500">{filteredDocuments.length} מסמכים</p>
            {filteredDocuments.map(({ report, child }) => {
              const kind = documentKind({ report });
              return (
                <Card key={report.id} data-testid={`private-document-${report.id}`}>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="break-words font-semibold text-slate-900">
                          {report.title || "מסמך ללא כותרת"}
                        </h2>
                        <Badge variant="outline">{kind}</Badge>
                      </div>
                      <p className="text-sm text-slate-600">
                        <span className="font-medium">מטופל/ת:</span> {child.name}
                      </p>
                      <p className="flex items-center gap-1 text-xs text-slate-500">
                        <CalendarDays className="h-3.5 w-3.5" />
                        {formatAppDate(report.created_at)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col gap-2 min-[420px]:flex-row">
                      <Button asChild variant="outline" className="w-full min-[420px]:w-auto">
                        <Link to={`/child/${encodeURIComponent(child.id)}?report=${encodeURIComponent(report.id)}`}>
                          פתיחה בתיק
                        </Link>
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full min-[420px]:w-auto"
                        onClick={() => void handleDownload(report.id, child.name, documentKind({ report }))}
                        disabled={downloadingId !== null}
                      >
                        {downloadingId === report.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                        הורדת Word
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </section>
        )
      )}

      {isError && documents.length > 0 && (
        <p className="text-center text-sm text-rose-700" role="alert">
          לא ניתן לטעון מסמכים נוספים כרגע.
        </p>
      )}
      {hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => void fetchNextPage()}
            disabled={isFetchingNextPage}
          >
            {isFetchingNextPage ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                טוען מסמכים...
              </>
            ) : isFetchNextPageError ? (
              "ניסיון חוזר"
            ) : (
              "טעינת מסמכים נוספים"
            )}
          </Button>
        </div>
      )}
      <DocxPreviewDialog
        document={previewDocument}
        onClose={() => setPreviewDocument(null)}
      />
    </div>
  );
}
