import React, { useState } from "react";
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
import { Loader2, AlertTriangle, Eye, MessageSquare } from "lucide-react";
import { useSystemMessages } from "@/hooks/use-system-messages";
import { useAdminSupportMessages } from "@/hooks/use-admin-support-messages";
import { useOrganizations } from "@/hooks/use-organizations";
import { SendMessageDialog } from "@/components/SendMessageDialog";
import { AdminDataError } from "@/components/AdminDataError";
import { AdminSupportMessageStatus } from "@/lib/models";
import { showError, showSuccess } from "@/utils/toast";

const supportStatusLabels: Record<AdminSupportMessageStatus, string> = {
  open: "חדש",
  in_progress: "בטיפול",
  resolved: "טופל",
};

function AdminSupportInbox() {
  const {
    messages,
    loading,
    error,
    refetch,
    updateStatus,
  } = useAdminSupportMessages();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const handleStatusChange = async (
    id: string,
    status: AdminSupportMessageStatus,
  ) => {
    setUpdatingId(id);
    try {
      await updateStatus(id, status);
      showSuccess("סטטוס הפנייה עודכן.");
    } catch (statusError: any) {
      showError(statusError?.message || "עדכון הסטטוס נכשל.");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">פניות מהמטפלים</h2>
          <p className="text-slate-500 text-sm mt-1">
            הודעות שנשלחו מתוך המערכת למנהל המערכת
          </p>
        </div>
        <Button variant="outline" onClick={() => void refetch()} disabled={loading}>
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "רענון"}
        </Button>
      </div>
      <Card className="border-none overflow-hidden">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">שולח</TableHead>
                  <TableHead className="text-right">נושא</TableHead>
                  <TableHead className="text-right">סטטוס</TableHead>
                  <TableHead className="text-right">תאריך</TableHead>
                  <TableHead className="text-right">פעולות</TableHead>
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
                ) : messages.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-12 text-slate-400">
                      אין פניות חדשות מהמטפלים.
                    </TableCell>
                  </TableRow>
                ) : (
                  messages.map((message) => (
                    <React.Fragment key={message.id}>
                      <TableRow>
                        <TableCell>
                          <div className="font-medium">
                            {message.therapist?.full_name || "משתמש שהוסר"}
                          </div>
                          {message.therapist?.email && (
                            <div className="text-xs text-slate-500" dir="ltr">
                              {message.therapist.email}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="font-medium">{message.subject}</TableCell>
                        <TableCell>
                          <select
                            aria-label={`סטטוס ${message.subject}`}
                            value={message.status}
                            disabled={updatingId === message.id}
                            onChange={(event) =>
                              void handleStatusChange(
                                message.id,
                                event.target.value as AdminSupportMessageStatus,
                              )
                            }
                            className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm"
                          >
                            {Object.entries(supportStatusLabels).map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </TableCell>
                        <TableCell>{message.created_at?.slice(0, 10) || "-"}</TableCell>
                        <TableCell>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedId(
                                expandedId === message.id ? null : message.id,
                              )
                            }
                            className="text-primary text-sm font-medium flex items-center gap-1"
                          >
                            <Eye className="w-4 h-4" />
                            {expandedId === message.id ? "הסתר" : "צפה"}
                          </button>
                        </TableCell>
                      </TableRow>
                      {expandedId === message.id && (
                        <TableRow>
                          <TableCell colSpan={5} className="bg-slate-50">
                            <div className="p-3 text-sm text-slate-700 whitespace-pre-wrap">
                              {message.content}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

const AdminMessages = () => {
  const { messages, loading, error, refetch } = useSystemMessages();
  const { organizations } = useOrganizations();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const targetLabels: Record<string, string> = {
    all: "כל המטפלים",
    clinic: "קליניקות",
    school: "בתי ספר",
    organization_id: "ארגון ספציפי",
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">מרכז הודעות</h1>
          <p className="text-slate-500 text-sm mt-1">ניהול הודעות מערכת למטפלים</p>
        </div>
        <SendMessageDialog organizations={organizations} onSuccess={refetch} />
      </div>

      <AdminSupportInbox />

      <Card className="border-none overflow-hidden">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">נושא</TableHead>
                  <TableHead className="text-right">יעד</TableHead>
                  <TableHead className="text-right">דחיפות</TableHead>
                  <TableHead className="text-right">נקראו</TableHead>
                  <TableHead className="text-right">תאריך</TableHead>
                  <TableHead className="text-right">פעולות</TableHead>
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
                ) : messages.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-16">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-300">
                          <MessageSquare className="w-6 h-6" />
                        </div>
                        <p className="text-slate-400 text-sm">לא נשלחו הודעות מערכת עדיין.</p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  messages.map((m) => (
                    <React.Fragment key={m.id}>
                      <TableRow>
                        <TableCell className="font-medium">{m.title}</TableCell>
                        <TableCell>{targetLabels[m.target_type] || m.target_type}</TableCell>
                        <TableCell>
                          {m.is_urgent ? (
                            <Badge className="bg-red-50 text-red-600 gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              דחוף
                            </Badge>
                          ) : (
                            <Badge variant="outline">רגיל</Badge>
                          )}
                        </TableCell>
                        <TableCell>{m.read_count || 0}</TableCell>
                        <TableCell>{m.created_at?.slice(0, 10) || "-"}</TableCell>
                        <TableCell>
                          <button
                            onClick={() =>
                              setExpandedId(expandedId === m.id ? null : m.id)
                            }
                            className="text-primary text-sm font-medium flex items-center gap-1"
                          >
                            <Eye className="w-4 h-4" />
                            {expandedId === m.id ? "הסתר" : "צפה"}
                          </button>
                        </TableCell>
                      </TableRow>
                      {expandedId === m.id && (
                        <TableRow>
                          <TableCell colSpan={6} className="bg-slate-50">
                            <div className="p-3 text-sm text-slate-700 whitespace-pre-wrap">
                              {m.content}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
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

export default AdminMessages;
