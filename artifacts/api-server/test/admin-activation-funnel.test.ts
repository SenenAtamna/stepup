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
      createdFirstPlanUsers: 0,
      eligibleForSevenDayReturnUsers: 2,
      returnedAfterSevenDaysUsers: 1,
      medianMinutesToFirstChild: 1440,
      medianMinutesToFirstPlan: null,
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
      createdFirstPlanUsers: 0,
      eligibleForSevenDayReturnUsers: 0,
      returnedAfterSevenDaysUsers: 0,
      medianMinutesToFirstChild: null,
      medianMinutesToFirstPlan: null,
    });
    expect(Object.keys(counts).sort()).toEqual([
      "addedChildUsers",
      "createdFirstPlanUsers",
      "documentedTreatmentUsers",
      "eligibleForSevenDayReturnUsers",
      "medianMinutesToFirstChild",
      "medianMinutesToFirstPlan",
      "registeredUsers",
      "returnedAfterSevenDaysUsers",
    ]);
    expect(JSON.stringify(counts)).not.toMatch(/user-a|admin|unknown-user/);
  });

  it("counts private work plans and IEPs as first-plan milestones without returning identities", () => {
    const counts = calculateActivationFunnelCounts(
      [
        { id: "user-a", created_at: "2026-11-01T09:00:00.000Z" },
        { id: "user-b", created_at: "2026-11-01T09:00:00.000Z" },
      ],
      [
        { id: "child-a", therapist_id: "user-a", created_at: "2026-11-02T09:00:00.000Z" },
        { id: "child-b", therapist_id: "user-b", created_at: "2026-11-03T09:00:00.000Z" },
      ],
      [],
      [],
      now,
      [
        { child_id: "child-a", therapist_id: "user-a", created_at: "2026-11-04T09:00:00.000Z", scope: "private" },
        { child_id: "child-b", therapist_id: "user-b", created_at: "2026-11-05T09:00:00.000Z", scope: "organization" },
      ],
      [
        { child_id: "child-b", therapist_id: "user-b", created_at: "2026-11-06T09:00:00.000Z", type: "iep" },
        { child_id: "child-a", therapist_id: "not-owner", created_at: "2026-11-03T09:00:00.000Z", type: "iep" },
      ],
    );

    expect(counts.createdFirstPlanUsers).toBe(2);
    expect(counts.medianMinutesToFirstPlan).toBe(5760);
    expect(JSON.stringify(counts)).not.toMatch(/user-a|user-b|child-a|child-b/);
  });
});
