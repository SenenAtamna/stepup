import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import { useTherapist } from "@/hooks/use-therapist";
import { useChildren } from "@/hooks/use-children";
import { invokeApi } from "@/lib/apiClient";
import { Child } from "@/lib/models";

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
  const privateChildren = useChildren();
  const organizationId = organizationIdOverride || therapist?.organizationId || "";

  const organizationChildren = useQuery<{
    children: CalendarChild[];
    linkedCalendarEventIds: string[];
  }>({
    queryKey: ["calendar-organization-children", user?.id, organizationId],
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
    enabled: !!user && !authLoading && !therapistLoading && !!organizationId,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchOnReconnect: "always",
    refetchInterval: 60_000,
    retry: false,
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

