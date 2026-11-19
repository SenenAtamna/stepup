// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { testState, getUser, from, showSuccess, showError } = vi.hoisted(() => ({
  testState: {
    existingEvents: [] as Array<{ title: string; date: string }>,
    insertedEvents: [] as Array<Record<string, string>>,
  },
  getUser: vi.fn(),
  from: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { getUser },
    from,
  },
}));

vi.mock("@/utils/toast", () => ({ showSuccess, showError }));

import AddEventDialog from "@/components/AddEventDialog";

afterEach(async () => {
  cleanup();
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
});

beforeEach(() => {
  testState.existingEvents = [];
  testState.insertedEvents = [];
  getUser.mockReset();
  from.mockReset();
  showSuccess.mockReset();
  showError.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: "therapist-1" } } });
  from.mockImplementation((table: string) => {
    if (table === "calendar_events") {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            gte: vi.fn(() => ({
              lte: vi.fn(async () => ({ data: testState.existingEvents })),
            })),
          })),
        })),
        insert: vi.fn(async (rows: Array<Record<string, string>>) => {
          testState.insertedEvents.push(...rows);
          return { error: null };
        }),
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

  const title = screen.getByPlaceholderText("למשל: שיחת עדכון עם אמא של דני");
  fireEvent.change(title, { target: { value: "אירוע בדיקה" } });

  const inputs = document.querySelectorAll("input");
  const date = inputs[1] as HTMLInputElement;
  const time = inputs[2] as HTMLInputElement;
  testState.existingEvents = [
    { title: "טיפול קיים", date: `${date.value}T${time.value}:00` },
  ];

  fireEvent.click(screen.getByRole("button", { name: "שמור אירוע" }));
}

describe("AddEventDialog conflict confirmation", () => {
  it("opens the in-app confirmation and cancels without inserting", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm");
    openConflictDialog();

    expect(await screen.findByRole("heading", { name: "אירוע חופף" })).toBeTruthy();
    expect(
      screen.getByText(/קיים כבר אירוע\/טיפול בשעה זו: "טיפול קיים"/),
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
      screen.getByPlaceholderText("למשל: שיחת עדכון עם אמא של דני"),
      { target: { value: "אירוע בדיקה" } },
    );

    const inputs = document.querySelectorAll("input");
    const date = inputs[1] as HTMLInputElement;
    const time = inputs[2] as HTMLInputElement;
    testState.existingEvents = [
      { title: "טיפול קיים", date: `${date.value}T${time.value}:00` },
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
    expect(showSuccess).toHaveBeenCalledWith("האירוע נוסף ליומן");
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("heading", { name: "אירוע חופף" })).toBeNull();
  });
});