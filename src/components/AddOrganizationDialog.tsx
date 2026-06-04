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
import { Plus, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "@/utils/toast";
import { logAuditAction } from "@/lib/audit";

interface AddOrganizationDialogProps {
  onSuccess: () => void;
}

export const AddOrganizationDialog = ({ onSuccess }: AddOrganizationDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState("clinic");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [maxTherapists, setMaxTherapists] = useState("5");
  const [maxChildren, setMaxChildren] = useState("50");
  const [subscriptionStatus, setSubscriptionStatus] = useState("free");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await supabase.from("organizations").insert({
        name,
        type,
        address,
        phone,
        contact_name: contactName,
        contact_email: contactEmail,
        max_therapists: Number(maxTherapists) || 1,
        max_children: Number(maxChildren) || 10,
        subscription_status: subscriptionStatus,
      });

      if (error) {
        showError(error.message);
      } else {
        await logAuditAction("create_organization", "organization", null, { name, type });
        showSuccess("הארגון נוצר בהצלחה!");
        setOpen(false);
        setName("");
        setAddress("");
        setPhone("");
        setContactName("");
        setContactEmail("");
        setMaxTherapists("5");
        setMaxChildren("50");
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
        <Button className="gap-2 h-10 text-sm">
          <Plus className="w-4 h-4" />
          הוסף ארגון חדש
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">הוספת ארגון חדש</DialogTitle>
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
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "צור ארגון"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
