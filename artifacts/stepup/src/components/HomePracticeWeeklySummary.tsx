import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Link2Off } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getHomePracticeSummary,
  revokeHomePracticeAssignment,
} from "@/lib/home-practice";
import { showError, showSuccess } from "@/utils/toast";

export function HomePracticeWeeklySummary({ childId }: { childId: string }) {
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["home-practice-summary", childId],
    queryFn: () => getHomePracticeSummary(childId),
    enabled: Boolean(childId),
  });

  const revoke = async () => {
    if (!data?.activeAssignment) return;
    try {
      await revokeHomePracticeAssignment(childId, data.activeAssignment.id);
      await queryClient.invalidateQueries({ queryKey: ["home-practice-summary", childId] });
      showSuccess("הקישור לתרגול בוטל");
    } catch (error) {
      showError(error instanceof Error ? error.message : "לא ניתן לבטל את הקישור כרגע.");
    }
  };

  if (isLoading) {
    return (
      <Card data-testid="home-practice-weekly-summary">
        <CardContent className="flex items-center gap-2 p-4 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          טוענים את סיכום התרגול…
        </CardContent>
      </Card>
    );
  }
  if (isError || !data) return null;

  return (
    <Card data-testid="home-practice-weekly-summary">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">תרגול בבית בשבעת הימים האחרונים</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-slate-700">
          הורים סימנו {data.completedThisWeek} {data.completedThisWeek === 1 ? "תרגיל" : "תרגילים"} שבוצעו.
        </p>
        {data.feedback.length > 0 && (
          <ul className="space-y-2">
            {data.feedback.map((item, index) => (
              <li key={`${item.completedAt}-${index}`} className="rounded-lg bg-slate-50 p-3 text-sm">
                <p className="font-semibold text-slate-800">{item.emoji ? `${item.emoji} ` : ""}{item.title}</p>
                {item.note && <p className="mt-1 whitespace-pre-wrap text-slate-600">{item.note}</p>}
              </li>
            ))}
          </ul>
        )}
        {data.activeAssignment && (
          <Button
            type="button"
            variant="outline"
            className="min-h-10 gap-2"
            onClick={() => void revoke()}
            data-testid="button-revoke-home-practice"
          >
            <Link2Off className="h-4 w-4" />
            ביטול הקישור הפעיל
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
