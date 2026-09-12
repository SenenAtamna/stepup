import { describe, expect, it } from "vitest";
import { requestAlertKey } from "@/components/SystemAlerts";

describe("upgrade request system alerts", () => {
  it("creates a new notification identity when the request status changes", () => {
    const pending = requestAlertKey({
      id: "request-1",
      status: "pending",
      updated_at: "2026-09-12T10:00:00.000Z",
    });
    const approved = requestAlertKey({
      id: "request-1",
      status: "approved",
      updated_at: "2026-09-12T10:15:00.000Z",
    });

    expect(approved).not.toBe(pending);
  });

  it("keeps identical status updates idempotent", () => {
    const request = {
      id: "request-2",
      status: "rejected" as const,
      updated_at: "2026-09-12T10:15:00.000Z",
    };

    expect(requestAlertKey(request)).toBe(requestAlertKey(request));
  });
});