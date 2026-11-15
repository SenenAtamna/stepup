import React from "react";
import { CLINICAL_QUICK_TAGS } from "@/lib/session-loop";
import { Button } from "@/components/ui/button";

type Props = {
  onSelect: (tag: string) => void;
  disabled?: boolean;
};

export function ClinicalQuickTags({ onSelect, disabled = false }: Props) {
  return (
    <div className="space-y-2" dir="rtl" data-testid="clinical-quick-tags">
      <p className="text-xs font-semibold text-slate-600">הוספה מהירה לתיעוד</p>
      <div className="flex flex-wrap gap-2">
        {CLINICAL_QUICK_TAGS.map((tag, index) => (
          <Button
            key={tag}
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onSelect(tag)}
            className="min-h-10 rounded-full border-blue-200 bg-white px-3 text-xs text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-800"
            aria-label={`הוסף לתיעוד: ${tag}`}
            data-testid={`button-clinical-quick-tag-${index + 1}`}
          >
            + {tag}
          </Button>
        ))}
      </div>
    </div>
  );
}
