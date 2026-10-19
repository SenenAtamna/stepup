import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2, AlertTriangle, Clock, UserX, Building, Bell, UserPlus } from "lucide-react";
import { useSystemAlerts } from "@/hooks/use-system-alerts";
import { AdminDataError } from "@/components/AdminDataError";

import type { LucideIcon } from "lucide-react";

const typeConfig: Record<string, { label: string; icon: LucideIcon; color: string }> = {
  expiring: { label: "מנוי עומד לפוג", icon: Clock, color: "bg-amber-50 text-amber-600" },
  inactive: { label: "מטפל לא פעיל", icon: UserX, color: "bg-slate-50 text-slate-600" },
  org_quota: { label: "ארגון במכסה", icon: Building, color: "bg-red-50 text-red-600" },
  new_user: { label: "משתמש חדש", icon: UserPlus, color: "bg-emerald-50 text-emerald-700" },
};

function formatAlertDate(value: string): string {
  if (!value.includes("T")) return value.slice(0, 10) || "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10) || "-";
  return new Intl.DateTimeFormat("he-IL", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

const AdminAlerts = () => {
  const { alerts, loading, error, refetch } = useSystemAlerts({
    refreshIntervalMs: 60_000,
  });

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">התראות מערכת</h1>
          <p className="text-slate-500 text-sm mt-1">התראות שדורשות תשומת לב</p>
        </div>
        <Button variant="outline" onClick={refetch} className="h-10 text-sm">
          רענן
        </Button>
      </div>

      <Card className="border-none overflow-hidden">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">סוג</TableHead>
                  <TableHead className="text-right">הודעה</TableHead>
                  <TableHead className="text-right">יעד</TableHead>
                  <TableHead className="text-right">אימות אימייל</TableHead>
                  <TableHead className="text-right">תאריך</TableHead>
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
                ) : alerts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-16">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-300">
                          <Bell className="w-6 h-6" />
                        </div>
                        <p className="text-slate-400 text-sm">אין התראות כרגע במערכת.</p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  alerts.map((alert) => {
                    const config = typeConfig[alert.type] || {
                      label: alert.type,
                      icon: AlertTriangle,
                      color: "bg-slate-50 text-slate-600",
                    };
                    const Icon = config.icon;
                    return (
                      <TableRow key={alert.id} data-testid={`system-alert-${alert.type}-${alert.id}`}>
                        <TableCell>
                          <Badge className={`${config.color} gap-1`}>
                            <Icon className="w-3 h-3" />
                            {config.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-medium text-sm">{alert.message}</TableCell>
                        <TableCell>{alert.target_name}</TableCell>
                        <TableCell>
                          {alert.type === "new_user" && alert.verification_status ? (
                            <Badge
                              className={
                                alert.verification_status === "verified"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : alert.verification_status === "awaiting_verification"
                                    ? "bg-amber-50 text-amber-700"
                                    : "bg-slate-50 text-slate-600"
                              }
                            >
                              {alert.verification_status === "verified"
                                ? "האימייל אומת"
                                : alert.verification_status === "awaiting_verification"
                                  ? "ממתין/ה לאימות"
                                  : "מצב האימות לא זמין"}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>{formatAlertDate(alert.created_at || "")}</TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminAlerts;
