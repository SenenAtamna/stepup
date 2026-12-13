import { queryOptions, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import { useTherapist } from "@/hooks/use-therapist";
import { invokeApi } from "@/lib/apiClient";
import { Child } from "@/lib/models";
import { supabase } from "@/lib/supabase";

const CALENDAR_CHILD_SELECT = "id,name,age,gender,therapist_id,organization_id,created_at,schedule";

export function calendarPrivateChildrenQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ["calendar-children-private", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("children")
        .select(CALENDAR_CHILD_SELECT)
        .is("organization_id", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []).map((item) => new Child(item));
    },
    staleTime: 30_000,
  });
}

export function calendarOrganizationChildrenQueryOptions(userId: string, organizationId: string) {
  return queryOptions({
    queryKey: ["calendar-organization-children", userId, organizationId],
    queryFn: async () => {
      if (!organizationId) return { children: [], linkedCalendarEventIds: [] };
      const result = await invokeApi("school-clinic/calendar-children", {}, {
        method: "GET",
        cache: "no-store",
        query: { organization_id: organizationId },
        organizationId,
      });
      if (result.error || result.data?.error) {
        throw new Error(
          result.data?.error || result.error?.message || "לא ניתן לטעון ילדים מהארגון",
        );
      }
      return {
        children: mapOrganizationCalendarChildren(result.data?.children, result.data?.organization),
        linkedCalendarEventIds: Array.isArray(result.data?.linkedCalendarEventIds)
          ? result.data.linkedCalendarEventIds.filter((eventId: unknown): eventId is string => typeof eventId === "string")
          : [],
      };
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });
}

export type CalendarChild = Child & {
  isOrganizationChild?: boolean;
  organizationName?: string;
};

export function mapOrganizationCalendarChildren(
  rows: unknown,
  organization: { id?: string; name?: string } | null | undefined,
): CalendarChild[] {
  if (!Array.isArray(rows) || !organization?.id) return [];

  return rows.flatMap((row: any) => {
    if (!row || typeof row.id !== "string" || typeof row.name !== "string") return [];
    const child = new Child({
      id: row.id,
      name: row.name,
      age: Number(row.age) || 0,
      gender: row.gender || "",
      therapist_id: "",
      organization_id: organization.id,
      created_at: row.createdAt || row.created_at || new Date(0).toISOString(),
      schedule: [],
      yearly_goals: [],
    }) as CalendarChild;
    child.isOrganizationChild = true;
    child.organizationName = organization.name || undefined;
    return [child];
  });
}

/**
 * The private children query intentionally remains private-only for the rest
 * of the app. Calendar adds organization children through a read-only API
 * that applies membership, assignment, and manager access rules.
 */
export function useCalendarChildren(organizationIdOverride?: string) {
  const { user, loading: authLoading } = useAuth();
  const { therapist, loading: therapistLoading } = useTherapist();
  const privateChildren = useQuery({
    ...calendarPrivateChildrenQueryOptions(user?.id || ""),
    enabled: !!user && !authLoading,
  });
  const organizationId = organizationIdOverride || therapist?.organizationId || "";

  const organizationChildren = useQuery<{
    children: CalendarChild[];
    linkedCalendarEventIds: string[];
  }>({
    ...calendarOrganizationChildrenQueryOptions(user?.id || "", organizationId),
    enabled: !!user && !authLoading && !therapistLoading && !!organizationId,
    refetchOnWindowFocus: true,
    refetchOnReconnect: "always",
  });
  const linkedCalendarEventIds = organizationChildren.data?.linkedCalendarEventIds ?? [];

  const children = [
    ...(privateChildren.data || []),
    ...(organizationChildren.isError ? [] : organizationChildren.data?.children || []),
  ];

  return {
    children,
    linkedCalendarEventIds,
    isLoading:
      authLoading ||
      therapistLoading ||
      privateChildren.isLoading ||
      organizationChildren.isLoading,
    isError: privateChildren.isError || organizationChildren.isError,
    error: privateChildren.error || organizationChildren.error,
    refetch: async () => {
      await Promise.all([
        privateChildren.refetch(),
        ...(organizationId ? [organizationChildren.refetch()] : []),
      ]);
    },
  };
}

