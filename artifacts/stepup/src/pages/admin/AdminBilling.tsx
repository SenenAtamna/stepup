import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Download, Loader2, CreditCard } from "lucide-react";
import { useBillingHistory } from "@/hooks/use-billing-history";
import { AdminDataError } from "@/components/AdminDataError";

const AdminBilling = () => {
  const { records, loading, error, refetch } = useBillingHistory();
  const [search, setSearch] = useState("");

  const filtered = records.filter(
    (r) =>
      r.action_type?.includes(search) ||
      r.old_value?.includes(search) ||
      r.new_value?.includes(search) ||
      r.notes?.includes(search)
  );

  const monthlyTotal = records
    .filter((r) => {
      if (!r.created_at) return false;
      const d = new Date(r.created_at);
      const now = new Date();
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    })
    .reduce((sum, r) => sum + (r.amount || 0), 0);

  const yearlyTotal = records
    .filter((r) => {
      if (!r.created_at) return false;
      return new Date(r.created_at).getFullYear() === new Date().getFullYear();
    })
    .reduce((sum, r) => sum + (r.amount || 0), 0);

  const exportCSV = () => {
    const headers = ["תאריך", "פעולה", "ערך ישן", "ערך חדש", "סכום", "הערות"];
    const rows = filtered.map((r) => [
      r.created_at,
      r.action_type,
      r.old_value || "",
      r.new_value || "",
      r.amount || "",
      r.notes || "",
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "billing.csv";
    a.click();
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">ניהול כספים</h1>
          <p className="text-slate-500 text-sm mt-1">היסטוריית תשלומים ודוחות הכנסות</p>
        </div>
        <Button variant="outline" className="gap-2 h-10 text-sm" onClick={exportCSV}>
          <Download className="w-4 h-4" />
          ייצוא CSV
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-none">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-500">הכנסות החודש</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">₪{monthlyTotal.toLocaleString()}</p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 text-emerald-600">
                <CreditCard className="w-5 h-5" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-none">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-500">הכנסות השנה</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">₪{yearlyTotal.toLocaleString()}</p>
              </div>
              <div className="p-3 rounded-xl bg-blue-50 text-blue-600">
                <CreditCard className="w-5 h-5" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-none">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-500">סה"כ רשומות</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{records.length}</p>
              </div>
              <div className="p-3 rounded-xl bg-violet-50 text-violet-600">
                <CreditCard className="w-5 h-5" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Input
        id="admin-billing-search"
        aria-label="חיפוש בדוחות"
        placeholder="חיפוש בדוחות..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <Card className="border-none overflow-hidden">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">תאריך</TableHead>
                  <TableHead className="text-right">פעולה</TableHead>
                  <TableHead className="text-right">ערך ישן</TableHead>
                  <TableHead className="text-right">ערך חדש</TableHead>
                  <TableHead className="text-right">סכום</TableHead>
                  <TableHead className="text-right">הערות</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" />
                    </TableCell>
                  </TableRow>
                ) : error ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8">
                      <AdminDataError message={error} onRetry={refetch} />
                    </TableCell>
                  </TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-16">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-300">
                          <CreditCard className="w-6 h-6" />
                        </div>
                        <p className="text-slate-400 text-sm">אין רשומות כספים התואמות לחיפוש.</p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>{r.created_at?.slice(0, 10) || "-"}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{r.action_type}</Badge>
                      </TableCell>
                      <TableCell>{r.old_value || "-"}</TableCell>
                      <TableCell>{r.new_value || "-"}</TableCell>
                      <TableCell className="font-bold">
                        {r.amount ? `₪${r.amount}` : "-"}
                      </TableCell>
                      <TableCell>{r.notes || "-"}</TableCell>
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

export default AdminBilling;
