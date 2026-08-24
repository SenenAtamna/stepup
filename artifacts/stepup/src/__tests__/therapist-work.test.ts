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

  it("includes a scheduled-only child with computed session defaults", () => {
    const queue = buildTodayQueue(children, [], monday);

    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      childId: "a",
      childName: "נועה",
      time: "09:00",
      scheduled: true,
      noteStatus: "missing",
      isLastOfDay: true,
    });
    expect(queue[0].todaySession).toBeUndefined();
    expect(queue[0].lastSession).toBeUndefined();
  });

  it("includes a documented-only child using the documented session time", () => {
    const session = {
      id: "s1",
      child_id: "c",
      date: new Date(2026, 7, 24, 11, 30).toISOString(),
      is_locked: false,
      children: { name: "מאיה" },
    };
    const queue = buildTodayQueue(children, [session], monday);

    expect(queue.find((item) => item.childId === "c")).toMatchObject({
      childName: "מאיה",
      time: "11:30",
      scheduled: false,
      todaySession: session,
      lastSession: session,
      noteStatus: "draft",
    });
  });

  it("merges scheduled and documented entries for the same child", () => {
    const session = {
      id: "same-child",
      child_id: "a",
      date: new Date(2026, 7, 24, 10, 15).toISOString(),
      is_locked: true,
    };
    const queue = buildTodayQueue(children, [session], monday);

    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      childId: "a",
      childName: "נועה",
      time: "09:00",
      scheduled: true,
      todaySession: session,
      lastSession: session,
      noteStatus: "locked",
    });
  });

  it("uses the latest session today and keeps locked and draft statuses consistent", () => {
    const sessions = [
      {
        id: "a-latest-locked",
        child_id: "a",
        date: new Date(2026, 7, 24, 10, 0).toISOString(),
        is_locked: true,
      },
      {
        id: "a-earlier-draft",
        child_id: "a",
        date: new Date(2026, 7, 24, 8, 0).toISOString(),
        is_locked: false,
      },
      {
        id: "c-latest-draft",
        child_id: "c",
        date: new Date(2026, 7, 24, 12, 0).toISOString(),
        is_locked: false,
      },
      {
        id: "c-earlier-locked",
        child_id: "c",
        date: new Date(2026, 7, 24, 11, 0).toISOString(),
        is_locked: true,
      },
    ];
    const queue = buildTodayQueue(children, sessions, monday);

    expect(queue.find((item) => item.childId === "a")).toMatchObject({
      todaySession: sessions[0],
      noteStatus: "locked",
    });
    expect(queue.find((item) => item.childId === "c")).toMatchObject({
      time: "12:00",
      todaySession: sessions[2],
      noteStatus: "draft",
    });
  });

  it("applies documented caller extras over an existing scheduled aggregate", () => {
    const session = {
      id: "provided-extra",
      child_id: "a",
      date: new Date(2026, 7, 24, 10, 30).toISOString(),
      is_locked: false,
      children: { name: "שם ממפגש" },
    };
    const [item] = buildTodayQueue(children, [session], monday);

    expect(item.childName).toBe("נועה");
    expect(item.time).toBe("09:00");
    expect(item.scheduled).toBe(true);
    expect(item.todaySession).toBe(session);
    expect(item.noteStatus).toBe("draft");
  });

  it("orders lastSession by date rather than input order", () => {
    const newest = {
      id: "newest",
      child_id: "a",
      date: new Date(2026, 7, 23, 16, 0).toISOString(),
      is_locked: true,
    };
    const oldest = {
      id: "oldest",
      child_id: "a",
      date: new Date(2026, 7, 20, 16, 0).toISOString(),
      is_locked: false,
    };
    const [item] = buildTodayQueue(children, [newest, oldest], monday);

    expect(item.todaySession).toBeUndefined();
    expect(item.lastSession).toBe(newest);
    expect(item.noteStatus).toBe("missing");
  });

  it("returns one item per child regardless of today's session count", () => {
    const sessions = [
      {
        id: "one",
        child_id: "a",
        date: new Date(2026, 7, 24, 8, 0).toISOString(),
        is_locked: false,
      },
      {
        id: "two",
        child_id: "a",
        date: new Date(2026, 7, 24, 10, 0).toISOString(),
        is_locked: true,
      },
      {
        id: "three",
        child_id: "a",
        date: new Date(2026, 7, 24, 12, 0).toISOString(),
        is_locked: false,
      },
    ];

    expect(buildTodayQueue(children, sessions, monday).filter((item) => item.childId === "a")).toHaveLength(1);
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
