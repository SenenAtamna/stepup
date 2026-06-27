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
import { Switch } from "@/components/ui/switch";
import { Plus, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "@/utils/toast";
import { Organization } from "@/lib/models";
import { useAuth } from "@/components/AuthProvider";
import { logAuditAction } from "@/lib/audit";

interface SendMessageDialogProps {
  organizations: Organization[];
  onSuccess: () => void;
}

export const SendMessageDialog = ({ organizations, onSuccess }: SendMessageDialogProps) => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [targetType, setTargetType] = useState("all");
  const [targetId, setTargetId] = useState("");
  const [isUrgent, setIsUrgent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setLoading(true);
    try {
      const { error } = await supabase.from("system_messages").insert({
        admin_id: user.id,
        title,
        content,
        target_type: targetType,
        target_id: targetType === "organization_id" ? targetId || null : null,
        is_urgent: isUrgent,
      });

      if (error) {
        showError(error.message);
      } else {
        await logAuditAction("send_message", "system_message", undefined, { title, target_type: targetType });
        showSuccess("ההודעה נשלחה בהצלחה!");
        setOpen(false);
        setTitle("");
        setContent("");
        setTargetType("all");
        setTargetId("");
        setIsUrgent(false);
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
          שלח הודעה חדשה
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">שליחת הודעה למטפלים</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="space-y-2">
            <Label>נושא</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label>תוכן</Label>
            <Textarea value={content} onChange={(e) => setContent(e.target.value)} rows={4} required />
          </div>
          <div className="space-y-2">
            <Label>יעד</Label>
            <Select value={targetType} onValueChange={setTargetType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל המטפלים</SelectItem>
                <SelectItem value="clinic">כל הקליניקות</SelectItem>
                <SelectItem value="school">כל בתי הספר</SelectItem>
                <SelectItem value="organization_id">ארגון ספציפי</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {targetType === "organization_id" && (
            <div className="space-y-2">
              <Label>ארגון</Label>
              <Select value={targetId} onValueChange={setTargetId}>
                <SelectTrigger>
                  <SelectValue placeholder="בחר ארגון" />
                </SelectTrigger>
                <SelectContent>
                  {organizations.map((org) => (
                    <SelectItem key={org.id} value={org.id}>
                      {org.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex items-center gap-3">
            <Switch checked={isUrgent} onCheckedChange={setIsUrgent} />
            <Label className="!mt-0">דחוף</Label>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "שלח הודעה"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
