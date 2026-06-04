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
import { Pencil, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "@/utils/toast";
import { Organization } from "@/lib/models";
import { logAuditAction } from "@/lib/audit";

interface EditOrganizationDialogProps {
  organization: Organization;
  onSuccess: () => void;
}

export const EditOrganizationDialog = ({ organization, onSuccess }: EditOrganizationDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState(organization.name);
  const [type, setType] = useState<string>(organization.type);
  const [address, setAddress] = useState(organization.address || "");
  const [phone, setPhone] = useState(organization.phone || "");
  const [contactName, setContactName] = useState(organization.contact_name || "");
  const [contactEmail, setContactEmail] = useState(organization.contact_email || "");
  const [maxTherapists, setMaxTherapists] = useState(String(organization.max_therapists || 1));
  const [maxChildren, setMaxChildren] = useState(String(organization.max_children || 10));
  const [subscriptionStatus, setSubscriptionStatus] = useState(organization.subscription_status || "free");
  const [monthlyPrice, setMonthlyPrice] = useState(organization.monthly_price ? String(organization.monthly_price) : "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await supabase
        .from("organizations")
        .update({
          name,
          type,
          address,
          phone,
          contact_name: contactName,
          contact_email: contactEmail,
          max_therapists: Number(maxTherapists) || 1,
          max_children: Number(maxChildren) || 10,
          subscription_status: subscriptionStatus,
          monthly_price: monthlyPrice ? Number(monthlyPrice) : null,
        })
        .eq("id", organization.id);

      if (error) {
        showError(error.message);
      } else {
        await logAuditAction("update_organization", "organization", organization.id, { name });
        showSuccess("הארגון עודכן בהצלחה!");
        setOpen(false);
        onSuccess();
      }
    } catch (e: any) {
      showError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
          <Pencil className="w-4 h-4 text-slate-500" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">עריכת ארגון - {organization.name}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="space-y-2">
            <Label>שם ארגון</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label>סוג</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="clinic">קליניקה</SelectItem>
                <SelectItem value="school">בית ספר</SelectItem>
                <SelectItem value="private">פרטי</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>כתובת</Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>טלפון</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>איש קשר</Label>
            <Input value={contactName} onChange={(e) => setContactName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>אימייל איש קשר</Label>
            <Input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>מכסת מטפלים</Label>
              <Input type="number" value={maxTherapists} onChange={(e) => setMaxTherapists(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>מכסת ילדים</Label>
              <Input type="number" value={maxChildren} onChange={(e) => setMaxChildren(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>חבילה</Label>
              <Select value={subscriptionStatus} onValueChange={setSubscriptionStatus}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="free">חינם</SelectItem>
                  <SelectItem value="small">Small</SelectItem>
                  <SelectItem value="pro">Pro</SelectItem>
                  <SelectItem value="clinic">קליניקה</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>מחיר חודשי</Label>
              <Input type="number" value={monthlyPrice} onChange={(e) => setMonthlyPrice(e.target.value)} />
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "שמור שינויים"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
