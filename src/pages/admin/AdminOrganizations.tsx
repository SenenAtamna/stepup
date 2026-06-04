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
import { Search, Trash2, Loader2, Users } from "lucide-react";
import { useOrganizations } from "@/hooks/use-organizations";
import { AddOrganizationDialog } from "@/components/AddOrganizationDialog";
import { EditOrganizationDialog } from "@/components/EditOrganizationDialog";
import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "@/utils/toast";
import { logAuditAction } from "@/lib/audit";

const AdminOrganizations = () => {
  const { organizations, loading, refetch } = useOrganizations();
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);

  const filtered = organizations.filter(
    (o) =>
      o.name?.includes(search) ||
      o.type?.includes(search) ||
      o.address?.includes(search)
  );

  const handleDelete = async (id: string, name: string) => {
    if (!confirm("האם אתה בטוח שברצונך למחוק ארגון זה?")) return;
    setDeleting(id);
    try {
      const { error } = await supabase.from("organizations").delete().eq("id", id);
      if (error) {
        showError(error.message);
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
                  <TableHead className="text-right">חבילה</TableHead>
                  <TableHead className="text-right">מחיר חודשי</TableHead>
                  <TableHead className="text-right">פעולות</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" />
                    </TableCell>
                  </TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-slate-400">
                      לא נמצאו תוצאות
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
                        <Badge variant="secondary">{o.subscription_status}</Badge>
                      </TableCell>
                      <TableCell>
                        {o.monthly_price ? `₪${o.monthly_price}` : "-"}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <EditOrganizationDialog organization={o} onSuccess={refetch} />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            onClick={() => handleDelete(o.id, o.name)}
                            disabled={deleting === o.id}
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
    </div>
  );
};

export default AdminOrganizations;
