import { useAuth } from "@/components/AuthProvider";
import { invokeApi } from "@/lib/apiClient";
import type { AdminSupportMessage } from "@/lib/models";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export const SUPPORT_MESSAGES_POLL_INTERVAL_MS = 15_000;
const READ_REPLIES_STORAGE_PREFIX = "stepup_support_read_replies:";

function readRepliesStorageKey(userId: string) {
  return `${READ_REPLIES_STORAGE_PREFIX}${userId}`;
}

function loadReadReplyIds(userId: string) {
  try {
    const raw = window.localStorage.getItem(readRepliesStorageKey(userId));
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set<string>(
      Array.isArray(parsed)
        ? parsed.filter((value): value is string => typeof value === "string")
        : [],
    );
  } catch {
    return new Set<string>();
  }
}

function saveReadReplyIds(userId: string, ids: Set<string>) {
  try {
    window.localStorage.setItem(readRepliesStorageKey(userId), JSON.stringify([...ids]));
  } catch {
    // A storage restriction should not prevent the inbox from working.
  }
}

export function useSupportMessages(enabled: boolean) {
  const { user } = useAuth();
  const userId = user?.id;
  const [messages, setMessages] = useState<AdminSupportMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readReplyIds, setReadReplyIds] = useState<Set<string>>(() =>
    user ? loadReadReplyIds(user.id) : new Set(),
  );
  const requestSequence = useRef(0);

  const refetch = useCallback(async () => {
    if (!enabled || !userId) return;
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
  }, [enabled, userId]);

  useEffect(() => {
    requestSequence.current += 1;
    setMessages([]);
    setError(null);
    setReadReplyIds(userId ? loadReadReplyIds(userId) : new Set());
  }, [userId]);

  useEffect(() => {
    if (!enabled || !userId) return;
    void refetch();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) {
        void refetch();
      }
    }, 15_000);

    return () => window.clearInterval(timer);
  }, [enabled, refetch, userId]);

  const markMessageRead = useCallback(
    (messageId: string) => {
      const message = messages.find((candidate) => candidate.id === messageId);
      const replyIds = (message?.replies ?? []).map((reply) => reply.id);
      if (!userId || replyIds.length === 0) return;

      setReadReplyIds((current) => {
        const next = new Set(current);
        replyIds.forEach((replyId) => next.add(replyId));
        if (next.size === current.size) return current;
        saveReadReplyIds(userId, next);
        return next;
      });
    },
    [messages, userId],
  );

  const unreadReplyCount = useMemo(
    () =>
      messages.reduce(
        (count, message) =>
          count +
          (message.replies ?? []).filter((reply) => !readReplyIds.has(reply.id)).length,
        0,
      ),
    [messages, readReplyIds],
  );

  return { messages, loading, error, refetch, unreadReplyCount, markMessageRead };
}
