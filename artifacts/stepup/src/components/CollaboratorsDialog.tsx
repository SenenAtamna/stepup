"use client";

import React from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReportShareDialog } from "@/components/ReportShareDialog";

interface CollaboratorsDialogProps {
  childId?: string;
  childName: string;
  reportId?: string;
  reportTitle?: string;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}

/**
 * The patient-file entry point is kept under its existing component name for
 * compatibility, but it now opens the document-level report share flow.
 * There is deliberately no child/collaborator share state in this component.
 */
const CollaboratorsDialog = ({
  childId,
  childName,
  reportId,
  reportTitle = `תל"א של ${childName}`,
  trigger: customTrigger,
  open,
  onOpenChange,
  hideTrigger,
}: CollaboratorsDialogProps) => {
  const trigger = (
    customTrigger || (
      <Button
        variant="ghost"
        size="sm"
        className="gap-2 text-slate-500 hover:text-primary text-xs md:text-sm"
        disabled={!reportId}
        title={!reportId ? 'יש ליצור תל"א לפני שיתוף' : 'שיתוף תל"א לצפייה בלבד'}
      >
        <Share2 className="w-4 h-4" />
        שיתוף תל"א
      </Button>
    )
  );

  if (!reportId) return trigger;

  return (
    <ReportShareDialog
      childId={childId}
      reportId={reportId}
      reportTitle={reportTitle}
      shareLabel='שיתוף תל"א'
      readOnlyDescription='ההזמנה מעניקה גישה לתל"א זה בלבד, לצפייה בלבד. לא ניתן לערוך את התל"א או את תיק המטופל.'
      trigger={trigger}
      open={open}
      onOpenChange={onOpenChange}
      hideTrigger={hideTrigger}
    />
  );
};

export default CollaboratorsDialog;