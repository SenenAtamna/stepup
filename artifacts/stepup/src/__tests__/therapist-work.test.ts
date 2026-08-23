import { describe, expect, it } from "vitest";
import {
  buildTodayQueue,
  filterChildrenForDashboard,
  iepBadgeForChild,
  nextMeetingLabel,
  noteStatusFor,
} from "@/lib/therapist-work";

const monday = new Date(2026, 7, 24, 9, 0, 0); // Monday Aug 24 2026, day name שני

describe("therapist work queue", () => {
  const children = [
    {
      id: "a",
      name: "נועה",
      schedule: [{ day: "שני", startTime: "09:00", endTime: "09:45" }],
    },
    {
      id: "b",
      name: "יוסף",
      schedule: [{ day: "שלישי", startTime: "10:00", endTime: "10:45" }],
    },
    { id: "c", name: "מאיה", schedule: [] },
  ];

  it("builds today's queue from schedule and documented sessions", () => {
    const sessions = [
      {
        id: "s1",
        child_id: "c",
        date: new Date(2026, 7, 24, 11, 30).toISOString(),
        is_locked: false,
        children: { name: "מאיה" },
      },
    ];
    const queue = buildTodayQueue(children, sessions, monday);
    expect(queue.map((q) => q.childName)).toEqual(["נועה", "מאיה"]);
    expect(queue[0].scheduled).toBe(true);
    expect(queue[0].noteStatus).toBe("missing");
    expect(queue[1].noteStatus).toBe("draft");
    expect(queue[1].isLastOfDay).toBe(true);
  });

  it("labels note status from lock state", () => {
    expect(noteStatusFor(undefined)).toBe("missing");
    expect(noteStatusFor({ id: "1", child_id: "a", date: "", is_locked: false })).toBe(
      "draft",
    );
    expect(noteStatusFor({ id: "1", child_id: "a", date: "", is_locked: true })).toBe(
      "locked",
    );
  });

  it("marks missing and stale IEPs as due", () => {
    expect(iepBadgeForChild([], "a", monday)).toBe("none");
    expect(
      iepBadgeForChild(
        [
          {
            child_id: "a",
            type: "iep",
            created_at: monday.toISOString(),
            content: { school_year: "2026-2027", period: "beginning" },
          },
        ],
        "a",
        monday,
      ),
    ).toBe("current");
    expect(
      iepBadgeForChild(
        [
          {
            child_id: "a",
            type: "iep",
            created_at: monday.toISOString(),
            content: { school_year: "2025-2026", period: "end" },
          },
        ],
        "a",
        monday,
      ),
    ).toBe("due");
  });

  it("filters by unlocked notes and missing תל\"א", () => {
    const sessions = [
      { id: "s1", child_id: "a", date: monday.toISOString(), is_locked: false },
      { id: "s2", child_id: "b", date: monday.toISOString(), is_locked: true },
    ];
    const reports = [
      {
        child_id: "b",
        type: "iep",
        created_at: monday.toISOString(),
        content: { school_year: "2026-2027", period: "beginning" },
      },
    ];
    expect(
      filterChildrenForDashboard(children, sessions, reports, "unlocked", "", monday).map(
        (c) => c.id,
      ),
    ).toEqual(["a"]);
    expect(
      filterChildrenForDashboard(children, sessions, reports, "no_iep", "", monday).map(
        (c) => c.id,
      ),
    ).toEqual(["a", "c"]);
    expect(
      filterChildrenForDashboard(children, sessions, reports, "all", "מא", monday).map(
        (c) => c.id,
      ),
    ).toEqual(["c"]);
  });

  it("describes the next meeting from the weekly schedule", () => {
    expect(nextMeetingLabel(children[0].schedule, monday)).toBe("היום 09:00");
    expect(nextMeetingLabel(children[1].schedule, monday)).toBe("מחר 10:00");
  });
});
