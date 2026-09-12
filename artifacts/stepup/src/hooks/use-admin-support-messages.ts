import { useCallback, useEffect, useRef, useState } from "react";
import { invokeApi } from "@/lib/apiClient";
import {
  AdminSupportMessage,
  AdminSupportMessageReply,
  AdminSupportMessageStatus,
} from "@/lib/models";

export const ADMIN_SUPPORT_MESSAGES_POLL_INTERVAL_MS = 15_000;

type RefetchOptions = {
  background?: boolean;
};

export function useAdminSupportMessages() {
  const [messages, setMessages] = useState<AdminSupportMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSequence = useRef(0);
  const localStatusOverrides = useRef(
    new Map<string, AdminSupportMessageStatus>(),
  );

  const refetch = useCallback(async (options: RefetchOptions = {}) => {
    const isBackgroundRefresh = options.background === true;
    const requestId = ++requestSequence.current;

    if (!isBackgroundRefresh) {
      setLoading(true);
      setError(null);
    }

    const { data, error: apiError } = await invokeApi("admin/support-messages", {
      action: "list",
    });

    // A slower response from an older poll must not replace a newer manual
    // refresh (or a reconnect refresh).
    if (requestId !== requestSequence.current) return;

    if (apiError) {
      // Keep the last successful list visible during a transient background
      // failure. The next interval or reconnect event will try again.
      if (!isBackgroundRefresh) {
        setError(apiError.message || "לא ניתן לטעון את פניות המטפלים.");
      }
    } else {
      const serverMessages = (data?.messages ?? []) as AdminSupportMessage[];
      const mergedMessages = serverMessages.map((message) => {
        const localStatus = localStatusOverrides.current.get(message.id);
        if (!localStatus) return message;

        if (message.status === localStatus) {
          // The server has caught up with the local mutation, so future
          // refreshes can use the server's complete representation.
          localStatusOverrides.current.delete(message.id);
          return message;
        }

        return { ...message, status: localStatus };
      });

      setMessages(mergedMessages);
      setError(null);
    }

    if (requestId === requestSequence.current) {
      setLoading(false);
    }
  }, []);

  const updateStatus = useCallback(
    async (id: string, status: AdminSupportMessageStatus) => {
      localStatusOverrides.current.set(id, status);
      setMessages((current) =>
        current.map((message) =>
          message.id === id ? { ...message, status } : message,
        ),
      );

      try {
        const { data, error: apiError } = await invokeApi(
          "admin/support-messages",
          {
            action: "update_status",
            id,
            status,
          },
        );
        if (apiError) throw apiError;

        const updated = data?.message as AdminSupportMessage | undefined;
        if (updated) {
          setMessages((current) =>
            current.map((message) => {
              if (message.id !== updated.id) return message;
              const currentLocalStatus = localStatusOverrides.current.get(id);
              return {
                ...message,
                ...updated,
                // Keep a newer local selection visible if two requests
                // resolve out of order.
                status: currentLocalStatus ?? updated.status,
              };
            }),
          );
        }
      } catch (statusError) {
        localStatusOverrides.current.delete(id);
        void refetch({ background: true });
        throw statusError;
      }
    },
    [refetch],
  );

  const sendReply = useCallback(
    async (id: string, content: string) => {
      const { data, error: apiError } = await invokeApi(
        "admin/support-messages",
        {
          action: "reply",
          id,
          content,
        },
      );
      if (apiError) throw apiError;

      const reply = data?.reply as AdminSupportMessageReply | undefined;
      if (reply) {
        setMessages((current) =>
          current.map((message) =>
            message.id === id
              ? { ...message, replies: [...(message.replies ?? []), reply] }
              : message,
          ),
        );
      }
      return reply;
    },
    [],
  );

  useEffect(() => {
    void refetch();
  }, [refetch]);

  useEffect(() => {
    let pollTimer: number | undefined;

    const clearPoll = () => {
      if (pollTimer !== undefined) {
        window.clearInterval(pollTimer);
        pollTimer = undefined;
      }
    };

    const isActive = () =>
      document.visibilityState === "visible" && navigator.onLine !== false;

    const schedulePoll = () => {
      clearPoll();
      if (!isActive()) return;

      pollTimer = window.setInterval(() => {
        void refetch({ background: true });
      }, ADMIN_SUPPORT_MESSAGES_POLL_INTERVAL_MS);
    };

    const refreshWhenActive = () => {
      if (!isActive()) {
        clearPoll();
        return;
      }

      void refetch({ background: true });
      schedulePoll();
    };

    const handleOffline = () => clearPoll();

    schedulePoll();
    window.addEventListener("focus", refreshWhenActive);
    window.addEventListener("online", refreshWhenActive);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", refreshWhenActive);

    return () => {
      clearPoll();
      window.removeEventListener("focus", refreshWhenActive);
      window.removeEventListener("online", refreshWhenActive);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", refreshWhenActive);
    };
  }, [refetch]);

  return { messages, loading, error, refetch, updateStatus, sendReply };
}