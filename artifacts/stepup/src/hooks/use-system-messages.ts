import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { SystemMessage } from "@/lib/models";

export function useSystemMessages() {
  const [messages, setMessages] = useState<SystemMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMessages = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const { data: messagesData, error: messagesError } = await supabase
        .from("system_messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (messagesError) throw messagesError;

      const adminIds = [...new Set((messagesData || []).map((m: any) => m.admin_id).filter(Boolean))];
      let nameMap: Record<string, string> = {};

      if (adminIds.length > 0) {
        const { data: admins, error: adminsError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", adminIds);
        if (adminsError) throw adminsError;
        admins?.forEach((a: any) => {
          nameMap[a.id] = a.full_name;
        });
      }

      const messageIds = (messagesData || []).map((m: any) => m.id);
      let readMap: Record<string, number> = {};

      if (messageIds.length > 0) {
        const { data: reads, error: readsError } = await supabase
          .from("message_reads")
          .select("message_id")
          .in("message_id", messageIds);
        if (readsError) throw readsError;

        reads?.forEach((r: any) => {
          readMap[r.message_id] = (readMap[r.message_id] || 0) + 1;
        });
      }

      const rows: SystemMessage[] = (messagesData || []).map((m: any) => ({
        id: m.id,
        admin_id: m.admin_id,
        title: m.title,
        content: m.content,
        target_type: m.target_type,
        target_id: m.target_id,
        is_urgent: m.is_urgent,
        created_at: m.created_at,
        admin_name: nameMap[m.admin_id],
        read_count: readMap[m.id] || 0,
      }));

      setMessages(rows);
    } catch {
      setError("לא ניתן לטעון את הודעות המערכת כרגע. נסו שוב.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMessages();
  }, [fetchMessages]);

  useEffect(() => {
    const channel = supabase
      .channel("admin-system-message-counts")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "message_reads" },
        () => {
          void fetchMessages(true);
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "system_messages" },
        () => {
          void fetchMessages(true);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchMessages]);

  return { messages, loading, error, refetch: fetchMessages };
}
