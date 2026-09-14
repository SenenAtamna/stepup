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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Plus } from "lucide-react";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";

type Props = {
  therapistId: string;
  therapistName: string;
  onSuccess: () => void | Promise<void>;
};

const ACTION_TYPES = [
  { value: "payment_received", label: "התקבל תשלום" },
  { value: "subscription_change", label: "שינוי מנוי" },
  { value: "refund", label: "החזר תשלום" },
  { value: "manual_note", label: "הערה ידנית" },
];

export function AddBillingHistoryDialog({ therapistId, therapistName, onSuccess }: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [actionType, setActionType] = useState("payment_received");
  const [oldValue, setOldValue] = useState("");
  const [newValue, setNewValue] = useState("");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");

  const reset = () => {
    setActionType("payment_received");
    setOldValue("");
    setNewValue("");
    setAmount("");
    setReference("");
    setNotes("");
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    try {
      const { error } = await invokeApi("admin/therapist-billing-history", {
        therapistId,
        actionType,
        oldValue,
        newValue,
        amount,
        reference,
        notes,
      });
      if (error) {
        showError(error.message);
        return;
      }
      showSuccess("היסטוריית המנוי והתשלום נוספה");
      setOpen(false);
      reset();
      await onSuccess();
    } catch (error: any) {
      showError(error?.message || "לא ניתן להוסיף היסטוריית תשלום");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2">
          <Plus className="w-4 h-4" />
          הוספת היסטוריה
        </Button>
      </DialogTrigger>
      <DialogContent dir="rtl" className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-right">הוספת היסטוריית מנוי ותשלום — {therapistName}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label>סוג פעולה</Label>
            <Select value={actionType} onValueChange={setActionType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {ACTION_TYPES.map((item) => (
                  <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>ערך קודם</Label>
              <Input value={oldValue} onChange={(event) => setOldValue(event.target.value)} placeholder="למשל: free" />
            </div>
            <div className="space-y-2">
              <Label>ערך חדש</Label>
              <Input value={newValue} onChange={(event) => setNewValue(event.target.value)} placeholder="למשל: pro" />
            </div>
            <div className="space-y-2">
              <Label>סכום בש״ח (אופציונלי)</Label>
              <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" dir="ltr" />
            </div>
            <div className="space-y-2">
              <Label>אסמכתא (אופציונלי)</Label>
              <Input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="מספר העברה / קבלה" />
            </div>
          </div>
          <div className="space-y-2">
            <Label>הערות</Label>
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} placeholder="פרטים נוספים על התשלום או השינוי..." />
          </div>
          <Button type="submit" className="w-full gap-2" disabled={loading}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            שמירת היסטוריה
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}