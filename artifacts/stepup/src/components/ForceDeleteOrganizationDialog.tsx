import React, { useEffect, useState } from "react";
import { Loader2, ShieldAlert } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ForceDeleteOrganizationDialogProps {
  open: boolean;
  organizationName: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: (password: string) => Promise<boolean>;
}

const ForceDeleteOrganizationDialog = ({
  open,
  organizationName,
  onOpenChange,
  onConfirm,
}: ForceDeleteOrganizationDialogProps) => {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setPassword("");
      setBusy(false);
    }
  }, [open]);

  const handleConfirm = async (event: React.MouseEvent) => {
    event.preventDefault();
    if (!password.trim() || busy) return;

    setBusy(true);
    try {
      const deleted = await onConfirm(password);
      if (deleted) onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy) onOpenChange(nextOpen);
      }}
    >
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 text-right text-red-700">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            מחיקה כפויה של ארגון
          </AlertDialogTitle>
          <AlertDialogDescription className="space-y-2 text-right">
            <span className="block">
              פעולה זו תמחק לצמיתות את הארגון "{organizationName}" ואת הנתונים ששייכים אליו.
            </span>
            <span className="block font-semibold text-red-700">
              חשבונות המשתמשים לא יימחקו, אך יוסרו מהארגון. לא ניתן לבטל את הפעולה.
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-2 py-2">
          <Label htmlFor="force-delete-organization-password">
            הזינו את סיסמת המנהל/ת כדי לאשר
          </Label>
          <Input
            id="force-delete-organization-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            dir="ltr"
            className="text-left"
            disabled={busy}
          />
        </div>

        <AlertDialogFooter className="flex flex-col gap-2 sm:flex-row-reverse sm:space-x-reverse sm:gap-0 sm:space-x-2">
          <AlertDialogAction
            onClick={handleConfirm}
            disabled={busy || !password.trim()}
            className="w-full gap-2 bg-red-600 hover:bg-red-700 sm:w-auto"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? "מוחק..." : "מחק לצמיתות"}
          </AlertDialogAction>
          <AlertDialogCancel disabled={busy} className="mt-0 w-full sm:w-auto">
            ביטול
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default ForceDeleteOrganizationDialog;