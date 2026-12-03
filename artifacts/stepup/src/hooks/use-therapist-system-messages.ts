import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";

export type TherapistSystemMessage = {
  id: string;
  title: string;
  content: string;
  target_type: string;
  target_id: string | null;
  is_urgent: boolean;
  created_at: string;
  is_read: boolean;
};

type SystemMessageRow = Omit<TherapistSystemMessage, "is_read">;
type SystemMessageQueryKey = readonly ["therapist-system-messages", string | null];

export function systemMessagesQueryKey(userId: string | null): SystemMessageQueryKey {
  return ["therapist-system-messages", userId];
}

export function useTherapistSystemMessages() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const queryKey = systemMessagesQueryKey(userId);

  const query = useQuery<TherapistSystemMessage[]>({
    queryKey,
    enabled: Boolean(userId),
    refetchOnWindowFocus: true,
    queryFn: async () => {
      if (!userId) return [];
      const { data: messageRows, error: messageError } = await supabase
        .from("system_messages")
        .select("id, title, content, target_type, target_id, is_urgent, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (messageError) throw messageError;

      const rows = (messageRows ?? []) as SystemMessageRow[];
      if (rows.length === 0) return [];

      const { data: readRows, error: readsError } = await supabase
        .from("message_reads")
        .select("message_id")
        .eq("user_id", userId)
        .in("message_id", rows.map((message) => message.id));
      if (readsError) throw readsError;

      const readMessageIds = new Set((readRows ?? []).map((read) => read.message_id));
      return rows.map((message) => ({
        ...message,
        is_read: readMessageIds.has(message.id),
      }));
    },
  });

  const markRead = useMutation({
    mutationFn: async (messageId: string) => {
      if (!userId) throw new Error("אין משתמש מחובר");
      const { error } = await supabase.from("message_reads").upsert(
        { message_id: messageId, user_id: userId },
        { onConflict: "message_id,user_id", ignoreDuplicates: true },
      );
      if (error) throw error;
    },
    onMutate: async (messageId) => {
      await queryClient.cancelQueries({ queryKey });
      const previousMessages =
        queryClient.getQueryData<TherapistSystemMessage[]>(queryKey);
      if (previousMessages) {
        queryClient.setQueryData(
          queryKey,
          previousMessages.map((message) =>
            message.id === messageId ? { ...message, is_read: true } : message,
          ),
        );
      }
      return { previousMessages };
    },
    onError: (_error, _messageId, context) => {
      if (context?.previousMessages) {
        queryClient.setQueryData(queryKey, context.previousMessages);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  return {
    userId,
    messages: query.data ?? [],
    unreadCount: (query.data ?? []).filter((message) => !message.is_read).length,
    loading: query.isPending && Boolean(userId),
    error: query.isError ? "לא ניתן לטעון את הודעות המערכת כרגע. אפשר לנסות שוב." : null,
    refetch: query.refetch,
    markAsRead: markRead.mutateAsync,
    markingMessageId: markRead.isPending ? markRead.variables : null,
  };
}

export function TherapistSystemMessagesRealtimeSync({ userId }: { userId: string }) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) return;
    const invalidateMessages = () => {
      void queryClient.invalidateQueries({
        queryKey: systemMessagesQueryKey(userId),
      });
    };
    const channel = supabase
      .channel(`therapist-system-messages-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "system_messages" },
        invalidateMessages,
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "message_reads",
          filter: `user_id=eq.${userId}`,
        },
        invalidateMessages,
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient, userId]);

  return null;
}
