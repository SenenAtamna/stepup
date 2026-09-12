import { useCallback, useEffect, useState } from "react";
import { invokeApi } from "@/lib/apiClient";
import { AdminSupportMessage, AdminSupportMessageStatus } from "@/lib/models";

export function useAdminSupportMessages() {
  const [messages, setMessages] = useState<AdminSupportMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: apiError } = await invokeApi("admin/support-messages", {
      action: "list",
    });
    if (apiError) {
      setError(apiError.message || "לא ניתן לטעון את פניות המטפלים.");
    } else {
      setMessages((data?.messages ?? []) as AdminSupportMessage[]);
    }
    setLoading(false);
  }, []);

  const updateStatus = useCallback(
    async (id: string, status: AdminSupportMessageStatus) => {
      const { data, error: apiError } = await invokeApi("admin/support-messages", {
        action: "update_status",
        id,
        status,
      });
      if (apiError) throw apiError;
      const updated = data?.message as AdminSupportMessage | undefined;
      if (updated) {
        setMessages((current) =>
          current.map((message) =>
            message.id === updated.id
              ? { ...message, ...updated }
              : message,
          ),
        );
      }
    },
    [],
  );

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { messages, loading, error, refetch, updateStatus };
}