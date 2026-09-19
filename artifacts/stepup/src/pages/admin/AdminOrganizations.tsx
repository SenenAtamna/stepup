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
import { Search, Trash2, Loader2, Users, Building2 } from "lucide-react";
import { useOrganizations } from "@/hooks/use-organizations";
import { AddOrganizationDialog } from "@/components/AddOrganizationDialog";
import { EditOrganizationDialog } from "@/components/EditOrganizationDialog";
import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "@/utils/toast";
import { logAuditAction } from "@/lib/audit";
import ConfirmDeleteDialog from "@/components/ConfirmDeleteDialog";
import { AdminDataError } from "@/components/AdminDataError";

const AdminOrganizations = () => {
  const { organizations, loading, error, refetch } = useOrganizations();
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);

  const filtered = organizations.filter(
    (o) =>
      o.name?.includes(search) ||
      o.type?.includes(search) ||
      o.address?.includes(search)
  );

  const handleDelete = async (id: string, name: string) => {
    setDeleting(id);
    try {
      const { data: memberships, error: membersError } = await supabase
        .from("organization_memberships")
        .select("user_id")
        .eq("organization_id", id)
        .eq("status", "approved");
      if (membersError) {
        showError("לא ניתן לבדוק אם יש משתמשים בארגון. נסו שוב.");
        return;
      }
      const userIds = new Set(
        (memberships || [])
          .map((membership) => membership.user_id)
          .filter((userId): userId is string => Boolean(userId)),
      );
      if (userIds.size > 0) {
        showError("לא ניתן למחוק ארגון עם משתמשים משויכים. יש להעביר או להסיר את המשתמשים לפני המחיקה.");
        return;
      }

      const { error } = await supabase.from("organizations").delete().eq("id", id);
      if (error) {
        showError("לא ניתן למחוק את הארגון. ייתכן שיש אליו נתונים או משתמשים משויכים.");
      } else {
        await logAuditAction("delete_organization", "organization", id, { name });
        showSuccess("הארגון נמחק בהצלחה");
        refetch();
      }
    } catch (e: any) {
      showError(e.message);
    } finally {
      setDeleting(null);
    }
  };

  const typeLabels: Record<string, string> = {
    clinic: "קליניקה",
    school: "בית ספר",
    private: "פרטי",
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">ניהול ארגונים</h1>
          <p className="text-slate-500 text-sm mt-1">קליניקות ובתי ספר</p>
        </div>
        <AddOrganizationDialog onSuccess={refetch} />
      </div>

      <div className="relative">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <Input
          id="admin-organizations-search"
          aria-label="חיפוש ארגונים"
          placeholder="חיפוש לפי שם, סוג..."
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
                  <TableHead className="text-right">שם</TableHead>
                  <TableHead className="text-right">סוג</TableHead>
                  <TableHead className="text-right">מטפלים / מכסה</TableHead>
                  <TableHead className="text-right">ילדים / מכסה</TableHead>
                  <TableHead className="text-right">מסלול</TableHead>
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
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-16">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-300">
                          <Building2 className="w-6 h-6" />
                        </div>
                        <p className="text-slate-400 text-sm">לא נמצאו תוצאות התואמות לחיפוש.</p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell className="font-medium">{o.name}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{typeLabels[o.type] || o.type}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Users className="w-3 h-3 text-slate-400" />
                          <span>
                            {o.therapist_count || 0} / {o.max_therapists}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>{o.max_children}</TableCell>
                      <TableCell>
                        <Badge variant="secondary">מסלול ארגוני — עד {o.max_children} ילדים</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <EditOrganizationDialog organization={o} onSuccess={refetch} />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            onClick={() => setPendingDelete({ id: o.id, name: o.name })}
                            disabled={deleting === o.id}
                            title="מחיקת ארגון"
                            aria-label="מחיקת ארגון"
                          >
                            {deleting === o.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4 text-red-400" />
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <ConfirmDeleteDialog
        open={!!pendingDelete}
        onOpenChange={(open) => { if (!open) setPendingDelete(null); }}
        title="מחיקת ארגון"
        description={`האם אתה בטוח שברצונך למחוק את הארגון "${pendingDelete?.name || ""}"? פעולה זו אינה הפיכה.`}
        onConfirm={async () => {
          if (!pendingDelete) return;
          await handleDelete(pendingDelete.id, pendingDelete.name);
        }}
      />
    </div>
  );
};

export default AdminOrganizations;
