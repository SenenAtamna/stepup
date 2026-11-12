import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { Child } from "@/lib/models";
import { useAuth } from "@/components/AuthProvider";

const CHILDREN_PAGE_SIZE = 20;

/**
 * Paginated children list for the current therapist (Dashboard "load more").
 * `children` is the flattened set of all loaded pages, matching the previous
 * manual pagination semantics.
 */
export function useChildrenPaginated() {
  const { user, loading: authLoading } = useAuth();

  const query = useInfiniteQuery({
    queryKey: ["children", "paginated", user?.id],
    queryFn: async ({ pageParam }) => {
      if (!user) return [] as Child[];
      const from = pageParam * CHILDREN_PAGE_SIZE;
      const to = from + CHILDREN_PAGE_SIZE - 1;
      const { data, error } = await supabase
        .from("children")
        .select("*")
        .is("organization_id", null)
        .order("created_at", { ascending: false })
        .range(from, to);
      if (error) throw error;
      return (data || []).map((item) => new Child(item));
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === CHILDREN_PAGE_SIZE ? allPages.length : undefined,
    enabled: !!user && !authLoading,
  });

  const children = query.data?.pages.flat() ?? [];

  return {
    children,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
  };
}

/** All children for the current therapist (Calendar needs the full set). */
export function useChildren(enabled = true) {
  const { user, loading: authLoading } = useAuth();

  return useQuery<Child[]>({
    queryKey: ["children", "all", user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("children")
        .select("*")
        .is("organization_id", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []).map((item) => new Child(item));
    },
    enabled: enabled && !!user && !authLoading,
  });
}

/** Total children count for the current therapist (cheap head query). */
export function useChildrenCount() {
  const { user, loading: authLoading } = useAuth();

  return useQuery<number>({
    queryKey: ["children", "count", user?.id],
    queryFn: async () => {
      if (!user) return 0;
      const { count, error } = await supabase
        .from("children")
        .select("*", { count: "exact", head: true })
        .is("organization_id", null);
      if (error) throw error;
      return count || 0;
    },
    enabled: !!user && !authLoading,
  });
}

/** Single child by id (only once the user is authenticated). */
export function useChild(id: string | undefined) {
  const { user, loading: authLoading } = useAuth();

  return useQuery<Child | null>({
    queryKey: ["child", id],
    queryFn: async () => {
      if (!id) return null;
      const { data, error } = await supabase
        .from("children")
        .select("*")
        .eq("id", id)
        .is("organization_id", null)
        .single();
      if (error) throw error;
      return new Child(data);
    },
    enabled: !!id && !!user && !authLoading,
  });
}
