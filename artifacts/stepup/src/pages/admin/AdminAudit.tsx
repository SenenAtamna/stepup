import React, { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Download, Loader2, ClipboardList } from "lucide-react";
import { useAuditLog } from "@/hooks/use-audit-log";
import { AdminDataError } from "@/components/AdminDataError";

const AdminAudit = () => {
  const { entries, loading, error, refetch } = useAuditLog();
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [targetFilter, setTargetFilter] = useState("all");
  const [page, setPage] = useState(1);

  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filtered = entries.filter((entry) => {
    const matchesSearch = !normalizedSearch || [
      entry.action,
      entry.admin_name,
      entry.target_type,
      entry.target_id,
      JSON.stringify(entry.details),
    ].some((value) => value?.toLocaleLowerCase().includes(normalizedSearch));
    return matchesSearch &&
      (actionFilter === "all" || entry.action === actionFilter) &&
      (targetFilter === "all" || entry.target_type === targetFilter);
  });
  const rowsPerPage = 12;
  const pageCount = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const pageEntries = filtered.slice((page - 1) * rowsPerPage, page * rowsPerPage);
  const actions = [...new Set(entries.map((entry) => entry.action).filter(Boolean))].sort();
  const targetTypes = [...new Set(entries.map((entry) => entry.target_type).filter(Boolean))].sort();

  const exportCSV = () => {
    const headers = ["תאריך", "מנהל", "פעולה", "סוג יעד", "פרטים"];
    const rows = filtered.map((e) => [
      e.created_at,
      e.admin_name || "",
      e.action,
      e.target_type || "",
      JSON.stringify(e.details),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "audit_log.csv";
    a.click();
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">יומן פעולות</h1>
          <p className="text-slate-500 text-sm mt-1">תיעוד כל פעולת מנהל במערכת</p>
        </div>
        <Button variant="outline" className="gap-2 h-10 text-sm" onClick={exportCSV}>
          <Download className="w-4 h-4" />
          ייצוא CSV
        </Button>
      </div>

      <div className="relative">
        <ClipboardList className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <Input
          placeholder="חיפוש ביומן..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="pr-10"
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium text-slate-700">
          פעולה
          <select
            aria-label="סינון לפי פעולה"
            value={actionFilter}
            onChange={(event) => {
              setActionFilter(event.target.value);
              setPage(1);
            }}
            className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
          >
            <option value="all">כל הפעולות</option>
            {actions.map((action) => <option key={action} value={action}>{action}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium text-slate-700">
          סוג יעד
          <select
            aria-label="סינון לפי סוג יעד"
            value={targetFilter}
            onChange={(event) => {
              setTargetFilter(event.target.value);
              setPage(1);
            }}
            className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
          >
            <option value="all">כל סוגי היעד</option>
            {targetTypes.map((targetType) => <option key={targetType} value={targetType}>{targetType}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-slate-500" aria-live="polite">
        מוצגות {pageEntries.length} מתוך {filtered.length} רשומות
      </p>

      <Card className="border-none overflow-hidden">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">תאריך</TableHead>
                  <TableHead className="text-right">מנהל</TableHead>
                  <TableHead className="text-right">פעולה</TableHead>
                  <TableHead className="text-right">סוג יעד</TableHead>
                  <TableHead className="text-right">פרטים</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" />
                    </TableCell>
                  </TableRow>
                ) : error ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8">
                      <AdminDataError message={error} onRetry={refetch} />
                    </TableCell>
                  </TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-16">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-300">
                          <ClipboardList className="w-6 h-6" />
                        </div>
                        <p className="text-slate-400 text-sm">אין רשומות ביומן התואמות לחיפוש.</p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  pageEntries.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell>{e.created_at?.slice(0, 16).replace("T", " ") || "-"}</TableCell>
                      <TableCell className="font-medium">{e.admin_name || "-"}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{e.action}</Badge>
                      </TableCell>
                      <TableCell>{e.target_type || "-"}</TableCell>
                      <TableCell className="text-xs text-slate-500 max-w-xs truncate">
                        {e.details ? JSON.stringify(e.details) : "-"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      {pageCount > 1 ? (
        <nav className="flex flex-wrap items-center justify-center gap-3" aria-label="דפדוף ביומן הפעולות">
          <Button
            variant="outline"
            size="sm"
            aria-label="לעמוד הקודם"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            הקודם
          </Button>
          <span className="text-sm text-slate-600" aria-live="polite">
            עמוד {page} מתוך {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            aria-label="לעמוד הבא"
            disabled={page >= pageCount}
            onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
          >
            הבא
          </Button>
        </nav>
      ) : null}
    </div>
  );
};

export default AdminAudit;
