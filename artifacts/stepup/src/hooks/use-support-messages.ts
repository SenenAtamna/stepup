import { useCallback, useEffect, useRef, useState } from "react";
import { invokeApi } from "@/lib/apiClient";
import type { AdminSupportMessage } from "@/lib/models";

export function useSupportMessages(enabled: boolean) {
  const [messages, setMessages] = useState<AdminSupportMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSequence = useRef(0);

  const refetch = useCallback(async () => {
    if (!enabled) return;
    const requestId = ++requestSequence.current;
    setLoading(true);
    setError(null);

    const { data, error: apiError } = await invokeApi("support-messages", {
      action: "list",
    });
    if (requestId !== requestSequence.current) return;

    if (apiError) {
      setError(apiError.message || "לא ניתן לטעון את הפניות.");
    } else {
      setMessages((data?.messages ?? []) as AdminSupportMessage[]);
    }
    setLoading(false);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void refetch();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) {
        void refetch();
      }
    }, 15_000);

    return () => window.clearInterval(timer);
  }, [enabled, refetch]);

  return { messages, loading, error, refetch };
}