// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import InitialObservationDialog from "@/components/InitialObservationDialog";
import { Child } from "@/lib/models";

const { fromMock, updateMock, eqMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  updateMock: vi.fn(),
  eqMock: vi.fn(),
}));
const invokeSmartContentMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: fromMock,
  },
}));

vi.mock("@/utils/toast", () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/smartContent", () => ({
  invokeSmartContent: invokeSmartContentMock,
}));

const child = new Child({
  id: "initial-observation-child",
  name: "מטופל בדיקה",
  age: 7,
  therapist_id: "initial-observation-therapist",
  created_at: "2026-01-01T00:00:00.000Z",
  initial_observation: "תצפית 1:\nהילד בחר בפעילות מוכרת.",
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fromMock.mockReturnValue({ update: updateMock });
  updateMock.mockReturnValue({ eq: eqMock });
  eqMock.mockResolvedValue({ error: null });
});

describe("initial observation dialog", () => {
  it("adds numbered observations and saves them together", async () => {
    fromMock.mockReturnValue({ update: updateMock });
    updateMock.mockReturnValue({ eq: eqMock });
    eqMock.mockResolvedValue({ error: null });

    render(<InitialObservationDialog child={child} onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "תצפיות" }));

    expect(screen.getByLabelText("תיאור התצפית")).toHaveProperty(
      "value",
      "הילד בחר בפעילות מוכרת.",
    );

    fireEvent.click(screen.getByRole("button", { name: "הוספת תצפית" }));
    const descriptions = screen.getAllByLabelText("תיאור התצפית");
    expect(descriptions).toHaveLength(2);
    fireEvent.change(descriptions[1], {
      target: { value: "הילד הגיב היטב להדגמה." },
    });
    fireEvent.change(screen.getByLabelText("מיקום", { selector: "#initial-observation-location-1" }), {
      target: { value: "חצר הגן" },
    });
    fireEvent.change(screen.getByLabelText("תאריך", { selector: "#initial-observation-date-1" }), {
      target: { value: "2026-09-12" },
    });
    fireEvent.change(screen.getByLabelText("שעה", { selector: "#initial-observation-time-1" }), {
      target: { value: "10:30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמירת תצפית" }));

    await waitFor(() => expect(eqMock).toHaveBeenCalledWith("id", child.id));
    expect(updateMock).toHaveBeenCalledWith({
      initial_observation:
        "תצפית 1:\nמיקום: \nתאריך: \nשעה: \nתיאור:\nהילד בחר בפעילות מוכרת.\n\nתצפית 2:\nמיקום: חצר הגן\nתאריך: 2026-09-12\nשעה: 10:30\nתיאור:\nהילד הגיב היטב להדגמה.",
    });
  });

  it("polishes an observation before saving", async () => {
    invokeSmartContentMock.mockResolvedValue({
      data: { data: { note: "נוסח מקצועי של התצפית." } },
      error: null,
    });
    render(<InitialObservationDialog child={child} onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "תצפיות" }));
    fireEvent.click(screen.getByRole("button", { name: "סדר דיווח מקצועי" }));

    await waitFor(() =>
      expect(screen.getByLabelText("תיאור התצפית")).toHaveProperty(
        "value",
        "נוסח מקצועי של התצפית.",
      ),
    );
    expect(invokeSmartContentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "session_note_improvement",
        childId: child.id,
      }),
    );
    expect(screen.getByRole("button", { name: "סדר שוב" })).toBeTruthy();
  });

  it("stores selected agreed goal IDs with the observation", async () => {
    render(
      <InitialObservationDialog
        child={child}
        agreedGoals={[{
          id: "observation-goal-1",
          description: "יצטרף לפעילות קבוצתית",
          profession: "גננת",
          environment: "מפגש קבוצתי",
        }]}
        onSuccess={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "תצפיות" }));
    fireEvent.click(await screen.findByRole("button", { name: /סמן: יצטרף לפעילות קבוצתית/ }));
    fireEvent.click(screen.getByRole("button", { name: "שמירת תצפית" }));

    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
    expect(updateMock).toHaveBeenCalledWith({
      initial_observation: expect.stringContaining("**מטרות שנעבדו:** observation-goal-1"),
    });
  });
});