import { customFetch } from "@workspace/api-client-react";

export type SupportMessageStatus = "open" | "in_progress" | "resolved";

export interface SupportMessageReply {
  id: string;
  message_id: string;
  admin_id?: string | null;
  content: string;
  created_at: string;
  admin?: {
    full_name?: string;
  } | null;
}

export interface SupportMessage {
  id: string;
  therapist_id?: string | null;
  subject: string;
  content: string;
  status: SupportMessageStatus;
  created_at: string;
  updated_at?: string;
  replies?: SupportMessageReply[];
}

export interface SupportMessagesResponse {
  messages: SupportMessage[];
}

export type SupportConversationEntry =
  | {
      kind: "request";
      id: string;
      content: string;
      created_at: string;
    }
  | {
      kind: "reply";
      id: string;
      content: string;
      created_at: string;
      admin?: SupportMessageReply["admin"];
    };

export async function fetchSupportMessages(
  signal?: AbortSignal,
): Promise<SupportMessagesResponse> {
  return customFetch<SupportMessagesResponse>("/api/support-messages", {
    method: "POST",
    body: JSON.stringify({ action: "list" }),
    responseType: "json",
    signal,
  });
}

export function sortSupportMessages(messages: SupportMessage[]): SupportMessage[] {
  return [...messages].sort(
    (left, right) => dateValue(left.created_at) - dateValue(right.created_at),
  );
}

export function chronologicalEntries(
  message: SupportMessage,
): SupportConversationEntry[] {
  const entries: Array<SupportConversationEntry & { order: number }> = [
    {
      kind: "request",
      id: message.id,
      content: message.content,
      created_at: message.created_at,
      order: 0,
    },
    ...(message.replies ?? []).map((reply, index) => ({
      kind: "reply" as const,
      id: reply.id,
      content: reply.content,
      created_at: reply.created_at,
      admin: reply.admin,
      order: index + 1,
    })),
  ];

  return entries
    .sort((left, right) => {
      const timestampDifference =
        dateValue(left.created_at) - dateValue(right.created_at);
      return timestampDifference || left.order - right.order;
    })
    .map(({ order: _order, ...entry }) => entry);
}

export function isLikelyOfflineError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  if (!(error instanceof Error)) return false;
  return (
    error.name === "TypeError" ||
    /network request failed|failed to fetch|network error|offline/i.test(
      error.message,
    )
  );
}

function dateValue(value: string): number {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? Number.MAX_SAFE_INTEGER : timestamp;
}