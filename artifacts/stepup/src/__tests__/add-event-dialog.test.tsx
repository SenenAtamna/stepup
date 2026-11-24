// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { testState, getUser, from, invokeApi, showSuccess, showError } = vi.hoisted(() => ({
  testState: {
    existingEvents: [] as Array<{ id: string; title: string; date: string; description?: string | null }>,
    insertedEvents: [] as Array<Record<string, string>>,
    failNextInsertAfterCommit: false,
    failNextReconciliationLookup: false,
    updatedEvents: [] as Array<Record<string, unknown>>,
    storedEvent: null as Record<string, unknown> | null,
    updateFailureMode: "none" as "none" | "after_commit" | "before_commit",
    deletedIds: [] as string[],
    denyNextOrganizationInsert: false,
    denyOrganizationAccessCheck: false,
    user: { id: "therapist-1" },
  },
  getUser: vi.fn(),
  from: vi.fn(),
  invokeApi: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: testState.user, loading: false }),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { getUser },
    from,
  },
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showSuccess, showError }));

import AddEventDialog from "@/components/AddEventDialog";
import { decodeCalendarEventMetadata } from "@/lib/calendar-event-metadata";
import { Child } from "@/lib/models";

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
});

beforeEach(() => {
  window.localStorage.clear();
  testState.existingEvents = [];
  testState.insertedEvents = [];
  testState.failNextInsertAfterCommit = false;
  testState.failNextReconciliationLookup = false;
  testState.updatedEvents = [];
  testState.storedEvent = null;
  testState.updateFailureMode = "none";
  testState.deletedIds = [];
  testState.denyNextOrganizationInsert = false;
  testState.denyOrganizationAccessCheck = false;
  testState.user = { id: "therapist-1" };
  getUser.mockReset();
  from.mockReset();
  showSuccess.mockReset();
  showError.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: "therapist-1" } } });
  invokeApi.mockImplementation(async () => testState.denyOrganizationAccessCheck
    ? { data: null, error: Object.assign(new Error("access revoked"), { status: 403 }) }
    : { data: { allowed: true }, error: null });
  from.mockImplementation((table: string) => {
    if (table === "calendar_events") {
      return {
        select: vi.fn((columns: string) => {
          if (columns.includes("therapist_id")) {
            let requestedId = "";
            let requestedTherapistId = "";
            return {
              eq: vi.fn((column: string, value: string) => {
                if (column === "id") requestedId = value;
                return {
                  eq: vi.fn((nextColumn: string, nextValue: string) => {
                    if (nextColumn === "therapist_id") requestedTherapistId = nextValue;
                    return {
                      maybeSingle: vi.fn(async () => {
                        if (testState.failNextReconciliationLookup) {
                          testState.failNextReconciliationLookup = false;
                          return { data: null, error: { message: "network lookup failed" } };
                        }
                        return {
                          data: testState.insertedEvents.find((row) =>
                            row.id === requestedId && row.therapist_id === requestedTherapistId,
                          ) || (
                            testState.storedEvent?.id === requestedId &&
                            testState.storedEvent.therapist_id === requestedTherapistId
                              ? testState.storedEvent
                              : null
                          ),
                          error: null,
                        };
                      }),
                    };
                  }),
                };
              }),
            };
          }
          return {
            eq: vi.fn(() => ({
              gte: vi.fn(() => ({
                lte: vi.fn(async () => ({
                  data: [
                    ...testState.existingEvents,
                    ...testState.insertedEvents.map(({ id, title, date, description }) => ({
                      id,
                      title,
                      date,
                      description,
                    })),
                  ],
                })),
              })),
            })),
          };
        }),
        insert: vi.fn(async (rows: Array<Record<string, string>>) => {
          const metadata = decodeCalendarEventMetadata(rows[0]?.description);
          if (metadata.childType === "organization" && testState.denyNextOrganizationInsert) {
            testState.denyNextOrganizationInsert = false;
            return {
              error: {
                code: "42501",
                message: "new row violates row-level security policy",
              },
            };
          }
          const alreadyInserted = testState.insertedEvents.some((row) => row.id === rows[0].id);
          if (alreadyInserted) return { error: { code: "23505", message: "duplicate key" } };
          testState.insertedEvents.push(...rows);
          if (testState.failNextInsertAfterCommit) {
            testState.failNextInsertAfterCommit = false;
            return { error: { message: "network response was lost" } };
          }
          return { error: null };
        }),
        update: vi.fn((payload: Record<string, unknown>) => {
          testState.updatedEvents.push(payload);
          return {
            eq: vi.fn((column: string, value: string) => {
              let requestedId = column === "id" ? value : "";
              let requestedTherapistId = column === "therapist_id" ? value : "";
              return {
                eq: vi.fn((nextColumn: string, nextValue: string) => {
                  if (nextColumn === "id") requestedId = nextValue;
                  if (nextColumn === "therapist_id") requestedTherapistId = nextValue;
                  return {
                    select: vi.fn(() => ({
                      maybeSingle: vi.fn(async () => {
                        const failureMode = testState.updateFailureMode;
                        testState.updateFailureMode = "none";
                        if (failureMode === "before_commit") {
                          return { data: null, error: { message: "network response was lost" } };
                        }
                        if (
                          testState.storedEvent?.id === requestedId &&
                          testState.storedEvent.therapist_id === requestedTherapistId
                        ) {
                          testState.storedEvent = { ...testState.storedEvent, ...payload };
                        }
                        if (failureMode === "after_commit") {
                          return { data: null, error: { message: "network response was lost" } };
                        }
                        return { data: { id: requestedId || "event-1" }, error: null };
                      }),
                    })),
                  };
                }),
              };
            }),
          };
        }),
        delete: vi.fn(() => ({
          eq: vi.fn((column: string, value: string) => ({
            eq: vi.fn(() => ({
              select: vi.fn(() => ({
                maybeSingle: vi.fn(async () => {
                  if (column === "id") testState.deletedIds.push(value);
                  return { data: { id: "event-1" }, error: null };
                }),
              })),
            })),
          })),
        })),
      };
    }

    if (table === "children") {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(async () => ({ data: [] })),
        })),
      };
    }

    throw new Error(`Unexpected table: ${table}`);
  });
});

