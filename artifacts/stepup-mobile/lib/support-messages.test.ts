import { describe, expect, it } from "vitest";
import {
  chronologicalEntries,
  isLikelyOfflineError,
  sortSupportMessages,
  type SupportMessage,
} from "./support-messages";

const message = (overrides: Partial<SupportMessage> = {}): SupportMessage => ({
  id: "request-1",
  therapist_id: "therapist-1",
  subject: "שאלה",
  content: "ההודעה המקורית",
  status: "open",
  created_at: "2026-09-12T10:00:00.000Z",
  replies: [],
  ...overrides,
});

describe("support message history", () => {
  it("keeps the original request and replies in chronological order", () => {
    const entries = chronologicalEntries(
      message({
        replies: [
          {
            id: "reply-2",
            message_id: "request-1",
            content: "תשובה שנייה",
            created_at: "2026-09-12T12:00:00.000Z",
          },
          {
            id: "reply-1",
            message_id: "request-1",
            content: "תשובה ראשונה",
            created_at: "2026-09-12T11:00:00.000Z",
          },
        ],
      }),
    );

    expect(entries.map((entry) => entry.id)).toEqual([
      "request-1",
      "reply-1",
      "reply-2",
    ]);
  });

  it("does not mutate the API response when ordering threads", () => {
    const newest = message({
      id: "newest",
      created_at: "2026-09-12T12:00:00.000Z",
    });
    const oldest = message({
      id: "oldest",
      created_at: "2026-09-12T09:00:00.000Z",
    });
    const original = [newest, oldest];

    expect(sortSupportMessages(original).map(({ id }) => id)).toEqual([
      "oldest",
      "newest",
    ]);
    expect(original.map(({ id }) => id)).toEqual(["newest", "oldest"]);
  });

  it("recognizes network failures separately from API errors", () => {
    expect(isLikelyOfflineError(new TypeError("Network request failed"))).toBe(
      true,
    );
    expect(isLikelyOfflineError(new Error("לא ניתן לטעון את הפניות"))).toBe(
      false,
    );
  });
});