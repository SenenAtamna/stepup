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

  const filtered = entries.filter(
    (e) =>
      e.action?.includes(search) ||
      e.admin_name?.includes(search) ||
      e.target_type?.includes(search) ||
      JSON.stringify(e.details).includes(search)
  );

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
          onChange={(e) => setSearch(e.target.value)}
          className="pr-10"
        />
      </div>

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
                  filtered.map((e) => (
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
    </div>
  );
};

export default AdminAudit;