function openConflictDialog() {
  render(<AddEventDialog onSuccess={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));

  const title = screen.getByPlaceholderText("למשל: שיחת עדכון");
  fireEvent.change(title, { target: { value: "אירוע בדיקה" } });

  const inputs = document.querySelectorAll("input");
  const date = inputs[1] as HTMLInputElement;
  const time = inputs[2] as HTMLInputElement;
  testState.existingEvents = [
    { id: "existing-event", title: "טיפול קיים", date: `${date.value}T${time.value}:00` },
  ];

  fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));
}

describe("AddEventDialog conflict confirmation", () => {
  it("opens the in-app confirmation and cancels without inserting", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm");
    openConflictDialog();

    expect(await screen.findByRole("heading", { name: "אירוע חופף" })).toBeTruthy();
    expect(
      screen.getByText(/קיים אירוע "טיפול קיים" בזמן זה/),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "ביטול" }));

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "אירוע חופף" })).toBeNull();
    });
    expect(nativeConfirm).not.toHaveBeenCalled();
    expect(testState.insertedEvents).toHaveLength(0);
    nativeConfirm.mockRestore();
  });

  it("continues through the in-app confirmation and inserts the event", async () => {
    const onSuccess = vi.fn();
    render(<AddEventDialog onSuccess={onSuccess} />);
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.change(
      screen.getByPlaceholderText("למשל: שיחת עדכון"),
      { target: { value: "אירוע בדיקה" } },
    );

    const inputs = document.querySelectorAll("input");
    const date = inputs[1] as HTMLInputElement;
    const time = inputs[2] as HTMLInputElement;
    testState.existingEvents = [
      { id: "existing-event", title: "טיפול קיים", date: `${date.value}T${time.value}:00` },
    ];
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await screen.findByRole("heading", { name: "אירוע חופף" });
    fireEvent.click(screen.getByRole("button", { name: "קבע בכל זאת" }));

    await waitFor(() => {
      expect(testState.insertedEvents).toHaveLength(1);
    });
    expect(testState.insertedEvents[0]).toMatchObject({
      therapist_id: "therapist-1",
      title: "אירוע בדיקה",
      type: "general",
    });
    expect(decodeCalendarEventMetadata(testState.insertedEvents[0].description)).toMatchObject({
      durationMinutes: 45,
      childId: null,
      participants: [],
    });
    expect(showSuccess).toHaveBeenCalledWith("האירוע נוסף ליומן");
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("heading", { name: "אירוע חופף" })).toBeNull();
    expect(invokeApi).not.toHaveBeenCalled();
  });

  it("saves duration, child association, participants, and note using the existing description field", async () => {
    const child = new Child({
      id: "child-1",
      name: "נועה",
      therapist_id: "therapist-1",
      created_at: new Date().toISOString(),
      schedule: [],
      yearly_goals: [],
    });
    render(<AddEventDialog onSuccess={vi.fn()} children={[child]} />);
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "שיחת צוות" },
    });
    fireEvent.change(screen.getByTestId("input-calendar-event-duration"), {
      target: { value: "60" },
    });
    fireEvent.change(screen.getByTestId("input-calendar-event-time"), {
      target: { value: "10:00" },
    });
    fireEvent.change(screen.getByTestId("select-calendar-event-child"), {
      target: { value: "private:child-1" },
    });
    fireEvent.change(screen.getByTestId("input-calendar-event-participants"), {
      target: { value: "מחנכת, הורה" },
    });
    fireEvent.change(screen.getByTestId("textarea-calendar-event-note"), {
      target: { value: "מעקב קצר" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(showError).not.toHaveBeenCalled());
    await waitFor(() => expect(testState.insertedEvents).toHaveLength(1));
    expect(decodeCalendarEventMetadata(testState.insertedEvents[0].description)).toEqual({
      durationMinutes: 60,
      eventMode: "meeting",
      eventCategory: null,
      childId: "child-1",
      childType: "private",
      organizationId: null,
      participants: ["מחנכת", "הורה"],
      note: "מעקב קצר",
    });
    expect(invokeApi).not.toHaveBeenCalled();
  });

  it("retries an insert after a lost response without creating a duplicate", async () => {
    const onSuccess = vi.fn();
    testState.failNextInsertAfterCommit = true;
    testState.failNextReconciliationLookup = true;
    render(<AddEventDialog onSuccess={onSuccess} />);
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "אירוע עם תשובה שאבדה" },
    });

    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));
    await waitFor(() => expect(showError).toHaveBeenCalledWith(
      "לא התקבל אישור לשמירה. ייתכן שהאירוע כבר נוסף ליומן. בדקו את היומן לפני שמירת פרטים אחרים.",
    ));
    expect(testState.insertedEvents).toHaveLength(1);
    const savedId = testState.insertedEvents[0].id;

    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(testState.insertedEvents).toHaveLength(1);
    expect(testState.insertedEvents[0].id).toBe(savedId);
    expect(showSuccess).toHaveBeenCalledWith("האירוע נוסף ליומן");
  });

  it("retries an all-day date after a lost response without creating a duplicate", async () => {
    const onSuccess = vi.fn();
    testState.failNextInsertAfterCommit = true;
    testState.failNextReconciliationLookup = true;
    render(<AddEventDialog onSuccess={onSuccess} />);
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.click(screen.getByTestId("button-calendar-event-mode-date"));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "ועדת מעקב" },
    });

    expect(screen.queryByTestId("input-calendar-event-time")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(showError).toHaveBeenCalledWith(
      "לא התקבל אישור לשמירה. ייתכן שהאירוע כבר נוסף ליומן. בדקו את היומן לפני שמירת פרטים אחרים.",
    ));
    expect(testState.insertedEvents).toHaveLength(1);
    const savedEvent = testState.insertedEvents[0];
    const savedId = savedEvent.id;

    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(testState.insertedEvents).toHaveLength(1);
    expect(testState.insertedEvents[0].id).toBe(savedId);
    expect(decodeCalendarEventMetadata(savedEvent.description)).toMatchObject({
      eventMode: "date",
      eventCategory: "follow_up",
      durationMinutes: 5,
    });
    expect(showSuccess).toHaveBeenCalledWith("האירוע נוסף ליומן");
  });

  it("asks before saving edited all-day details after an unconfirmed committed insert", async () => {
    const onSuccess = vi.fn();
    testState.failNextInsertAfterCommit = true;
    testState.failNextReconciliationLookup = true;
    render(<AddEventDialog onSuccess={onSuccess} />);
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.click(screen.getByTestId("button-calendar-event-mode-date"));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "ועדת מעקב מקורית" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(showError).toHaveBeenCalledWith(
      "לא התקבל אישור לשמירה. ייתכן שהאירוע כבר נוסף ליומן. בדקו את היומן לפני שמירת פרטים אחרים.",
    ));
    expect(testState.insertedEvents).toHaveLength(1);
    const originalEvent = testState.insertedEvents[0];

    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "ועדת מעקב מעודכנת" },
    });
    fireEvent.change(screen.getByTestId("input-calendar-event-date"), {
      target: { value: "2026-12-17" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    const confirmation = await screen.findByRole("alertdialog");
    expect(within(confirmation).getByText("ייתכן שהמועד הקודם כבר נשמר")).toBeTruthy();
    expect(within(confirmation).getByText(/הפרטים הנוכחיים שונים ולא נשמרו/)).toBeTruthy();
    expect(within(confirmation).getByRole("button", { name: "צור מועד נוסף" })).toBeTruthy();
    expect(testState.insertedEvents).toHaveLength(1);
    expect(onSuccess).not.toHaveBeenCalled();

    fireEvent.click(within(confirmation).getByRole("button", { name: "צור מועד נוסף" }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(testState.insertedEvents).toHaveLength(2);
    expect(testState.insertedEvents[0]).toBe(originalEvent);
    expect(testState.insertedEvents[1]).toMatchObject({
      title: "ועדת מעקב מעודכנת",
      date: new Date("2026-12-17T00:00").toISOString(),
    });
    expect(testState.insertedEvents[1].id).not.toBe(originalEvent.id);
  });

  it("reuses an all-day date retry ID after a page reload", async () => {
    testState.failNextInsertAfterCommit = true;
    testState.failNextReconciliationLookup = true;
    const { unmount } = render(<AddEventDialog onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.click(screen.getByTestId("button-calendar-event-mode-date"));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "ועדת מעקב אחרי רענון" },
    });
    fireEvent.change(screen.getByTestId("input-calendar-event-date"), {
      target: { value: "2026-11-24" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(showError).toHaveBeenCalledWith(
      "לא התקבל אישור לשמירה. ייתכן שהאירוע כבר נוסף ליומן. בדקו את היומן לפני שמירת פרטים אחרים.",
    ));
    expect(testState.insertedEvents).toHaveLength(1);
    const savedId = testState.insertedEvents[0].id;
    expect(window.localStorage.length).toBe(1);

    // A fresh component instance represents a page reload; browser storage survives it.
    unmount();
    const onSuccess = vi.fn();
    render(<AddEventDialog onSuccess={onSuccess} />);
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.click(screen.getByTestId("button-calendar-event-mode-date"));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "ועדת מעקב אחרי רענון" },
    });
    fireEvent.change(screen.getByTestId("input-calendar-event-date"), {
      target: { value: "2026-11-24" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(testState.insertedEvents).toHaveLength(1);
    expect(testState.insertedEvents[0].id).toBe(savedId);
    expect(showSuccess).toHaveBeenCalledWith("האירוע נוסף ליומן");
    expect(window.localStorage.length).toBe(0);
  });

  it("does not save a new event when persistent retry storage is unavailable", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is unavailable", "SecurityError");
    });
    render(<AddEventDialog onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.click(screen.getByTestId("button-calendar-event-mode-date"));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "תאריך שלא נשמר ללא מפתח בטוח" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(showError).toHaveBeenCalledWith(
      "לא ניתן להכין שמירה בטוחה בדפדפן כרגע. בדקו שהאחסון בדפדפן זמין ונסו שוב.",
    ));
    expect(testState.insertedEvents).toHaveLength(0);
  });

  it("allows associating an organization child returned by the authorized workspace", async () => {
    const child = Object.assign(new Child({
      id: "org-child-1",
      name: "ת.מ.",
      therapist_id: "",
      organization_id: "org-1",
      created_at: new Date().toISOString(),
      schedule: [],
      yearly_goals: [],
    }), {
      isOrganizationChild: true,
      organizationName: "גן שקד",
    });
    render(<AddEventDialog onSuccess={vi.fn()} children={[child]} />);
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "פגישת צוות עבור תלמידה" },
    });
    const childSelect = screen.getByTestId("select-calendar-event-child");
    expect(within(childSelect).getByRole("option", { name: "ת.מ. · גן שקד" })).toBeTruthy();
    fireEvent.change(childSelect, {
      target: { value: "organization:org-1:org-child-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(testState.insertedEvents).toHaveLength(1));
    expect(decodeCalendarEventMetadata(testState.insertedEvents[0].description)).toMatchObject({
      childId: "org-child-1",
      childType: "organization",
      organizationId: "org-1",
    });
    expect(invokeApi).toHaveBeenCalledWith("school-clinic/calendar-child-access", {
      organization_id: "org-1",
      child_id: "org-child-1",
    }, expect.objectContaining({ method: "POST", organizationId: "org-1" }));
  });

  it("blocks an organization event when the current access check denies it", async () => {
    const child = Object.assign(new Child({
      id: "org-child-1",
      name: "ת.מ.",
      therapist_id: "",
      organization_id: "org-1",
      created_at: new Date().toISOString(),
      schedule: [],
      yearly_goals: [],
    }), {
      isOrganizationChild: true,
      organizationName: "גן שקד",
    });
    testState.denyOrganizationAccessCheck = true;
    const onSuccess = vi.fn();
    render(<AddEventDialog onSuccess={onSuccess} children={[child]} />);
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "פגישת צוות" },
    });
    fireEvent.change(screen.getByTestId("select-calendar-event-child"), {
      target: { value: "organization:org-1:org-child-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(showError).toHaveBeenCalledWith(
      expect.stringContaining("אין לך עוד הרשאה לשייך אירוע זה לתיק הארגוני"),
    ));
    expect(testState.insertedEvents).toHaveLength(0);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("explains when organization access is revoked and keeps the event editable", async () => {
    const child = Object.assign(new Child({
      id: "org-child-1",
      name: "ת.מ.",
      therapist_id: "",
      organization_id: "org-1",
      created_at: new Date().toISOString(),
      schedule: [],
      yearly_goals: [],
    }), {
      isOrganizationChild: true,
      organizationName: "גן שקד",
    });
    const onSuccess = vi.fn();
    const onOrganizationAccessDenied = vi.fn();
    const { rerender } = render(
      <AddEventDialog
        onSuccess={onSuccess}
        onOrganizationAccessDenied={onOrganizationAccessDenied}
        children={[child]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "פגישת צוות" },
    });
    fireEvent.change(screen.getByTestId("textarea-calendar-event-note"), {
      target: { value: "לבדוק את התוכנית" },
    });
    fireEvent.change(screen.getByTestId("select-calendar-event-child"), {
      target: { value: "organization:org-1:org-child-1" },
    });
    testState.denyNextOrganizationInsert = true;
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith(
        expect.stringContaining("אין לך עוד הרשאה לשייך אירוע זה לתיק הארגוני"),
      );
    });
    expect(onOrganizationAccessDenied).toHaveBeenCalledTimes(1);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(showSuccess).not.toHaveBeenCalled();
    expect(testState.insertedEvents).toHaveLength(0);
    expect((screen.getByTestId("input-calendar-event-title") as HTMLInputElement).value).toBe("פגישת צוות");
    expect((screen.getByTestId("textarea-calendar-event-note") as HTMLTextAreaElement).value).toBe(
      "לבדוק את התוכנית",
    );

    rerender(
      <AddEventDialog
        onSuccess={onSuccess}
        onOrganizationAccessDenied={onOrganizationAccessDenied}
        children={[]}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("השיוך השמור אינו זמין");
    fireEvent.change(screen.getByTestId("select-calendar-event-child"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(testState.insertedEvents).toHaveLength(1));
    expect(testState.insertedEvents[0].title).toBe("פגישת צוות");
    expect(decodeCalendarEventMetadata(testState.insertedEvents[0].description)).toMatchObject({
      childId: null,
      childType: null,
      note: "לבדוק את התוכנית",
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it("keeps an organization event correctable when access is revoked after accepting an overlap", async () => {
    const child = Object.assign(new Child({
      id: "org-child-1",
      name: "ת.מ.",
      therapist_id: "",
      organization_id: "org-1",
      created_at: new Date().toISOString(),
      schedule: [],
      yearly_goals: [],
    }), {
      isOrganizationChild: true,
      organizationName: "גן שקד",
    });
    const onSuccess = vi.fn();
    const onOrganizationAccessDenied = vi.fn();
    const { rerender } = render(
      <AddEventDialog
        onSuccess={onSuccess}
        onOrganizationAccessDenied={onOrganizationAccessDenied}
        children={[child]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "פגישת צוות" },
    });
    fireEvent.change(screen.getByTestId("textarea-calendar-event-note"), {
      target: { value: "לבדוק את התוכנית" },
    });
    fireEvent.change(screen.getByTestId("input-calendar-event-participants"), {
      target: { value: "מחנכת, הורה" },
    });
    fireEvent.change(screen.getByTestId("select-calendar-event-child"), {
      target: { value: "organization:org-1:org-child-1" },
    });

    const date = (screen.getByTestId("input-calendar-event-date") as HTMLInputElement).value;
    const time = (screen.getByTestId("input-calendar-event-time") as HTMLInputElement).value;
    testState.existingEvents = [
      { id: "existing-event", title: "טיפול קיים", date: `${date}T${time}:00` },
    ];
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await screen.findByRole("heading", { name: "אירוע חופף" });
    expect(testState.insertedEvents).toHaveLength(0);
    expect(showSuccess).not.toHaveBeenCalled();

    testState.denyNextOrganizationInsert = true;
    fireEvent.click(screen.getByRole("button", { name: "קבע בכל זאת" }));

    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith(
        expect.stringContaining("אין לך עוד הרשאה לשייך אירוע זה לתיק הארגוני"),
      );
    });
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "אירוע חופף" })).toBeNull();
    });
    expect(onOrganizationAccessDenied).toHaveBeenCalledTimes(1);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(showSuccess).not.toHaveBeenCalled();
    expect(testState.insertedEvents).toHaveLength(0);
    expect((screen.getByTestId("input-calendar-event-title") as HTMLInputElement).value).toBe("פגישת צוות");
    expect((screen.getByTestId("textarea-calendar-event-note") as HTMLTextAreaElement).value).toBe(
      "לבדוק את התוכנית",
    );
    expect((screen.getByTestId("input-calendar-event-participants") as HTMLInputElement).value).toBe(
      "מחנכת, הורה",
    );

    rerender(
      <AddEventDialog
        onSuccess={onSuccess}
        onOrganizationAccessDenied={onOrganizationAccessDenied}
        children={[]}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("השיוך השמור אינו זמין");
    fireEvent.change(screen.getByTestId("select-calendar-event-child"), {
      target: { value: "" },
    });
    expect((screen.getByTestId("select-calendar-event-child") as HTMLSelectElement).value).toBe("");

    testState.existingEvents = [];
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));
    await waitFor(() => expect(testState.insertedEvents).toHaveLength(1));
    expect(testState.insertedEvents[0].title).toBe("פגישת צוות");
    expect(decodeCalendarEventMetadata(testState.insertedEvents[0].description)).toMatchObject({
      childId: null,
      childType: null,
      note: "לבדוק את התוכנית",
      participants: ["מחנכת", "הורה"],
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it("prefills a child and saves an all-day date without a time field", async () => {
    const child = new Child({
      id: "child-1",
      name: "נועה",
      therapist_id: "therapist-1",
      created_at: new Date().toISOString(),
      schedule: [],
      yearly_goals: [],
    });
    render(
      <AddEventDialog
        onSuccess={vi.fn()}
        children={[child]}
        initialChildId="child-1"
        initialChildType="private"
        initialDate="2026-12-10"
        initialMode="date"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));

    expect(screen.getByTestId("button-calendar-event-mode-date").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByTestId("input-calendar-event-time")).toBeNull();
    expect(screen.queryByTestId("input-calendar-event-duration")).toBeNull();
    expect((screen.getByTestId("input-calendar-event-date") as HTMLInputElement).value).toBe("2026-12-10");
    expect((screen.getByTestId("select-calendar-event-child") as HTMLSelectElement).value).toBe("private:child-1");

    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "ועדת מעקב" },
    });
    fireEvent.change(screen.getByTestId("select-calendar-event-type"), {
      target: { value: "committee" },
    });
    fireEvent.change(screen.getByTestId("textarea-calendar-event-note"), {
      target: { value: "להביא סיכום התקדמות" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));

    await waitFor(() => expect(testState.insertedEvents).toHaveLength(1));
    expect(testState.insertedEvents[0].type).toBe("general");
    expect(decodeCalendarEventMetadata(testState.insertedEvents[0].description)).toMatchObject({
      eventMode: "date",
      eventCategory: "committee",
      childId: "child-1",
      childType: "private",
      note: "להביא סיכום התקדמות",
    });
  });

  it("edits and deletes only the selected one-off event through the owned event route", async () => {
    const event = {
      id: "event-1",
      therapist_id: "therapist-1",
      title: "שיחת צוות",
      type: "staff",
      date: "2026-11-23T10:00:00.000Z",
      description: null,
    };
    const onSuccess = vi.fn();
    const trigger = <button type="button">עריכת אירוע</button>;
    const { rerender } = render(<AddEventDialog onSuccess={onSuccess} event={event} trigger={trigger} />);
    fireEvent.click(screen.getByRole("button", { name: "עריכת אירוע" }));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "שיחת צוות מעודכנת" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור שינויים" }));

    await waitFor(() => expect(testState.updatedEvents).toHaveLength(1));
    expect(testState.updatedEvents[0]).toMatchObject({
      therapist_id: "therapist-1",
      title: "שיחת צוות מעודכנת",
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);

    rerender(<AddEventDialog onSuccess={onSuccess} event={event} trigger={trigger} />);
    fireEvent.click(screen.getByRole("button", { name: "עריכת אירוע" }));
    fireEvent.click(screen.getByTestId("button-delete-calendar-event"));
    const deleteConfirmation = await screen.findByRole("alertdialog");
    fireEvent.click(within(deleteConfirmation).getByRole("button", { name: "מחק אירוע" }));
    await waitFor(() => expect(testState.deletedIds).toContain("event-1"));
    expect(onSuccess).toHaveBeenCalledTimes(2);
  });

  it("reports success when an event update committed but its network response was lost", async () => {
    const event = {
      id: "event-1",
      therapist_id: "therapist-1",
      title: "שיחת צוות",
      type: "staff",
      date: "2026-11-23T10:00:00.000Z",
      description: null,
    };
    testState.storedEvent = { ...event };
    testState.updateFailureMode = "after_commit";
    const onSuccess = vi.fn();
    render(
      <AddEventDialog
        onSuccess={onSuccess}
        event={event}
        trigger={<button type="button">עריכת אירוע</button>}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "עריכת אירוע" }));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "שיחת צוות מעודכנת" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור שינויים" }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(testState.storedEvent?.title).toBe("שיחת צוות מעודכנת");
    expect(showSuccess).toHaveBeenCalledWith("האירוע עודכן");
    expect(showError).not.toHaveBeenCalled();
  });

  it("keeps an update editable and retryable when saved values cannot be confirmed", async () => {
    const event = {
      id: "event-1",
      therapist_id: "therapist-1",
      title: "שיחת צוות",
      type: "staff",
      date: "2026-11-23T10:00:00.000Z",
      description: null,
    };
    testState.storedEvent = { ...event };
    testState.updateFailureMode = "before_commit";
    const onSuccess = vi.fn();
    render(
      <AddEventDialog
        onSuccess={onSuccess}
        event={event}
        trigger={<button type="button">עריכת אירוע</button>}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "עריכת אירוע" }));
    fireEvent.change(screen.getByTestId("input-calendar-event-title"), {
      target: { value: "שיחת צוות מעודכנת" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור שינויים" }));

    await waitFor(() => expect(showError).toHaveBeenCalledWith(
      "לא הצלחנו לשמור את האירוע. הנתונים הקיימים לא שונו.",
    ));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(showSuccess).not.toHaveBeenCalled();
    expect((screen.getByTestId("input-calendar-event-title") as HTMLInputElement).value).toBe(
      "שיחת צוות מעודכנת",
    );

    fireEvent.click(screen.getByRole("button", { name: "שמור שינויים" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(testState.storedEvent?.title).toBe("שיחת צוות מעודכנת");
    expect(showSuccess).toHaveBeenCalledWith("האירוע עודכן");
  });
});
