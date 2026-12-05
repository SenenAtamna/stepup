import { describe, expect, it } from "vitest";
import { calculateActivationFunnelCounts } from "../src/routes/admin-activation-funnel";

describe("admin activation funnel aggregates", () => {
  const now = new Date("2026-12-03T12:00:00.000Z");

  it("counts distinct non-admin users and defines seven-day return from persisted activity", () => {
    const counts = calculateActivationFunnelCounts(
      [
        { id: "user-a", created_at: "2026-11-01T09:00:00.000Z" },
        { id: "user-b", created_at: "2026-11-28T09:00:00.000Z" },
        { id: "user-c", created_at: "2026-11-01T09:00:00.000Z" },
        { id: "admin", created_at: "2026-10-01T09:00:00.000Z", is_admin: true },
      ],
      [
        { id: "child-a1", therapist_id: "user-a", created_at: "2026-11-02T09:00:00.000Z" },
        { id: "child-a2", therapist_id: "user-a", created_at: "2026-11-03T09:00:00.000Z" },
        { id: "child-b", therapist_id: "user-b", created_at: "2026-11-29T09:00:00.000Z" },
        { id: "child-c", therapist_id: "user-c", created_at: "2026-11-15T09:00:00.000Z" },
        { id: "child-admin", therapist_id: "admin", created_at: "2026-11-02T09:00:00.000Z" },
      ],
      [
        { child_id: "child-a1", created_at: "2026-11-03T10:00:00.000Z" },
        { child_id: "child-b", created_at: "2026-11-29T10:00:00.000Z" },
        { child_id: "child-c", created_at: "2026-11-15T10:00:00.000Z" },
      ],
      [
        { therapist_id: "user-a", created_at: "2026-11-08T10:00:00.000Z" },
        { therapist_id: "user-b", created_at: "2026-12-02T10:00:00.000Z" },
      { therapist_id: "user-c", created_at: "2026-11-16T10:00:00.000Z" },
      ],
      now,
    );

    expect(counts).toEqual({
      registeredUsers: 3,
      addedChildUsers: 3,
      documentedTreatmentUsers: 3,
      eligibleForSevenDayReturnUsers: 2,
      returnedAfterSevenDaysUsers: 1,
    });
  });

  it("does not count unowned rows, admins, premature activity, or identifiers in the result", () => {
    const counts = calculateActivationFunnelCounts(
      [
        { id: "user-a", created_at: "2026-11-29T09:00:00.000Z" },
        { id: "admin", created_at: "2026-10-01T09:00:00.000Z", is_admin: true },
      ],
      [{ id: "unowned-child", therapist_id: "unknown-user", created_at: "2026-12-02T09:00:00.000Z" }],
      [{ child_id: "missing-child", created_at: "2026-11-30T09:00:00.000Z" }],
      [{ therapist_id: "user-a", created_at: "2026-12-02T09:00:00.000Z" }],
      now,
    );

    expect(counts).toEqual({
      registeredUsers: 1,
      addedChildUsers: 0,
      documentedTreatmentUsers: 0,
      eligibleForSevenDayReturnUsers: 0,
      returnedAfterSevenDaysUsers: 0,
    });
    expect(Object.keys(counts).sort()).toEqual([
      "addedChildUsers",
      "documentedTreatmentUsers",
      "eligibleForSevenDayReturnUsers",
      "registeredUsers",
      "returnedAfterSevenDaysUsers",
    ]);
    expect(JSON.stringify(counts)).not.toMatch(/user-a|admin|unknown-user/);
  });
});
