import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import {
  createSessionPreparationTemplateFallback,
  listSessionPreparations,
  updateSessionPreparation,
  type SessionPreparation,
} from "@/lib/session-preparations";

export function useSessionPreparations(childId: string | undefined) {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["session-preparations", user?.id, childId] as const;
  const query = useQuery<SessionPreparation[]>({
    queryKey,
    queryFn: () => listSessionPreparations(childId!),
    enabled: Boolean(childId && user && !authLoading),
    staleTime: 15_000,
    refetchOnMount: "always",
  });

  const update = async (
    id: string,
    patch: Parameters<typeof updateSessionPreparation>[1],
  ) => {
    const saved = await updateSessionPreparation(id, patch);
    queryClient.setQueryData<SessionPreparation[]>(
      queryKey,
      (items = []) => items.map((item) => (item.id === saved.id ? saved : item)),
    );
    return saved;
  };

  const createTemplateFallback = async (
    input: Parameters<typeof createSessionPreparationTemplateFallback>[0],
  ) => {
    const created = await createSessionPreparationTemplateFallback(input);
    queryClient.setQueryData<SessionPreparation[]>(
      queryKey,
      (items = []) => [created, ...items.filter((item) => item.id !== created.id)],
    );
    return created;
  };

  return { ...query, preparations: query.data || [], update, createTemplateFallback };
}