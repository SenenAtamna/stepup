import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { SystemMessage } from "@/lib/models";

export function useSystemMessages() {
  const [messages, setMessages] = useState<SystemMessage[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchMessages = useCallback(async () => {
    setLoading(true);
    try {
      const { data: messagesData } = await supabase
        .from("system_messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);

      const adminIds = [...new Set((messagesData || []).map((m: any) => m.admin_id).filter(Boolean))];
      let nameMap: Record<string, string> = {};

      if (adminIds.length > 0) {
        const { data: admins } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", adminIds);
        admins?.forEach((a: any) => {
          nameMap[a.id] = a.full_name;
        });
      }

      const messageIds = (messagesData || []).map((m: any) => m.id);
      let readMap: Record<string, number> = {};

      if (messageIds.length > 0) {
        const { data: reads } = await supabase
          .from("message_reads")
          .select("message_id")
          .in("message_id", messageIds);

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
    } catch (e) {
      console.error("useSystemMessages error", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMessages();
  }, [fetchMessages]);

  return { messages, loading, refetch: fetchMessages };
}
