import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";

export interface AIReport {
  id: string;
  child_id: string;
  therapist_id: string;
  type: "iep" | "iep_archive" | "progress" | "alert" | "summary";
  title: string;
  content: unknown;
  ai_model: string;
  therapist_profession?: string | null;
  created_at: string;
  is_read: boolean;
}

export interface AIInsight {
  id: string;
  child_id: string;
  insight_type: "progress" | "stagnation" | "achievement" | "suggestion";
  message: string;
  severity: "info" | "warning" | "critical";
  related_goal_id?: string;
  is_read: boolean;
  created_at: string;
}

export interface PrivateDocument {
  report: AIReport;
  child: {
    id: string;
    name: string;
  };
}

const PRIVATE_DOCUMENTS_PAGE_SIZE = 100;

/**
 * Documents from private cases only. Both queries are RLS-scoped; matching
 * reports to readable, non-organization children also keeps clinic records
 * out of this private workspace.
 */
export function usePrivateDocuments() {
  const { user, loading: authLoading } = useAuth();

  const query = useInfiniteQuery({
    queryKey: ["private-documents", user?.id],
    queryFn: async ({ pageParam }) => {
      if (!user) return { documents: [] as PrivateDocument[], reportCount: 0 };

      const from = pageParam * PRIVATE_DOCUMENTS_PAGE_SIZE;
      const to = from + PRIVATE_DOCUMENTS_PAGE_SIZE - 1;
      const { data: reports, error: reportsError } = await supabase
        .from("ai_reports")
        .select("id, child_id, therapist_id, type, title, content, ai_model, created_at, is_read")
        .in("type", ["iep", "iep_archive", "progress", "summary"])
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      if (reportsError) throw reportsError;
      if (!reports?.length) return { documents: [] as PrivateDocument[], reportCount: 0 };

      const childIds = [...new Set(reports.map((report) => report.child_id).filter(Boolean))];
      if (!childIds.length) return { documents: [] as PrivateDocument[], reportCount: reports.length };

      const { data: children, error: childrenError } = await supabase
        .from("children")
        .select("id, name")
        .in("id", childIds)
        .is("organization_id", null);
      if (childrenError) throw childrenError;

      const readableChildren = new Map((children || []).map((child) => [child.id, child]));
      const documents = (reports as AIReport[])
        .flatMap((report) => {
          const child = readableChildren.get(report.child_id);
          return child ? [{ report, child }] : [];
        });
      return { documents, reportCount: reports.length };
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.reportCount === PRIVATE_DOCUMENTS_PAGE_SIZE ? allPages.length : undefined,
    enabled: Boolean(user) && !authLoading,
    staleTime: 30_000,
  });

  return {
    ...query,
    data: query.data?.pages.flatMap((page) => page.documents) ?? [],
  };
}

/** Active תל"א rows for the therapist's caseload (dashboard filters / badges). */
export function useTherapistIeps() {
  const { user, loading: authLoading } = useAuth();

  return useQuery<AIReport[]>({
    queryKey: ["reports", "therapist", user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("ai_reports")
        .select("id, child_id, therapist_id, type, title, content, ai_model, created_at, is_read")
        .eq("type", "iep")
        .order("created_at", { ascending: false });
      if (error) {
        console.error("[useTherapistIeps]", error);
        return [];
      }
      return (data || []) as AIReport[];
    },
    enabled: !!user && !authLoading,
    staleTime: 30_000,
  });
}

export function useAIReports(childId: string | undefined, enabled = true) {
  const queryClient = useQueryClient();

  // Query for AI Reports
  const { 
    data: reports = [], 
    isLoading: loadingReports,
    error: reportsError,
    refetch: refetchReports
  } = useQuery<AIReport[]>({
    queryKey: ["reports", childId],
    queryFn: async () => {
      if (!childId) return [];
      const { data, error } = await supabase
        .from("ai_reports")
        .select("*")
        .eq("child_id", childId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data || [];
    },
    enabled: enabled && !!childId,
    staleTime: 30_000,
  });

  // Query for AI Insights
  const {
    data: insights = [],
    isLoading: loadingInsights,
    error: insightsError,
    refetch: refetchInsights
  } = useQuery<AIInsight[]>({
    queryKey: ["insights", childId],
    queryFn: async () => {
      if (!childId) return [];
      const { data, error } = await supabase
        .from("ai_insights")
        .select("*")
        .eq("child_id", childId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data || [];
    },
    enabled: enabled && !!childId,
    staleTime: 30_000,
  });

  // Mutation to mark insight as read
  const markInsightAsReadMutation = useMutation({
    mutationFn: async (insightId: string) => {
      const { error } = await supabase
        .from("ai_insights")
        .update({ is_read: true })
        .eq("id", insightId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["insights", childId] });
    },
  });

  // Mutation to mark report as read
  const markReportAsReadMutation = useMutation({
    mutationFn: async (reportId: string) => {
      const { error } = await supabase
        .from("ai_reports")
        .update({ is_read: true })
        .eq("id", reportId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reports", childId] });
    },
  });

  const markInsightAsRead = async (insightId: string) => {
    await markInsightAsReadMutation.mutateAsync(insightId);
  };

  const markReportAsRead = async (reportId: string) => {
    await markReportAsReadMutation.mutateAsync(reportId);
  };

  const fetchData = async () => {
    await Promise.all([refetchReports(), refetchInsights()]);
  };

  const loading = loadingReports || loadingInsights;
  const errorObj = reportsError || insightsError;
  const error = errorObj instanceof Error ? errorObj.message : errorObj ? String(errorObj) : null;

  const unreadInsights = insights.filter((i) => !i.is_read);
  const criticalInsights = insights.filter((i) => i.severity === "critical");
  const warningInsights = insights.filter((i) => i.severity === "warning");

  const overallStatus =
    criticalInsights.length > 0
      ? "critical"
      : warningInsights.length > 0
      ? "warning"
      : "good";

  return {
    reports,
    insights,
    loading,
    error,
    fetchData,
    markInsightAsRead,
    markReportAsRead,
    unreadInsights,
    criticalInsights,
    warningInsights,
    overallStatus,
  };
}
