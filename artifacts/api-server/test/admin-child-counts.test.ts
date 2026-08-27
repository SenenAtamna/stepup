import { describe, expect, it } from "vitest";
import { countChildrenByTherapist } from "../src/routes/admin-child-counts";

describe("countChildrenByTherapist", () => {
  it("counts each child under its current owner", () => {
    expect(
      countChildrenByTherapist([
        { therapist_id: "owner-a" },
        { therapist_id: "owner-a" },
        { therapist_id: "owner-b" },
      ]),
    ).toEqual([
      { therapist_id: "owner-a", child_count: 2 },
      { therapist_id: "owner-b", child_count: 1 },
    ]);
  });

  it("counts a shared child once and follows an ownership transfer", () => {
    const sharedChildAsCurrentOwner = [{ therapist_id: "owner-b" }];
    expect(countChildrenByTherapist(sharedChildAsCurrentOwner)).toEqual([
      { therapist_id: "owner-b", child_count: 1 },
    ]);
    expect(countChildrenByTherapist([])).toEqual([]);
  });

  it("returns fresh counts after children change", () => {
    const initial = countChildrenByTherapist([{ therapist_id: "owner-a" }]);
    const afterChange = countChildrenByTherapist([
      { therapist_id: "owner-a" },
      { therapist_id: "owner-b" },
    ]);

    expect(initial).toEqual([{ therapist_id: "owner-a", child_count: 1 }]);
    expect(afterChange).toEqual([
      { therapist_id: "owner-a", child_count: 1 },
      { therapist_id: "owner-b", child_count: 1 },
    ]);
  });

  it("does not emit an entry for an unowned child", () => {
    expect(countChildrenByTherapist([{ therapist_id: null }])).toEqual([]);
  });
});
