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
import { Search, Trash2, Loader2, Users, Building2, Copy } from "lucide-react";
import { useOrganizations } from "@/hooks/use-organizations";
import { AddOrganizationDialog } from "@/components/AddOrganizationDialog";
import { EditOrganizationDialog } from "@/components/EditOrganizationDialog";
import { showSuccess, showError } from "@/utils/toast";
import { AdminDataError } from "@/components/AdminDataError";
import { invokeApi } from "@/lib/apiClient";
import ForceDeleteOrganizationDialog from "@/components/ForceDeleteOrganizationDialog";
import { organizationShareUrl } from "@/lib/organization-paths";
import { OrganizationFeaturesPanel } from "@/components/OrganizationFeaturesPanel";

const AdminOrganizations = () => {
  const { organizations, loading, error, refetch } = useOrganizations();
  const [search, setSearch] = useState("");
  const [featuresOrganization, setFeaturesOrganization] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [pendingForceDelete, setPendingForceDelete] = useState<{ id: string; name: string } | null>(null);

  const filtered = organizations.filter(
    (o) =>
      o.name?.includes(search) ||
      o.type?.includes(search) ||
      o.address?.includes(search)
  );

  const handleForceDelete = async (id: string, password: string) => {
    setDeleting(id);
    try {
      const { error } = await invokeApi("admin/force-delete-organization", {
        organization_id: id,
        password,
      });
      if (error) {
        showError(error.message);
        return false;
      } else {
        showSuccess("הארגון נמחק בהצלחה");
        await refetch();
        return true;
      }
    } catch (e: any) {
      showError(e.message || "מחיקת הארגון נכשלה");
      return false;
    } finally {
      setDeleting(null);
    }
  };

  const copyOrganizationLink = async (id: string) => {
    const url = organizationShareUrl(id);
    try {
      await navigator.clipboard.writeText(url);
      showSuccess("קישור הכניסה לארגון הועתק");
    } catch {
      showError("לא ניתן להעתיק את הקישור. אפשר להעתיק אותו משורת הכתובת.");
    }
  };

  const typeLabels: Record<string, string> = {
    clinic: "קליניקה",
    school: "גן / בית ספר",
    private: "פרטי",
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">ניהול ארגונים</h1>
          <p className="text-slate-500 text-sm mt-1">
            קליניקות ובתי ספר · קישור הכניסה פועל רק למשתמשים שאושרו בארגון
          </p>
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
                  <TableHead className="text-right">קישור כניסה</TableHead>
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
                ) : error ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8">
                      <AdminDataError message={error} onRetry={refetch} />
                    </TableCell>
                  </TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-16">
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
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1 whitespace-nowrap"
                          onClick={() => void copyOrganizationLink(o.id)}
                          aria-label={`העתקת קישור לארגון ${o.name}`}
                          data-testid={`button-copy-organization-link-${o.id}`}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          העתקת קישור
                        </Button>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <EditOrganizationDialog organization={o} onSuccess={refetch} />
                          <Button variant="outline" size="sm" onClick={() => setFeaturesOrganization(o)}>יכולות ותוספות</Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                             onClick={() => setPendingForceDelete({ id: o.id, name: o.name })}
                            disabled={deleting === o.id}
                             title="מחיקה כפויה של ארגון"
                             aria-label="מחיקה כפויה של ארגון"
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

      {featuresOrganization && <OrganizationFeaturesPanel key={featuresOrganization.id} organization={featuresOrganization} onClose={() => setFeaturesOrganization(null)} />}
      <ForceDeleteOrganizationDialog
        open={!!pendingForceDelete}
        organizationName={pendingForceDelete?.name || ""}
        onOpenChange={(open) => { if (!open) setPendingForceDelete(null); }}
        onConfirm={async (password) => {
          if (!pendingForceDelete) return false;
          return handleForceDelete(pendingForceDelete.id, password);
        }}
      />
    </div>
  );
};

export default AdminOrganizations;
