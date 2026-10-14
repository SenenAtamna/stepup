import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { Therapist } from "@/lib/models";
import { resolveWorkspaceIdentity } from "@/lib/profile-completion";
import { useAuth } from "@/components/AuthProvider";
import { withTimeout } from "@/lib/async-timeout";

const PROFILE_WAIT_MS = 10_000;

export function useTherapist() {
  const { user, loading: authLoading } = useAuth();

  const {
    data: therapist = null,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery<Therapist | null>({
    queryKey: ["therapist", user?.id],
    queryFn: async ({ signal }) => {
      if (!user) return null;

      const request = supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .abortSignal(signal)
        .maybeSingle();
      const { data: profile, error } = await withTimeout(
        request,
        PROFILE_WAIT_MS,
        "טעינת הפרופיל ארכה זמן רב מדי",
      );

      if (error) {
        throw error;
      }

      if (profile) {
        const { data: membershipRows, error: membershipError } = await supabase
          .from("organization_memberships")
          .select("organization_id, organization_role")
          .eq("user_id", user.id)
          .eq("status", "approved")
          .abortSignal(signal);
        if (membershipError) throw membershipError;
        const membershipIds = (membershipRows || [])
          .map((membership) => membership.organization_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0);
        const organizationNames = new Map<string, string>();
        if (membershipIds.length) {
          const { data: organizations } = await supabase
            .from("organizations")
            .select("id, name")
            .in("id", membershipIds)
            .abortSignal(signal);
          for (const organization of organizations || []) {
            if (organization.id && organization.name) organizationNames.set(organization.id, organization.name);
          }
        }
        const identity = resolveWorkspaceIdentity({
          isAdmin: profile.is_admin,
          organizationRole: profile.organization_role,
          organizationId: profile.organization_id,
          memberships: (membershipRows || []).map((membership) => ({
            organizationId: membership.organization_id,
            organizationRole: membership.organization_role,
          })),
        });
        return new Therapist({
          ...profile,
          name: profile.full_name,
          email: user.email,
          id_number: profile.id_number,
          organization_role: identity.organizationRole,
          organization_id: identity.organizationId,
          organization_memberships: identity.memberships.map((membership) => ({
            ...membership,
            organizationName: organizationNames.get(membership.organizationId),
          })),
        });
      }
      
      throw new Error("PROFILE_NOT_FOUND");
    },
    enabled: !!user && !authLoading,
    staleTime: 1000 * 60 * 5, // 5 minutes cache validity
    gcTime: 1000 * 60 * 30, // Keep in memory for 30 minutes
    retry: false,
  });

  return { 
    therapist, 
    loading: authLoading || isLoading, 
    refreshing: isFetching,
    error,
    refetch,
  };
}