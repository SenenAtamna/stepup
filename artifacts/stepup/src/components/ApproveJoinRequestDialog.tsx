import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Check, Loader2 } from "lucide-react";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { JoinRequest, Organization } from "@/lib/models";
import { logAuditAction } from "@/lib/audit";
import { DEFAULT_FREE_CHILD_LIMIT } from "@/lib/admin-catalog";

interface ApproveJoinRequestDialogProps {
  request: JoinRequest;
  organizations: Organization[];
  onSuccess: () => void;
}

export const ApproveJoinRequestDialog = ({
  request,
  organizations,
  onSuccess,
}: ApproveJoinRequestDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [organizationId, setOrganizationId] = useState("");
  const [institution, setInstitution] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data, error } = await invokeApi("admin/join-requests", {
        action: "approve",
        id: request.id,
        organization_id: organizationId || null,
        institution: institution || null,
        license_number: licenseNumber || null,
      });
      if (error || data?.error) {
        showError(data?.error || error?.message || "שגיאה באישור הבקשה");
        return;
      }
      await logAuditAction("approve_join_request", "join_request", request.id, {
        email: request.email,
        user_id: data?.user_id,
      });
      showSuccess(
        data?.emailed
          ? "החשבון החינמי אושר — נשלח מייל למשתמש"
          : "החשבון החינמי אושר",
      );
      setOpen(false);
      onSuccess();
    } catch (err: any) {
      showError(err.message || "שגיאה בלתי צפויה");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1 h-8 text-xs">
          <Check className="w-3.5 h-3.5" />
          אשר חשבון חינמי
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">אישור גישה — {request.full_name}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-slate-500">
          האישור מעניק חשבון חינמי קבוע לעד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים, ללא תשלום וללא תאריך תפוגה.
          יישלח מייל קצר ללא סיסמה זמנית.
        </p>
        <div className="rounded-xl bg-slate-50 p-3 text-sm space-y-1">
          <p><span className="text-slate-500">אימייל:</span> {request.email}</p>
          {request.phone ? <p><span className="text-slate-500">טלפון:</span> {request.phone}</p> : null}
          <p><span className="text-slate-500">מקצוע:</span> {request.profession}</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
           <div className="space-y-2">
             <Label>מוסד / מקום עבודה</Label>
             <Input value={institution} onChange={(e) => setInstitution(e.target.value)} />
           </div>
           <div className="space-y-2">
             <Label>מספר רישיון</Label>
             <Input value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} />
           </div>
          <div className="space-y-2">
            <Label>ארגון (אופציונלי)</Label>
            <Select value={organizationId || "none"} onValueChange={(v) => setOrganizationId(v === "none" ? "" : v)}>
              <SelectTrigger>
                <SelectValue placeholder="ללא ארגון" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">ללא ארגון</SelectItem>
                {organizations.map((org) => (
                  <SelectItem key={org.id} value={org.id}>
                    {org.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
             {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "אשר חשבון חינמי ושלח מייל"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
