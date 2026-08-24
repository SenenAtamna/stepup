import React, { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import { useOrganizations } from "@/hooks/use-organizations";
import { SendMessageDialog } from "@/components/SendMessageDialog";
import { AdminDataError } from "@/components/AdminDataError";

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
