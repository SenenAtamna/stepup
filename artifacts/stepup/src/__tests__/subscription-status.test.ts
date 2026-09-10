import { describe, expect, it } from "vitest";
import { isSubscriptionBlocked, remainingSubscriptionDays } from "@/lib/subscription";

describe("subscription status helpers", () => {
  it("calculates remaining days for a date-only expiry through the expiry day", () => {
    expect(
      remainingSubscriptionDays("2026-09-10", new Date("2026-09-01T12:00:00.000Z")),
    ).toBe(10);
  });

  it("returns null when no usable expiry exists", () => {
    expect(remainingSubscriptionDays()).toBeNull();
    expect(remainingSubscriptionDays("not-a-date")).toBeNull();
  });

  it("keeps a permanent free account allowed despite a stale expiry field", () => {
    expect(isSubscriptionBlocked("free", false, "2020-01-01")).toBe(false);
  });
});